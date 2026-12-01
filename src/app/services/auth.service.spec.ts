import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { AuthService } from './auth.service';
import { AuthRedirectService } from './auth-redirect.service';
import { logoutUser } from '../state/user/user.actions';

describe('AuthService', () => {
  let service: AuthService;
  let store: MockStore;
  let httpMock: HttpTestingController;
  let authRedirect: jasmine.SpyObj<AuthRedirectService>;

  const user = (overrides: Partial<{ id: number; email: string; role: string; superAdmin: boolean }> = {}) => ({
    id: 1, email: 'a@b.co', role: 'user', ...overrides,
  });

  beforeEach(() => {
    authRedirect = jasmine.createSpyObj('AuthRedirectService', ['goToLogin']);
    TestBed.configureTestingModule({
      providers: [
        provideMockStore(),
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: AuthRedirectService, useValue: authRedirect },
      ],
    });
    service = TestBed.inject(AuthService);
    store = TestBed.inject(MockStore);
    httpMock = TestBed.inject(HttpTestingController);
    localStorage.clear();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('cacheSession / identity getters', () => {
    it('caches id/email/role from the user object the backend returns at login/refresh time', () => {
      service.cacheSession(user({ id: 7, email: 'trainer@example.com', role: 'trainer' }));

      expect(service.getCurrentUserId()).toBe(7);
      expect(service.getCurrentUserEmail()).toBe('trainer@example.com');
      expect(service.getCurrentUserRole()).toBe('trainer');
      expect(service.isTrainer()).toBeTrue();
      expect(service.isAdmin()).toBeFalse();
    });

    it('caches the superAdmin flag, replacing what used to be decoded off the JWT', () => {
      service.cacheSession(user({ role: 'admin', superAdmin: true }));
      expect(service.isSuperAdmin()).toBeTrue();
    });

    it('is nothing at all with no cached session', () => {
      expect(service.getCurrentUserId()).toBeNull();
      expect(service.getCurrentUserEmail()).toBeNull();
      expect(service.getCurrentUserRole()).toBeNull();
      expect(service.isSuperAdmin()).toBeFalse();
    });

    it('a null/undefined user is a no-op, never throws', () => {
      expect(() => service.cacheSession(null)).not.toThrow();
      expect(() => service.cacheSession(undefined)).not.toThrow();
      expect(service.hasSession()).toBeFalse();
    });
  });

  // GN-59: route guards must not hard-log-out a session whose access token merely
  // *looks* expired by this device's own clock -- the refresh token (and the
  // actual session) is still alive; see AuthService#hasSession's own doc comment.
  describe('hasSession / isAuthenticated', () => {
    it('hasSession is true whenever a profile is cached, even one whose guessed expiry has already passed', () => {
      service.cacheSession(user());
      spyOn(service, 'isAuthenticated').and.returnValue(false);

      expect(service.hasSession()).toBeTrue();
    });

    it('hasSession is false with nothing cached', () => {
      expect(service.hasSession()).toBeFalse();
    });

    it('isAuthenticated is true right after caching (within the 1-hour guessed lifetime)', () => {
      service.cacheSession(user());
      expect(service.isAuthenticated()).toBeTrue();
    });

    it('isAuthenticated is false once the guessed expiry has passed', () => {
      service.cacheSession(user());
      // Backdate the cached expiry directly, rather than mocking Date.now() -- simpler and
      // avoids fighting zone.js's own timer patching under Jasmine's clock mock.
      const stored = JSON.parse(localStorage.getItem('session_profile')!);
      stored.expiresAt = Date.now() - 1000;
      localStorage.setItem('session_profile', JSON.stringify(stored));

      expect(service.isAuthenticated()).toBeFalse();
      expect(service.hasSession()).toBeTrue(); // still a session -- just a refresh TRIGGER, not a logout
    });
  });

  // GN-49: the InactivityService logout path only cleared tokens, never the NgRx user state.
  describe('logout', () => {
    it('tells the server to end the session, clears the cached profile, dispatches logoutUser(), and redirects to login', () => {
      service.cacheSession(user());
      const dispatchSpy = spyOn(store, 'dispatch');

      service.logout();

      httpMock.expectOne(req => req.url.endsWith('/user/logout')).flush({});
      expect(service.hasSession()).toBeFalse();
      expect(dispatchSpy).toHaveBeenCalledWith(logoutUser());
      expect(authRedirect.goToLogin).toHaveBeenCalled();
    });

    it('still signs out locally even if the server call fails -- a dead backend must never trap someone in a logged-in UI', () => {
      service.cacheSession(user());

      service.logout();

      httpMock.expectOne(req => req.url.endsWith('/user/logout')).flush('down', { status: 500, statusText: 'Server Error' });
      expect(service.hasSession()).toBeFalse();
      expect(authRedirect.goToLogin).toHaveBeenCalled();
    });
  });

  // GN-78: super-admin impersonation. The real token swap happens server-side now (HttpOnly
  // cookies) -- this only tracks the local flag and the impersonated user's cached profile.
  describe('impersonation', () => {
    it('is not impersonating by default', () => {
      expect(service.isImpersonating()).toBeFalse();
    });

    it('startImpersonation raises the flag and caches the impersonated user', () => {
      service.cacheSession(user({ email: 'admin@example.com', role: 'admin' }));

      service.startImpersonation(user({ id: 42, email: 'target@example.com', role: 'trainer' }));

      expect(service.isImpersonating()).toBeTrue();
      expect(service.getCurrentUserEmail()).toBe('target@example.com');
      expect(service.getCurrentUserRole()).toBe('trainer');
    });

    it('endImpersonation clears the flag and reports it was active', () => {
      service.startImpersonation(user());

      const wasImpersonating = service.endImpersonation();

      expect(wasImpersonating).toBeTrue();
      expect(service.isImpersonating()).toBeFalse();
    });

    it('endImpersonation is a no-op (returns false) when nothing is being impersonated', () => {
      expect(service.endImpersonation()).toBeFalse();
    });

    it('clearTokens also drops the impersonation flag, so a later unrelated login never misreports as impersonating', () => {
      service.startImpersonation(user());

      service.clearTokens();

      expect(service.isImpersonating()).toBeFalse();
    });
  });
});
