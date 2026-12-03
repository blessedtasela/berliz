import { Component, ViewChild } from '@angular/core';
import { FormGroup, FormBuilder, Validators, AbstractControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { DeviceFingerprintService } from 'src/app/services/device-fingerprint.service';
import { LocationFormComponent } from 'src/app/shared/location-form/location-form.component';
import { GENDER_OPTIONS } from 'src/app/shared/constants/gender-options';
import { localDateString } from 'src/app/utils/local-date';
import {
  emailExtensionValidator,
  passwordMatchValidator,
  genericError,
  imageValidator,
  minimumAgeValidator
} from 'src/validators/form-validators.module';

/** Berliz requires signups to be 18 or older (Terms and Privacy both say so). */
export const MINIMUM_SIGNUP_AGE = 18;

@Component({
    selector: 'app-signup',
    templateUrl: './signup.component.html',
    styleUrls: ['./signup.component.css'],
    standalone: false
})
export class SignupComponent {
  genders = GENDER_OPTIONS;
  signupForm!: FormGroup;
  invalidForm = false;
  formIndex = 0;
  responseMessage: string = '';
  /** Inline error shown above the Back/Create account buttons (failed sign-up, incomplete form). */
  submitError: string | null = null;
  /** GN-55: submitForm() had no in-flight guard of its own -- it relied entirely on the
   *  ngx-ui-loader overlay to keep a double-click from double-submitting, which doesn't cover a
   *  second Enter-key press or a slow first frame before the overlay paints. */
  submitting = false;
  selectedImage: File | null = null;
  imagePreview: string = '';
  @ViewChild(LocationFormComponent) locationFormComponent!: LocationFormComponent;

  /** From a shared referral link (?ref=<userId>) -- passed through to signup so both sides get a reward once this account activates. */
  private referredBy: string | null = null;

  constructor(
    private fb: FormBuilder,
    private userService: UserService,
    private router: Router,
    private route: ActivatedRoute,
    private ngxService: NgxUiLoaderService,
    private snackBarService: SnackBarService,
    private deviceFingerprint: DeviceFingerprintService
  ) {
    this.referredBy = this.route.snapshot.queryParamMap.get('ref');
  }

  ngOnInit(): void {
    this.formIndex = this.getIndex();

    this.signupForm = this.fb.group(
      {
        firstname: ['', [Validators.required, Validators.minLength(2)]],
        lastname: ['', [Validators.required, Validators.minLength(2)]],
        gender: ['', Validators.required],
        dob: ['', [Validators.required, minimumAgeValidator(MINIMUM_SIGNUP_AGE)]],
        // Optional -- a photo-upload prompt blocking account creation was one
        // of the biggest friction points in the old 13-required-field flow.
        // Still validated if one IS provided; just no longer required.
        profilePhoto: ['', [imageValidator()]],

        // Optional -- deferred to post-signup profile completion (the
        // onboarding checklist / "complete your profile" prompt) instead of
        // blocking account creation on 7 more required fields. The backend
        // already tolerates an incomplete profile (JWTFilter.isAccountIncomplete
        // gates specific features on it rather than assuming it's always filled).
        location: this.fb.group({
          country: [null],
          state: [null],
          city: [null],
          countryCode: [null],
          postalCode: [''],
          address: [''],
          phone: ['']
        }),

        email: [
          '',
          [Validators.required, Validators.email, emailExtensionValidator(['com', 'org'])]
        ],
        password: ['', [Validators.required, Validators.minLength(8)]],
        confirmPassword: ['', [Validators.required, Validators.minLength(8)]],
        agreeToTerms: [false, Validators.requiredTrue]
      },
      { validator: passwordMatchValidator }
    );
  }

  f(name: string): AbstractControl {
    return this.signupForm.get(name)!;
  }

  /** Latest birthdate that still satisfies the minimum-age requirement — caps the date picker itself. */
  get maxDob(): string {
    const d = new Date();
    d.setFullYear(d.getFullYear() - MINIMUM_SIGNUP_AGE);
    return localDateString(d);
  }

  isStepValid(step: number): boolean {
    if (step === 0) {
      return (
        this.f('firstname').valid &&
        this.f('lastname').valid &&
        this.f('gender').valid &&
        this.f('dob').valid &&
        this.f('profilePhoto').valid
      );
    }
    if (step === 1) {
      return this.signupForm.get('location')?.valid ?? false;
    }
    return (
      this.f('email').valid &&
      this.f('password').valid &&
      this.f('confirmPassword').valid &&
      this.f('agreeToTerms').valid &&
      !this.signupForm.hasError('passwordMismatch')
    );
  }

  /** The fields each step's own banner/per-field messages depend on (`.dirty`/`.touched` checks
   *  in the template) -- step 1 (location) has no required fields, so there's nothing to mark. */
  private static readonly STEP_FIELDS: Record<number, string[]> = {
    0: ['firstname', 'lastname', 'gender', 'dob', 'profilePhoto'],
    2: ['email', 'password', 'confirmPassword', 'agreeToTerms'],
  };

  handleNextOrSubmit(): void {
    this.invalidForm = !this.isStepValid(this.formIndex);
    if (this.invalidForm) {
      // GN-99: Next used to be [disabled] on validity, which made it do nothing at all for a
      // visitor who hadn't touched the invalid field yet -- a disabled button fires neither
      // click nor submit, so the per-field errors and the "complete all fields" banner (both
      // already built) never had a chance to appear. Marking every field in this step
      // touched+dirty here is what actually makes them show up now that the button stays live.
      (SignupComponent.STEP_FIELDS[this.formIndex] ?? []).forEach(name => {
        const control = this.f(name);
        control.markAsDirty();
        control.markAsTouched();
      });
      return;
    }

    if (this.formIndex < 2) {
      this.formIndex++;
      this.userService.setSignupFormIndex(this.formIndex);
    } else {
      this.submitForm();
    }
  }

  get locationForm(): FormGroup {
    return this.signupForm.get('location') as FormGroup;
  }

  prevStep(): void {
    if (this.formIndex > 0) {
      this.formIndex--;
      this.userService.setSignupFormIndex(this.formIndex);
      this.invalidForm = false;
    }
  }

  getIndex(): number {
    const stored = localStorage.getItem('signUpFormIndex');
    return stored ? +stored : 0;
  }

  onImgSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) return;

    this.selectedImage = file;
    this.signupForm.patchValue({ profilePhoto: file });
    const control = this.signupForm.get('profilePhoto')!;
    control.markAsTouched();
    control.updateValueAndValidity();

    const reader = new FileReader();
    reader.onload = (e: any) => {
      this.imagePreview = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  removeImage(): void {
    if (this.imagePreview) {
      URL.revokeObjectURL(this.imagePreview);
      this.imagePreview = '';
    }
    this.selectedImage = null;
    this.signupForm.patchValue({ profilePhoto: null });
    const control = this.signupForm.get('profilePhoto')!;
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  submitForm(): void {
    if (this.submitting) return;

    this.submitError = null;
    if (this.signupForm.invalid) {
      this.invalidForm = true;
      this.signupForm.markAllAsTouched();
      this.submitError = 'Some sign-up details are missing or invalid. Go back through each step and fix the highlighted fields.';
      return;
    }

    this.submitting = true;
    this.ngxService.start();
    const data = new FormData();
    Object.keys(this.signupForm.controls).forEach(key => {
      // Client-side gate only -- the backend has no use for it and doesn't expect the field.
      if (key === 'agreeToTerms') return;
      const value = this.f(key).value;
      if (key === 'profilePhoto') {
        // SG-09: this field is optional -- appending it with `this.selectedImage` when no photo was
        // picked sent FormData the stringified "null", which Spring's multipart binder can't convert
        // to a MultipartFile (only a genuinely empty string is treated as "no file"). Omitting the key
        // entirely when nothing was picked is how an absent optional multipart field is meant to look.
        if (this.selectedImage) data.append(key, this.selectedImage);
      } else if (key === 'location') {
        Object.entries(value).forEach(([k, v]) => data.append(k, v as string));
      } else {
        data.append(key, value);
      }
    });
    if (this.referredBy) {
      data.append('referredBy', this.referredBy);
    }

    const email = this.f('email').value;
    // PY-32: best-effort -- a fingerprinting failure (very old browser, non-secure context) must never block signup.
    this.deviceFingerprint.get().then(fingerprint => {
      if (fingerprint) data.append('deviceFingerprint', fingerprint);
      this.userService.signup(data).subscribe(
        (resp: any) => {
          this.snackBarService.openSnackBar(resp.message || 'Check your email for an activation code.', '');
          // Straight to activation with the email pre-filled, instead of a bare
          // /login the user has no way to act on yet (the account isn't active
          // until they enter the code Berliz just emailed them).
          this.router.navigate(['/login/activate-account'], { queryParams: { email } });
          this.ngxService.stop();
          this.submitting = false;
        },
        err => {
          this.responseMessage = err.error?.message || genericError;
          this.submitError = this.responseMessage;
          this.ngxService.stop();
          this.submitting = false;
        }
      );
    });
  }



  clear() {
    this.signupForm.reset();
    this.formIndex = 0;
    this.userService.removeSignupFormIndex(this.formIndex);
  }
}