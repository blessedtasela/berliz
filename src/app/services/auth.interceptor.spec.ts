import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { HttpClient, HttpEventType, HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { provideMockStore } from '@ngrx/store/testing';

import { AuthInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('TokenInterceptorInterceptor', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [RouterTestingModule],
    providers: [
        AuthInterceptor,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideMockStore(),
    ]
}));

  it('should be created', () => {
    const interceptor: AuthInterceptor = TestBed.inject(AuthInterceptor);
    expect(interceptor).toBeTruthy();
  });
});

/**
 * A stale token left in localStorage from a previous session used to force
 * ANY 401 on ANY page straight to /login -- including a purely public page
 * (home, trainers, centers, ...) that never required being signed in, which
 * made the whole app look like it demanded a login just to browse it. The
 * fix: only navigate away when the visitor is actually on a route that
 * needs auth (everything under /dashboard); elsewhere just drop the dead
 * tokens and let the public page keep rendering.
 */
describe('AuthInterceptor forceLogout routing', () => {
  let httpMock: HttpTestingController;
  let http: HttpClient;
  let router: Router;
  let authService: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
    imports: [RouterTestingModule],
    providers: [
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideMockStore(),
    ]
});

    httpMock = TestBed.inject(HttpTestingController);
    http = TestBed.inject(HttpClient);
    router = TestBed.inject(Router);
    authService = TestBed.inject(AuthService);
    // A cached session (no raw token -- that's an HttpOnly cookie now) is what puts the
    // interceptor on the 401-triggered-refresh path at all; with nothing cached it just lets
    // the 401 bubble (see the "logged-out visitor" case in the main describe block above).
    authService.cacheSession({ id: 1, email: 'a@b.co', role: 'user' });
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearTokens();
  });

  it('does not navigate to /login when a 401 (whose refresh also fails) hits on a public-feeling route', async () => {
    spyOn(router, 'navigate');
    Object.defineProperty(router, 'url', { value: '/trainers', configurable: true });

    const request$ = http.get('/api/trainer/getActiveTrainers').subscribe({ error: () => {} });
    httpMock.expectOne('/api/trainer/getActiveTrainers').flush('unauthorized', { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(req => req.url.endsWith('/user/refreshToken')).flush({ success: false, message: 'Refresh token is required' });

    expect(router.navigate).not.toHaveBeenCalled();
    expect(authService.hasSession()).toBeFalse();
    request$.unsubscribe();
  });

  it('navigates to /login when a 401 (whose refresh also fails) hits on a protected dashboard route', () => {
    spyOn(router, 'navigate');
    Object.defineProperty(router, 'url', { value: '/dashboard/my-bookings', configurable: true });

    const request$ = http.get('/api/booking/getMyBookings').subscribe({ error: () => {} });
    httpMock.expectOne('/api/booking/getMyBookings').flush('unauthorized', { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(req => req.url.endsWith('/user/refreshToken')).flush({ success: false, message: 'Refresh token is required' });

    expect(router.navigate).toHaveBeenCalledWith(['/login'], jasmine.any(Object));
    request$.unsubscribe();
  });

  it('retries the original request with the refreshed session instead of logging out, when the refresh succeeds', () => {
    Object.defineProperty(router, 'url', { value: '/dashboard/my-bookings', configurable: true });

    let result: any;
    const request$ = http.get('/api/booking/getMyBookings').subscribe({ next: r => (result = r) });
    httpMock.expectOne('/api/booking/getMyBookings').flush('unauthorized', { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(req => req.url.endsWith('/user/refreshToken'))
      .flush({ success: true, data: { user: { id: 1, email: 'a@b.co', role: 'user' } } });
    httpMock.expectOne('/api/booking/getMyBookings').flush({ data: ['ok'] });

    expect(result).toEqual({ data: ['ok'] });
    expect(authService.hasSession()).toBeTrue();
    request$.unsubscribe();
  });

  /**
   * CM-03: a 403 used to navigate to /dashboard unconditionally, so hitting a genuine permission bug
   * (e.g. messaging a connection) silently bounced the user away from whatever they were doing instead
   * of letting them see what happened. It now just bubbles, like every error besides 401.
   */
  it('does not navigate anywhere on a 403 -- it bubbles to the caller', () => {
    spyOn(router, 'navigate');
    Object.defineProperty(router, 'url', { value: '/dashboard/messages', configurable: true });
    let caught: any = null;

    const request$ = http.get('/api/message/getConversation').subscribe({ error: err => { caught = err; } });
    httpMock.expectOne('/api/message/getConversation').flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect(router.navigate).not.toHaveBeenCalled();
    expect(caught?.status).toBe(403);
    request$.unsubscribe();
  });
});

/**
 * Uploads used to be cut off after a flat 90 s however much had gone up, so a healthy 50 MB video on a
 * slow mobile connection failed. Now only silence (no progress, no response) ends one.
 */
describe('AuthInterceptor upload timeouts', () => {
  let httpMock: HttpTestingController;
  let http: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      providers: [
        { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        provideMockStore(),
      ]
    });
    httpMock = TestBed.inject(HttpTestingController);
    http = TestBed.inject(HttpClient);
  });

  afterEach(() => httpMock.verify());

  it('keeps a slow upload alive for longer than the old 90 s cap as long as bytes keep going up', fakeAsync(() => {
    let finished = false;
    let failed: any;
    const form = new FormData();
    form.append('files', new Blob(['x']), 'a.mp4');
    http.post('/api/strapi/upload', form, { reportProgress: true, observe: 'events' })
      .subscribe({ next: e => { if (e.type === HttpEventType.Response) finished = true; }, error: e => (failed = e) });
    const req = httpMock.expectOne('/api/strapi/upload');

    for (let i = 1; i <= 8; i++) {
      tick(60_000); // 8 minutes in total, a progress event every minute
      req.event({ type: HttpEventType.UploadProgress, loaded: i * 10, total: 100 });
    }
    expect(failed).toBeUndefined();
    req.flush([]);
    expect(finished).toBeTrue();
  }));

  it('gives up on an upload that goes silent', fakeAsync(() => {
    let failed: any;
    const form = new FormData();
    form.append('files', new Blob(['x']), 'a.mp4');
    http.post('/api/strapi/upload', form, { reportProgress: true, observe: 'events' }).subscribe({ error: e => (failed = e) });
    httpMock.expectOne('/api/strapi/upload');

    tick(121_000);
    expect(failed?.error?.message).toContain('taking too long');
    flush();
  }));

  it('still times ordinary requests out after 20 s', fakeAsync(() => {
    let failed: any;
    http.get('/api/trainer/getActiveTrainers').subscribe({ error: e => (failed = e) });
    httpMock.expectOne('/api/trainer/getActiveTrainers');

    tick(21_000);
    expect(failed?.error?.message).toContain('taking too long');
    flush();
  }));

  // Deleting an account makes the server contact Apple and Stripe before it answers, so a 20 s cut-off would
  // report "failed" for an account that was in fact deleted.
  it('gives account deletion longer than 20 s to answer, but not forever', fakeAsync(() => {
    let failed: any;
    let answered = false;
    http.post('/api/account/delete', {}).subscribe({ next: () => (answered = true), error: e => (failed = e) });
    const req = httpMock.expectOne('/api/account/delete');

    tick(45_000);
    expect(failed).withContext('still waiting at 45 s').toBeUndefined();

    req.flush({ message: '', data: { deleted: true, message: '' }, success: true, statusCode: 200 });
    expect(answered).toBeTrue();
  }));

  it('does give up on account deletion after a minute of silence', fakeAsync(() => {
    let failed: any;
    http.post('/api/account/delete', {}).subscribe({ error: e => (failed = e) });
    httpMock.expectOne('/api/account/delete');

    tick(61_000);
    expect(failed?.error?.message).toContain('taking too long');
    flush();
  }));
});
