import { pendingGuestBookingPath } from 'src/app/booking/guest-booking-draft';
import { AfterViewInit, Component, OnInit, ViewChild } from '@angular/core';
import { FormGroup, FormBuilder, Validators, NgForm } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { ForgotPasswordModalComponent } from 'src/app/dashboard/user/forgot-password-modal/forgot-password-modal.component';
import { Login } from 'src/app/models/users.interface';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { SocialAuthService } from 'src/app/services/social-auth.service';
import { WebAuthnService } from 'src/app/services/webauthn.service';
import { emailExtensionValidator, genericError } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-login-form',
    templateUrl: './login-form.component.html',
    styleUrls: ['./login-form.component.css'],
    standalone: false
})
export class LoginFormComponent implements OnInit, AfterViewInit {
  loginForm!: FormGroup;
  loginInterface: Login | undefined;
  invalidForm: boolean = false;
  invalidLogin: string = '';
  username: string = '';
  password: string = '';
  responseMessage: any;
  /** Inline error shown above the Login button (wrong password, unverified email, social/passkey failure, ...). */
  submitError: string | null = null;
  /** Inline error shown under the "resend activation email" field. */
  activationError: string | null = null;
  /** True once the official "Sign in with Google" button has actually rendered. */
  googleReady = false;
  /** True once we've confirmed this device actually has Face ID/Touch ID/Windows Hello available. */
  passkeyAvailable = false;
  passkeyLoading = false;
  @ViewChild('activationEmail')
  activationEmail!: NgForm;

  /**
   * Set when this page is opened inside the Berliz mobile app's in-app
   * browser — the app has no native Google/Facebook SDK, so it opens this
   * page instead and waits for a redirect back to itself. Holds the app's
   * own callback URI (e.g. `exp://…` / `berliz://…`), read from
   * `?mobileRedirect=`. Present regardless of which method the user
   * completes login with — see completeAuth().
   *
   * SG-08: validated against {@link isAllowedMobileRedirect} the moment it's read, below --
   * completeAuth() puts a fresh access+refresh token pair directly onto this URL and
   * navigates to it, so an unvalidated value here is a same-page token-exfiltration open
   * redirect (`?mobileRedirect=https://attacker.example` hands the victim's session to
   * the attacker the instant they log in). An invalid value is treated as absent, not
   * rejected outright -- login still succeeds as an ordinary web session.
   */
  private mobileRedirect: string | null = null;

  /** AuthContext.tsx's `loginWithWeb()` only ever sends `Linking.createURL('auth-callback')` --
   *  `berliz://…` for a standalone/production build, `exp://…` or `exp+berliz://…` under
   *  Expo Go in development. Nothing else is ever a legitimate value here. */
  private isAllowedMobileRedirect(value: string): boolean {
    try {
      const protocol = new URL(value).protocol; // e.g. "berliz:", "exp:", "exp+berliz:"
      return protocol === 'berliz:' || protocol.startsWith('exp');
    } catch {
      return false; // not even a parseable absolute URL
    }
  }

  constructor(private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private dialog: MatDialog,
    private userService: UserService,
    private authService: AuthService,
    private ngxService: NgxUiLoaderService,
    private snackBarService: SnackBarService,
    private socialAuthService: SocialAuthService,
    private webAuthnService: WebAuthnService) {
    this.invalidLogin = ''
  }

  /**
   * Where to send the user once they're signed in. Set by AuthGuard when it
   * blocked a protected route, or by AuthRedirectService.goToLogin() when some
   * other "you need to log in to do that" gate sent them here — defaults to
   * /dashboard when neither applies (a plain, unprompted visit to /login).
   * Only ever a same-origin relative path — never trust this into an open
   * redirect to an attacker-controlled host.
   */
  private get returnUrl(): string {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    if (url && url.startsWith('/') && !url.startsWith('//')) return url;
    // Came from a guest booking (sign-up and email activation drop the returnUrl): go back to finish it.
    return pendingGuestBookingPath() ?? '/dashboard';
  }

  /** Why the visitor landed here, when a protected page sent them: shown instead of the generic "Enter your details below". */
  get gateMessage(): string | null {
    const url = this.route.snapshot.queryParamMap.get('returnUrl');
    if (!url || !url.startsWith('/') || url.startsWith('//')) return null;
    return url.startsWith('/dashboard') ? 'Log in to view your dashboard.' : 'Log in to continue.';
  }

  /** From a shared referral link (?ref=<userId>) -- only meaningful if signing in here creates a brand-new account. */
  private get referredBy(): string | null {
    return this.route.snapshot.queryParamMap.get('ref');
  }

  ngAfterViewInit(): void {
    this.socialAuthService.renderGoogleButton('googleSignInButton', (idToken) => this.handleGoogleCredential(idToken), this.mobileRedirect)
      .then(() => { this.googleReady = true; })
      .catch(() => { this.googleReady = false; });

    // Load the Facebook SDK now, not on click — FB.login()'s popup needs to open
    // synchronously within the click handler on mobile browsers, and an unloaded
    // SDK forces an await there that breaks that chain (see preloadFacebookSdk's
    // own comment for what that looks like to the user).
    this.socialAuthService.preloadFacebookSdk();
  }

  ngOnInit(): void {
    this.loginForm = this.fb.group({
      email: ['', Validators.compose([Validators.required, Validators.email, emailExtensionValidator(['com', 'org'])])],
      password: ['', Validators.compose([Validators.required, Validators.minLength(8)])],
    });

    this.webAuthnService.isPlatformAuthenticatorAvailable().then(available => this.passkeyAvailable = available);

    const rawMobileRedirect = this.route.snapshot.queryParamMap.get('mobileRedirect');
    this.mobileRedirect = rawMobileRedirect && this.isAllowedMobileRedirect(rawMobileRedirect) ? rawMobileRedirect : null;

    // Landing back here from Google's redirect-mode callback (see SocialAuthRest#
    // googleRedirectCallback / renderGoogleButton's own doc comment) -- if that endpoint had a
    // valid mobileRedirect, it sends the user straight to the app's own URI scheme and this page
    // never loads at all, so reaching this branch always means an ordinary web session.
    const googleAuthComplete = this.route.snapshot.queryParamMap.get('googleAuthComplete');
    if (googleAuthComplete) {
      // Security hardening (Dec 2026): the backend sets the session cookie directly on that
      // redirect response now instead of putting tokens in this URL (a URL ends up in browser
      // history and server logs) -- just fetch the now-signed-in user and cache it.
      this.userService.getUser().subscribe({
        next: (res) => {
          this.authService.cacheSession(res?.data as any);
          this.navigateAfterLogin();
        },
        error: () => {
          this.submitError = 'Something went wrong signing in with Google. Please try again.';
        }
      });
      return;
    }
    const googleAuthError = this.route.snapshot.queryParamMap.get('googleAuthError');
    if (googleAuthError) {
      this.submitError = googleAuthError;
      return;
    }

    // Skip the "already logged in here → bounce to returnUrl" shortcut when
    // this is the mobile hand-off flow (see completeAuth) — a stray web
    // session in this ephemeral in-app browser is unrelated to the app
    // waiting for its token callback, and navigating away would strand it.
    if (this.mobileRedirect) return;

    if (this.authService.hasSession()) {
      this.userService.checkToken().subscribe({
        next: () => this.router.navigateByUrl(this.returnUrl),
        error: () => {
          // session invalid/expired → clear it and stay on login
          this.authService.clearTokens();
        }
      });
    }
  }

  loginWithPasskey(): void {
    this.submitError = null;
    this.passkeyLoading = true;
    this.webAuthnService.loginWithPasskey(this.mobileRedirect)
      .then(response => {
        this.passkeyLoading = false;
        this.handleSocialAuthResponse(response);
      })
      .catch(err => {
        this.passkeyLoading = false;
        // A user-cancelled prompt isn't a real error -- don't scare them with a red toast for it.
        if (err?.name === 'NotAllowedError') return;
        this.submitError = err?.message || 'Passkey login failed.';
      });
  }


  /** The server said the account is not activated yet: offer the activation page. */
  get needsActivation(): boolean {
    return /not yet activated/i.test(this.submitError ?? '');
  }

  get email() {
    return this.loginForm.get('email');
  }

  onEnterKey(event: any) {
    // If the focus is on the social login button, prevent the default behavior
    if (event.target instanceof HTMLButtonElement) {
      event.preventDefault();
    }
  }

  // SG-11: the template passes `activationEmail.value` from an `ngModel` ref (#activationEmail="ngModel"),
  // which is already the plain email string -- NOT an HTMLInputElement. The old `data.value` here was
  // unwrapping a string a second time, always landing on `undefined` and silently sending
  // POST /user/sendActivationToken/ with no email at all (a 404, since the route needs a path segment).
  sendActivationMail(email: string) {
    this.activationError = null;
    if (!email || email.trim() === '') {
      this.activationError = 'Enter the email address you signed up with so we can resend the activation email.';
      return;
    }
    this.userService.sendActivationToken(email)
      .subscribe((response: any) => {
        this.ngxService.stop();
        this.responseMessage = response?.message;
        this.snackBarService.openSnackBar(this.responseMessage, "");
        this.activationEmail.reset();
      },
        (error: any) => {
          this.ngxService.stop();
          console.error("error");
          if (error.error?.message) {
            this.responseMessage = error.error?.message;
          } else {
            this.responseMessage = genericError;
          }
          this.activationError = this.responseMessage;
        });
  }


  login(): void {
    this.submitError = null;
    if (this.loginForm.invalid) {
      this.invalidForm = true;
      this.responseMessage = 'Invalid form';
      this.loginForm.markAllAsTouched();
      this.submitError = 'Enter a valid email address and a password of at least 8 characters.';
      return;
    }

    this.ngxService.start();
    this.userService.login(this.loginForm.value, this.mobileRedirect)
      .subscribe({
        next: (response: any) => {
          // The HttpOnly cookie now carries the tokens for an ordinary web session, so
          // "did login actually succeed" has to read the ApiResponse's own flag -- a
          // successful web login legitimately has no accessToken in the body at all.
          if (!response?.success) {
            // Backend responded 200 but login didn't actually succeed
            // (e.g. wrong password, unactivated account) — don't navigate.
            this.ngxService.stop();
            this.responseMessage = response?.message || genericError;
            this.submitError = this.responseMessage;
            return;
          }

          const auth = response?.data;
          this.invalidForm = false;
          this.loginInterface = auth;
          this.invalidLogin = '';
          this.loginForm.reset();
          // Keep the spinner running through navigation -- /dashboard is lazy-loaded
          // with no preloading strategy, so the chunk fetch/parse can visibly stall
          // the (already spinner-free) login page for a second or two otherwise.
          this.completeAuth(auth, response?.message);
        },
        error: (error: any) => {
          this.ngxService.stop();
          console.error("error");
          if (error.error?.message) {
            this.responseMessage = error.error?.message;
          } else {
            this.responseMessage = genericError;
          }
          this.submitError = this.responseMessage;
        }
      });
  }

  /** Fallback click handler shown only while Google Sign-In isn't configured yet. */
  loginWithGoogleFallback(): void {
    this.submitError = 'Google login is not configured yet. Please try again later.';
  }

  private handleGoogleCredential(idToken: string): void {
    this.ngxService.start();
    this.userService.loginWithGoogle(idToken, this.referredBy, this.mobileRedirect).subscribe({
      next: (response: any) => this.handleSocialAuthResponse(response),
      error: (error: any) => this.handleSocialAuthError(error),
    });
  }

  loginWithFacebook(): void {
    this.submitError = null;
    this.socialAuthService.loginWithFacebook()
      .then((accessToken) => {
        this.ngxService.start();
        this.userService.loginWithFacebook(accessToken, this.referredBy, this.mobileRedirect).subscribe({
          next: (response: any) => this.handleSocialAuthResponse(response),
          error: (error: any) => this.handleSocialAuthError(error),
        });
      })
      .catch((err: any) => {
        this.submitError = err?.message || 'Facebook login is not configured yet.';
      });
  }

  private handleSocialAuthResponse(response: any): void {
    this.ngxService.stop();
    // See login()'s own comment -- a successful web sign-in has no accessToken in the body.
    if (!response?.success) {
      this.responseMessage = response?.message || genericError;
      this.submitError = this.responseMessage;
      return;
    }

    this.completeAuth(response?.data, response?.message);
  }

  /**
   * Shared success tail for password login and both social providers. When
   * this page was opened by the Berliz mobile app (`mobileRedirect`
   * present), hand the tokens back to it via a redirect instead of
   * establishing a session in this browser — the tab is inside an
   * ephemeral in-app browser the mobile app closes right after, so
   * persisting anything here would just leave a stray logged-in web
   * session on a page the user never meant to browse. The app side
   * (`AuthContext`) is what actually stores the session. The backend knows to
   * keep the raw tokens in `auth` for this case (AuthCookieUtil#shouldUseCookies,
   * driven by the same `mobileRedirect` sent with the request) -- an ordinary web
   * session gets them in an HttpOnly cookie instead, invisible here.
   */
  private completeAuth(auth: { accessToken?: string | null; refreshToken?: string | null; user?: any }, message?: string): void {
    if (this.mobileRedirect) {
      const sep = this.mobileRedirect.includes('?') ? '&' : '?';
      window.location.href =
        `${this.mobileRedirect}${sep}accessToken=${encodeURIComponent(auth.accessToken ?? '')}` +
        `&refreshToken=${encodeURIComponent(auth.refreshToken ?? '')}`;
      return;
    }

    this.authService.cacheSession(auth?.user);
    this.userService.startRefreshTokenTimer();
    this.responseMessage = message;
    this.snackBarService.openSnackBar(this.responseMessage, '');
    this.navigateAfterLogin();
  }

  /**
   * Router.navigateByUrl() resolves `false` (never rejects, under normal
   * config) whenever a navigation is silently dropped instead of completing --
   * in practice here that's almost always the /dashboard lazy chunk failing to
   * load because this tab has been open since before the last deploy replaced
   * it (no service worker, so a long-lived tab can sit on a stale build
   * indefinitely; the reported bug -- "login successful" but nothing happens
   * until a manual refresh -- is exactly that: a hard reload fetches the
   * current build, so the same URL that just silently failed then works).
   * Falling back to a real page load here means the user never has to know to
   * refresh -- the app does it for them.
   */
  private navigateAfterLogin(): void {
    const target = this.returnUrl;
    this.router.navigateByUrl(target)
      .then(succeeded => {
        if (!succeeded) {
          window.location.href = target;
        }
      })
      .catch(() => {
        window.location.href = target;
      })
      .finally(() => this.ngxService.stop());
  }

  private handleSocialAuthError(error: any): void {
    this.ngxService.stop();
    this.responseMessage = error.error?.message || genericError;
    this.submitError = this.responseMessage;
  }

  clear() {
    this.submitError = null;
    this.loginForm.reset();
    this.invalidForm = false;
    this.invalidLogin = '';
    this.responseMessage = '';
  }

  openForgotPassword() {
    const dialogRef = this.dialog.open(ForgotPasswordModalComponent, {
      maxWidth: '400px',
      disableClose: true
    });

    dialogRef.afterClosed().subscribe(result => {
    });
  }

}

