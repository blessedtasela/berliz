import { HttpClient } from '@angular/common/http';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Store } from '@ngrx/store';
import { AuthRedirectService } from './auth-redirect.service';
import { logoutUser } from '../state/user/user.actions';
import { Users } from '../models/users.interface';
import { environment } from 'src/environments/environment';

/** The slice of a login/refresh response AuthService actually needs to cache. */
type SessionUser = Pick<Users, 'id' | 'email' | 'role'> & { superAdmin?: boolean };

/**
 * What's cached client-side once signed in. Deliberately never the bearer token itself --
 * that lives only in an HttpOnly cookie the backend set (security hardening, Dec 2026: see
 * AuthCookieUtil on the backend), invisible to this or any other script on the page. This is
 * just enough to answer "am I logged in / what's my role" synchronously, the way every caller
 * below already expects -- previously answered by decoding the access token's own JWT claims.
 */
interface SessionProfile {
  id: number;
  email: string;
  role: string;
  superAdmin: boolean;
  /**
   * Mirrors JWTUtility's fixed 1-hour access-token lifetime -- not read from anything secret,
   * just this client's own guess of when the (now invisible) access token expires, the same
   * guess decoding the JWT's own `exp` used to give. Self-corrects via AuthInterceptor's
   * 401-triggered refresh if this guess ever turns out wrong (e.g. the server clock differs).
   */
  expiresAt: number;
}

const SESSION_KEY = 'session_profile';
const IMPERSONATING_FLAG = 'impersonating';
const ACCESS_TOKEN_LIFETIME_MS = 60 * 60 * 1000;

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  constructor(
    private authRedirect: AuthRedirectService,
    private store: Store,
    private http: HttpClient,
    @Inject(PLATFORM_ID) private platformId: Object,
  ) {}

  // `localStorage` doesn't exist during build-time prerendering (Node has no
  // browser globals) — every accessor below goes through this so a prerendered
  // page always renders as "logged out" instead of crashing the build.
  private get isBrowser(): boolean {
    return isPlatformBrowser(this.platformId);
  }

  private getProfile(): SessionProfile | null {
    if (!this.isBrowser) return null;
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /**
   * Call once, right after the backend confirms a login/refresh/impersonate actually succeeded.
   * There's no token to pass in anymore -- it's already in the HttpOnly cookie the backend just
   * set on that same response; this only caches the non-secret identity fields the UI needs.
   */
  cacheSession(user: SessionUser | null | undefined): void {
    if (!this.isBrowser || !user) return;
    const profile: SessionProfile = {
      id: user.id,
      email: user.email,
      role: user.role,
      superAdmin: user.superAdmin === true,
      expiresAt: Date.now() + ACCESS_TOKEN_LIFETIME_MS,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
  }

  isAuthenticated(): boolean {
    const profile = this.getProfile();
    return !!profile && profile.expiresAt > Date.now();
  }

  /**
   * GN-59: a session exists as long as we hold a cached profile -- deliberately NOT
   * `isAuthenticated()`, which compares the access token's guessed expiry against THIS
   * DEVICE's own clock. The access token lives only 1 hour, but the refresh token lives 30
   * days and silently renews on any 401 (AuthInterceptor) -- so a merely access-token-expired
   * session is still perfectly alive. `isAuthenticated()`'s local-clock check is fine for a
   * refresh TRIGGER (my-rx-stomp.config.ts) or for cosmetic display (the navbar/hero CTA,
   * where a wrong guess just self-corrects on the next load), but using it to GATE navigation
   * is what caused GN-59: on any device whose clock runs ahead of the server's -- common, and
   * this project has already hit a real one (see the BC-permanent-UTC-7 clock drift) -- the
   * access token looks expired within minutes of signing in, and a route guard has no 401 to
   * refresh against, so it hard-redirects to /login while the refresh token (and the real
   * session) is still completely valid. Guards and other hard "are you logged in" gates should
   * check this instead; `isAuthenticated()` stays as-is for the cases above that actually want
   * the stricter, clock-sensitive check.
   */
  hasSession(): boolean {
    return !!this.getProfile();
  }

  getCurrentUserEmail(): string | null {
    return this.getProfile()?.email ?? null;
  }

  getCurrentUserId(): number | null {
    return this.getProfile()?.id ?? null;
  }

  getCurrentUserRole(): string | null {
    return this.getProfile()?.role ?? null;
  }

  isAdmin(): boolean {
    return this.getCurrentUserRole() === 'admin';
  }

  isUser(): boolean {
    return this.getCurrentUserRole() === 'user';
  }

  isPartner(): boolean {
    return this.getCurrentUserRole() === 'partner';
  }

  isCenter(): boolean {
    return this.getCurrentUserRole() === 'center';
  }

  isTrainer(): boolean {
    return this.getCurrentUserRole() === 'trainer';
  }

  /** Replaces decoding the access token's own "superAdmin" claim (JWTUtility.generateAccessToken) -- see UserResponse.superAdmin. */
  isSuperAdmin(): boolean {
    return this.getProfile()?.superAdmin === true;
  }

  /**
   * Drops the cached session profile without navigating anywhere -- see AuthInterceptor.forceLogout
   * for why a dead session shouldn't always yank the visitor to /login. Also drops the impersonation
   * flag (GN-78): a real logout ends impersonation too, so a later, completely unrelated login
   * session never misreports itself as "impersonating" someone. This never clears the actual
   * HttpOnly cookie by itself -- {@link logout} is what also tells the server to do that.
   */
  clearTokens(): void {
    if (this.isBrowser) {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(IMPERSONATING_FLAG);
    }
  }

  /** GN-78: true while the super admin is acting as another account. */
  isImpersonating(): boolean {
    return this.isBrowser && !!localStorage.getItem(IMPERSONATING_FLAG);
  }

  /**
   * Caches the impersonated user's profile and raises the impersonation flag -- the actual
   * token swap (stashing the real admin's cookies, swapping in the impersonated user's) already
   * happened server-side, in the same /user/impersonate call that returned `user`. If
   * impersonation is already active (the admin switched targets without returning first), the
   * flag is left exactly as it is -- the backend's own stash only ever points back to the real
   * admin, never to whichever account was being impersonated a moment ago.
   */
  startImpersonation(user: SessionUser): void {
    if (!this.isBrowser) return;
    localStorage.setItem(IMPERSONATING_FLAG, 'true');
    this.cacheSession(user);
  }

  /**
   * Clears the local impersonation flag. The real session swap back to the admin's own cookies
   * already happened server-side (UserService.stopImpersonation(), POST /user/stopImpersonation)
   * -- callers must cache the freshly-restored admin profile themselves (e.g. via a follow-up
   * getUser() call) once that succeeds; this only updates what's cached to match. A no-op
   * (returns false) if impersonation wasn't active.
   */
  endImpersonation(): boolean {
    if (!this.isImpersonating()) return false;
    localStorage.removeItem(IMPERSONATING_FLAG);
    return true;
  }

  /**
   * Tells the server to end this session (clears the HttpOnly cookies -- JS can't touch them
   * itself) and drops the cached profile. Best-effort: the server call never blocks the local
   * sign-out, since a dead/unreachable backend must never trap someone in a "logged in" UI.
   */
  private endServerSession(): void {
    this.http.post(environment.api + '/user/logout', {}).subscribe({ error: () => { /* best effort */ } });
  }

  /** GN-49: must reset the NgRx `user` state too, not just the cached profile -- see
   *  UserService#logout for the full explanation (this is the InactivityService's own logout
   *  path, the other of the two real "sign this browser tab out" entry points). */
  logout(): void {
    this.endServerSession();
    this.clearTokens();
    this.store.dispatch(logoutUser());
    this.authRedirect.goToLogin();
  }
}
