import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { QuickSignupComponent } from './quick-signup.component';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { SocialAuthService } from 'src/app/services/social-auth.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { MatDialog } from '@angular/material/dialog';

describe('QuickSignupComponent', () => {
  let component: QuickSignupComponent;
  let fixture: ComponentFixture<QuickSignupComponent>;
  let userService: jasmine.SpyObj<UserService>;
  let authService: jasmine.SpyObj<AuthService>;
  let socialAuthService: jasmine.SpyObj<SocialAuthService>;
  let snackBarService: jasmine.SpyObj<SnackBarService>;
  let router: Router;

  const sessionUser = { id: 1, email: 'new.user@example.com', role: 'user' };

  // The access/refresh tokens are in an HttpOnly cookie for a web sign-up (security hardening,
  // Dec 2026), never in this body.
  const successResponse = (user: any = sessionUser) => ({
    message: 'Login successful',
    success: true,
    statusCode: 200,
    data: { accessToken: null, refreshToken: null, user },
  }) as any;

  beforeEach(() => {
    userService = jasmine.createSpyObj('UserService', [
      'quickAdd', 'loginWithGoogle', 'loginWithFacebook', 'startRefreshTokenTimer',
    ]);
    authService = jasmine.createSpyObj('AuthService', ['cacheSession']);

    socialAuthService = jasmine.createSpyObj('SocialAuthService', ['renderGoogleButton', 'loginWithFacebook']);
    socialAuthService.renderGoogleButton.and.returnValue(Promise.resolve());

    snackBarService = jasmine.createSpyObj('SnackBarService', ['openSnackBar', 'dismiss']);

    TestBed.configureTestingModule({
      declarations: [QuickSignupComponent],
      imports: [CommonModule, FormsModule, ReactiveFormsModule],
      providers: [
        { provide: UserService, useValue: userService },
        { provide: AuthService, useValue: authService },
        { provide: SocialAuthService, useValue: socialAuthService },
        { provide: SnackBarService, useValue: snackBarService },
        { provide: NgxUiLoaderService, useValue: jasmine.createSpyObj('NgxUiLoaderService', ['start', 'stop']) },
        { provide: MatDialog, useValue: jasmine.createSpyObj('MatDialog', ['open']) },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });

    fixture = TestBed.createComponent(QuickSignupComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('asks SocialAuthService to render the official Google button into #googleSignUpButton', () => {
    fixture.detectChanges();
    expect(socialAuthService.renderGoogleButton).toHaveBeenCalledWith('googleSignUpButton', jasmine.any(Function));
  });

  it('sets googleReady=true once the button actually renders', fakeAsync(() => {
    fixture.detectChanges();
    tick();
    expect(component.googleReady).toBeTrue();
  }));

  it('signs the user in when the GIS callback fires with an ID token', fakeAsync(() => {
    userService.loginWithGoogle.and.returnValue(of(successResponse()));
    fixture.detectChanges();
    tick();

    const onCredential = socialAuthService.renderGoogleButton.calls.mostRecent().args[1] as (t: string) => void;
    component.agreedToTerms = true;
    onCredential('the-google-id-token');

    expect(userService.loginWithGoogle).toHaveBeenCalledWith('the-google-id-token', null);
    expect(authService.cacheSession).toHaveBeenCalledWith(sessionUser);
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  }));

  describe('quickSignup (plain email + password)', () => {
    it('goes to activate-account with the email pre-filled, not a bare /login', () => {
      userService.quickAdd.and.returnValue(of({
        message: 'Check your email', success: true, statusCode: 200, data: '',
      }) as any);
      fixture.detectChanges();

      component.quickSignupForm.setValue({
        email: 'new.user@example.com',
        password: 'password123',
        confirmPassword: 'password123',
      });
      component.agreedToTerms = true;

      component.quickSignup();

      expect(userService.quickAdd).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(
        ['/login/activate-account'],
        { queryParams: { email: 'new.user@example.com' } }
      );
    });
  });

  describe('loginWithFacebook', () => {
    it('signs the user up on a successful Facebook popup + backend verification', fakeAsync(() => {
      socialAuthService.loginWithFacebook.and.returnValue(Promise.resolve('fb-access-token'));
      userService.loginWithFacebook.and.returnValue(of(successResponse()));
      fixture.detectChanges();
      tick();

      component.agreedToTerms = true;
      component.loginWithFacebook();
      tick();

      expect(userService.loginWithFacebook).toHaveBeenCalledWith('fb-access-token', null);
      expect(authService.cacheSession).toHaveBeenCalledWith(sessionUser);
      expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
    }));

    it('surfaces the backend error message when Facebook token verification fails', fakeAsync(() => {
      socialAuthService.loginWithFacebook.and.returnValue(Promise.resolve('fb-access-token'));
      userService.loginWithFacebook.and.returnValue(throwError(() => ({ error: { message: 'Invalid Facebook token' } })));
      fixture.detectChanges();
      tick();

      component.agreedToTerms = true;
      component.loginWithFacebook();
      tick();

      expect(router.navigate).not.toHaveBeenCalledWith(['/dashboard']);
      expect(component.submitError).toBe('Invalid Facebook token');
    }));
  });

  describe('Terms and Privacy agreement (SG-06)', () => {
    it('blocks quickSignup until the box is checked, even with a valid form', () => {
      fixture.detectChanges();
      component.quickSignupForm.setValue({
        email: 'new.user@example.com',
        password: 'password123',
        confirmPassword: 'password123',
      });

      component.quickSignup();

      expect(userService.quickAdd).not.toHaveBeenCalled();
      expect(component.submitError).toContain('Terms and Privacy Policy');
    });

    it('blocks Facebook sign-up until the box is checked', () => {
      fixture.detectChanges();
      component.loginWithFacebook();
      expect(socialAuthService.loginWithFacebook).not.toHaveBeenCalled();
      expect(component.submitError).toContain('Terms and Privacy Policy');
    });

    it('blocks the Google credential callback until the box is checked', fakeAsync(() => {
      fixture.detectChanges();
      tick();
      const onCredential = socialAuthService.renderGoogleButton.calls.mostRecent().args[1] as (t: string) => void;

      onCredential('the-google-id-token');

      expect(userService.loginWithGoogle).not.toHaveBeenCalled();
      expect(component.submitError).toContain('Terms and Privacy Policy');
    }));
  });
});
