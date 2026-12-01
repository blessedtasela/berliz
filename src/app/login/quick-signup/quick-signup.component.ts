import { AfterViewInit, Component } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { ForgotPasswordModalComponent } from 'src/app/dashboard/user/forgot-password-modal/forgot-password-modal.component';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { SocialAuthService } from 'src/app/services/social-auth.service';
import { emailExtensionValidator, genericError, passwordMatchValidator } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-quick-signup',
    templateUrl: './quick-signup.component.html',
    styleUrls: ['./quick-signup.component.css'],
    standalone: false
})
export class QuickSignupComponent implements AfterViewInit {
  quickSignupForm!: FormGroup;
  invalidForm: boolean = false;
  responseMessage: any;
  /** Inline error shown above the submit button (failed sign-up, invalid form, social sign-up failure). */
  submitError: string | null = null;
  /** True once the official "Sign in with Google" button has actually rendered. */
  googleReady = false;
  /** Gates every sign-up path here (email/password, Google, Facebook) -- not part of the reactive form since it also covers the two social buttons, which bypass that form entirely. */
  agreedToTerms = false;

  /** From a shared referral link (?ref=<userId>) -- passed through to quickAdd/social signup so both sides get a reward once this account activates. */
  private referredBy: string | null = null;

  constructor(private fb: FormBuilder,
    private router: Router,
    private route: ActivatedRoute,
    private dialog: MatDialog,
    private userService: UserService,
    private authService: AuthService,
    private ngxService: NgxUiLoaderService,
    private snackBarService: SnackBarService,
    private socialAuthService: SocialAuthService) {
    this.referredBy = this.route.snapshot.queryParamMap.get('ref');
  }

  ngOnInit(): void {
    this.quickSignupForm = this.fb.group({
      'email': ['', Validators.compose([Validators.required, Validators.email, emailExtensionValidator(['com', 'org'])])],
      'password': ['', Validators.compose([Validators.required, Validators.minLength(8)])],
      'confirmPassword': ['', Validators.compose([Validators.required, Validators.minLength(8)])],
    },
      { validator: passwordMatchValidator });
  }

  /**
   * Google's redirect-mode fallback (see social-auth.service.ts' renderGoogleButton) always
   * lands back on `/login` -- SocialAuthRest#googleRedirectCallback has no notion of "which page
   * started this," and that's fine: `LoginFormComponent`'s own `ngOnInit` already handles a
   * completed/failed callback generically regardless of whether it was started from here or
   * there, so there's nothing for this component to do on landing. The agreedToTerms gate around
   * this button (pointer-events-none until checked, see the template) already ran before the
   * click that triggers this fallback in the first place, so no consent check is being skipped.
   */
  ngAfterViewInit(): void {
    this.socialAuthService.renderGoogleButton('googleSignUpButton', (idToken) => this.handleGoogleCredential(idToken))
      .then(() => { this.googleReady = true; })
      .catch(() => { this.googleReady = false; });
  }

  openForgotPassword() {
    const dialogRef = this.dialog.open(ForgotPasswordModalComponent, {
      width: '496px',
      maxWidth: '95vw',
      disableClose: true
    });

    dialogRef.afterClosed().subscribe(result => {
    });
  }

  quickSignup(): void {
    this.submitError = null;
    if (!this.agreedToTerms) {
      this.submitError = 'You must agree to the Terms and Privacy Policy to create an account.';
      return;
    }
    if (this.quickSignupForm.invalid) {
      this.invalidForm = true;
      this.responseMessage = 'Invalid form';
      this.quickSignupForm.markAllAsTouched();
      this.submitError = 'Enter a valid email address and a matching password of at least 8 characters.';
      this.ngxService.stop();
    } else {
      this.ngxService.start();
      const payload = this.referredBy
        ? { ...this.quickSignupForm.value, referredBy: this.referredBy }
        : this.quickSignupForm.value;
      const email = this.quickSignupForm.value.email;
      this.userService.quickAdd(payload)
        .subscribe((response: any) => {
          this.invalidForm = false;
          this.responseMessage = response?.message || 'Check your email for an activation code.';
          this.snackBarService.openSnackBar(this.responseMessage, "");
          this.ngxService.stop();
          this.quickSignupForm.reset();
          // Straight to activation with the email pre-filled -- the account
          // isn't active until the emailed code is entered, so /login alone
          // would just leave the user stuck not knowing what to do next.
          this.router.navigate(['/login/activate-account'], { queryParams: { email } });
        },
          (error: any) => {
            this.ngxService.stop();
            console.error("error");
            if (error.error?.message) {
              this.responseMessage = error.error?.message;
            } else {
              this.responseMessage = genericError;
            }
            this.submitError = this.responseMessage;
          });
    }
  }

  clear() {
    this.quickSignupForm.reset();
    this.submitError = null;
  }

  /** Fallback click handler shown only while Google Sign-In isn't configured yet. */
  loginWithGoogleFallback(): void {
    this.submitError = 'Google sign-up is not configured yet. Please try again later.';
  }

  private handleGoogleCredential(idToken: string): void {
    if (!this.agreedToTerms) {
      this.submitError = 'You must agree to the Terms and Privacy Policy to create an account.';
      return;
    }
    this.ngxService.start();
    this.userService.loginWithGoogle(idToken, this.referredBy).subscribe({
      next: (response: any) => this.handleSocialAuthResponse(response),
      error: (error: any) => this.handleSocialAuthError(error),
    });
  }

  loginWithFacebook(): void {
    this.submitError = null;
    if (!this.agreedToTerms) {
      this.submitError = 'You must agree to the Terms and Privacy Policy to create an account.';
      return;
    }
    this.socialAuthService.loginWithFacebook()
      .then((accessToken) => {
        this.ngxService.start();
        this.userService.loginWithFacebook(accessToken, this.referredBy).subscribe({
          next: (response: any) => this.handleSocialAuthResponse(response),
          error: (error: any) => this.handleSocialAuthError(error),
        });
      })
      .catch((err: any) => {
        this.submitError = err?.message || 'Facebook sign-up is not configured yet.';
      });
  }

  private handleSocialAuthResponse(response: any): void {
    this.ngxService.stop();
    // A successful web sign-in has no accessToken in the body anymore -- it's in an HttpOnly
    // cookie the backend just set (security hardening, Dec 2026) -- so the ApiResponse's own
    // flag is the real success signal now.
    if (!response?.success) {
      this.responseMessage = response?.message || genericError;
      this.submitError = this.responseMessage;
      return;
    }

    this.authService.cacheSession(response?.data?.user);
    this.userService.startRefreshTokenTimer();
    this.responseMessage = response?.message;
    this.snackBarService.openSnackBar(this.responseMessage, '');
    this.router.navigate(['/dashboard']);
  }

  private handleSocialAuthError(error: any): void {
    this.ngxService.stop();
    this.responseMessage = error.error?.message || genericError;
    this.submitError = this.responseMessage;
  }

}

