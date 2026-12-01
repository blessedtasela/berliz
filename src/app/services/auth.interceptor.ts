import { Injectable } from '@angular/core';
import { HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HttpErrorResponse } from '@angular/common/http';

import { Observable, Subject, merge, throwError, TimeoutError } from 'rxjs';
import { catchError, map, switchMap, take, timeout } from 'rxjs/operators';

import { Router } from '@angular/router';
import { UserService } from './user.service';
import { AuthService } from './auth.service';
import { AuthRedirectService } from './auth-redirect.service';

/**
 * Result of the single shared refresh attempt, as observed by the requests that were queued
 * behind it. Either the refresh succeeded (retry -- the new cookie is already on this browser's
 * jar by the time the retried request goes out, nothing to attach), or it failed (fail the
 * queued request too — never leave it hanging).
 */
type RefreshOutcome =
  | { ok: true }
  | { ok: false; error: unknown };

@Injectable()
export class AuthInterceptor implements HttpInterceptor {

  /**
   * True while exactly one refresh HTTP call is in flight. Any 401 that arrives
   * while this is true must NOT start a second refresh — it queues instead.
   */
  private refreshInProgress = false;

  /**
   * Signals every request queued behind the in-flight refresh that it succeeded and they can
   * retry now. Reset to a fresh (unemitted) subject at the start of each refresh cycle so that
   * a queued request can never be released by a PREVIOUS cycle's signal.
   */
  private refreshSucceeded$ = new Subject<void>();

  /** Carries a refresh failure to the queued requests so they don't hang forever. */
  private refreshFailed$ = new Subject<unknown>();

  constructor(
    private userService: UserService,
    private authService: AuthService,
    private authRedirect: AuthRedirectService,
    private router: Router
  ) { }

  private isPublicRequest(url: string): boolean {
    const publicEndpoints = [
      '/user/login',
      '/user/signup',
      '/user/refreshToken',
      '/user/forgotPassword',
      '/user/resetPassword',
      '/user/activateAccount',
      '/user/checkToken',
      '/newsletter/',
      '/contactUs/',
      '/static/',
      '/images/',
      '/videos/',
      '/public/',
      '/stomp'
    ];

    return publicEndpoints.some(route => url.includes(route));
  }

  /**
   * How long to wait for a response before treating the backend as unreachable.
   * Without this, an unresponsive/down server relies on the browser's own default
   * connection timeout (60s+) before anything errors out — which just looks like
   * an infinite spinner to the user. Uploads get more room since a slow connection
   * legitimately needs longer to push a large file, not because the server's down.
   */
  private readonly DEFAULT_TIMEOUT_MS = 20000;
  /**
   * Uploads: a hard total cap would kill a perfectly healthy 50 MB video on a slow mobile
   * connection (it used to give up after 90 s no matter how much had already gone up). Instead
   * give up only when nothing happens for UPLOAD_IDLE_MS -- no progress event, and no response
   * after the last byte (the server then forwards the file to the media store) -- with a
   * generous ceiling for callers that don't report progress.
   */
  private readonly UPLOAD_IDLE_MS = 120000;
  private readonly UPLOAD_MAX_MS = 15 * 60000;

  /**
   * Account deletion makes the server contact Apple (revoking Sign in with Apple) and Stripe (deleting the
   * customer) before it answers, so 20 s is too tight: a timeout would show "failed" for an account that was
   * in fact deleted. A fixed, longer cap -- not an upload, so not the idle-based one.
   */
  private readonly SLOW_CALL_MS = 60000;

  private isSlowCall(request: HttpRequest<any>): boolean {
    return request.url.includes('/account/delete');
  }

  private isUpload(request: HttpRequest<any>): boolean {
    return request.url.includes('/strapi/upload') || (typeof FormData !== 'undefined' && request.body instanceof FormData);
  }

  /** Reshapes a timeout into the same {error: {message}} shape backend error
   * responses already have, so existing `error.error?.message` handlers in
   * components show this instead of silently falling through to a generic
   * message with no explanation. Not applied to the WebSocket/STOMP handshake —
   * that connection is meant to stay open, not resolve quickly. */
  private withTimeout<T>(source: Observable<T>, request: HttpRequest<any>): Observable<T> {
    if (request.url.includes('/stomp')) {
      return source;
    }
    return source.pipe(
      this.isUpload(request)
        ? timeout({ first: this.UPLOAD_MAX_MS, each: this.UPLOAD_IDLE_MS })
        : timeout(this.isSlowCall(request) ? this.SLOW_CALL_MS : this.DEFAULT_TIMEOUT_MS),
      catchError(err => {
        if (err instanceof TimeoutError) {
          return throwError(() => ({
            status: 0,
            error: { message: 'The server is taking too long to respond. Please check your connection and try again.' }
          }));
        }
        return throwError(() => err);
      })
    );
  }

  intercept(request: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {

    // No token to attach anymore -- the session cookie rides along on every request
    // automatically (ClientMetaInterceptor sets withCredentials: true). Public requests, and
    // anyone with no cached session at all, skip the 401-triggered-refresh machinery below:
    // a public endpoint's own 401 is a real "you're not signed in", not a token that needs
    // refreshing, and there's nothing to refresh toward without a session to begin with.
    if (this.isPublicRequest(request.url) || !this.authService.hasSession()) {
      return this.withTimeout(next.handle(request), request);
    }

    return this.withTimeout(next.handle(request), request).pipe(
      catchError((error: HttpErrorResponse) => {

        // 401 handling -- a request made with a cached session (see the `!hasSession()` check
        // above) came back 401 only when the backend rejected it, for whatever reason (expired,
        // malformed, bad signature, revoked). This used to only attempt a refresh when the error
        // MESSAGE contained specific substrings like "jwt expired" -- fragile, and it silently
        // broke whenever the backend's wording didn't happen to match (which, until a paired
        // backend fix, was true for the single most common case: an ordinary expired access
        // token). Always attempt a refresh instead; if the refresh token is itself invalid,
        // handleExpiredToken already logs the user out.
        if (error.status === 401) {
          return this.handleExpiredToken(request, next, error);
        }

        // 403 (forbidden) used to navigate to /dashboard unconditionally -- CM-03: a user who hit a
        // genuine permission bug (e.g. messaging someone they ARE connected to, root cause separate
        // from this) got silently bounced away from whatever they were doing instead of seeing what
        // happened, with no way back to try again. Every other error already bubbles to the caller's
        // own handling (a snackbar, an inline message); 403 does the same now instead of being special-cased.
        return throwError(() => error);
      })
    );
  }

  /**
   * A request came back 401 "token expired".
   *
   * Pages in this app routinely fire 2-4 requests at once on `ngOnInit`, so when
   * the access token expires several requests hit 401 within milliseconds of
   * each other. Without de-duplication each one would fire its own
   * `/user/refreshToken` call: the backend rotates the refresh token on every
   * successful call, so the parallel calls would race to rotate past each other,
   * and any call that loses the race fails -> hard logout, caused purely by timing.
   *
   * So: the FIRST 401 performs the refresh; every other 401 queues on
   * `refreshSucceeded$` / `refreshFailed$` and is retried (or failed) with the
   * outcome of that single call.
   */
  private handleExpiredToken(
    request: HttpRequest<any>,
    next: HttpHandler,
    originalError: HttpErrorResponse
  ): Observable<HttpEvent<any>> {

    if (this.refreshInProgress) {
      return this.queueUntilRefreshResolves(request, next);
    }

    // Unlike the old token-in-localStorage world, there's no way to peek at whether a refresh
    // cookie exists (HttpOnly) before trying -- the backend is the only one who can say. Worst
    // case for a dead/missing session: one extra, cheap round trip before forceLogout() below.
    this.refreshInProgress = true;

    return this.userService.refreshToken({}).pipe(
      switchMap(response => {
        // The backend answers 200 with success:false when the refresh token is rejected (or
        // missing), so a successful HTTP call is not by itself proof of a successful refresh.
        if (!response?.success) {
          return throwError(() => originalError);
        }

        this.authService.cacheSession(response?.data?.user);

        // Release everyone queued behind this call before we retry our own request --
        // the new cookie is already on this browser's jar by now, nothing to carry through.
        this.refreshInProgress = false;
        this.refreshSucceeded$.next();

        return next.handle(request);
      }),
      catchError(refreshError => {
        // Unrecoverable: tell the queued requests so they fail fast instead of
        // waiting on a refresh that will never arrive, and only then log out.
        this.refreshInProgress = false;
        this.refreshFailed$.next(refreshError);

        this.forceLogout();
        return throwError(() => refreshError);
      })
    );
  }

  /**
   * Park this request until the in-flight refresh resolves, then replay it. If the refresh
   * fails instead, the request fails with that error — whichever of the two subjects speaks
   * first wins, so a queued request always terminates.
   */
  private queueUntilRefreshResolves(
    request: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {

    const success$ = this.refreshSucceeded$.pipe(
      map((): RefreshOutcome => ({ ok: true }))
    );

    const failure$ = this.refreshFailed$.pipe(
      map((error): RefreshOutcome => ({ ok: false, error }))
    );

    return merge(success$, failure$).pipe(
      take(1),
      switchMap(outcome =>
        outcome.ok
          ? next.handle(request)
          : throwError(() => outcome.error)
      )
    );
  }

  /**
   * The one and only hard-logout path in the interceptor.
   * <p>
   * Public pages (home, trainers, centers, services, ...) make plenty of API
   * calls of their own, and a visitor with a stale/expired token still sitting
   * in localStorage from a previous session will hit this path the moment any
   * one of those calls 401s -- even though the page they're on never required
   * being signed in. Previously this always bounced straight to /login,
   * which made an ordinary public page LOOK like it demanded a login. Now it
   * only redirects when the current route is actually gated (everything under
   * /dashboard, per AuthGuard's usage); everywhere else it just drops the dead
   * tokens and lets the public page keep rendering its public content.
   */
  private forceLogout(): void {
    this.authService.clearTokens();
    if (this.router.url.startsWith('/dashboard')) {
      this.authRedirect.goToLogin();
    }
  }
}
