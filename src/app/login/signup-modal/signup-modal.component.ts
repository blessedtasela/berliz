import { Component, EventEmitter } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { CountryService } from 'src/app/services/country.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { DeviceFingerprintService } from 'src/app/services/device-fingerprint.service';
import { GENDER_OPTIONS } from 'src/app/shared/constants/gender-options';
import { fileValidator, emailExtensionValidator, passwordMatchValidator, genericError, minimumAgeValidator } from 'src/validators/form-validators.module';
import { localDateString } from 'src/app/utils/local-date';

/** Berliz requires signups to be 18 or older (Terms and Privacy both say so). */
export const MINIMUM_SIGNUP_AGE = 18;

@Component({
    selector: 'app-signup-modal',
    templateUrl: './signup-modal.component.html',
    styleUrls: ['./signup-modal.component.css'],
    standalone: false
})
export class SignupModalComponent {
  onSignupEmit = new EventEmitter();
  signupForm!: FormGroup;
  genders = GENDER_OPTIONS;
  invalidForm: boolean = false;
  formIndex: number = 0;
  countries: any[] = [];
  responseMessage: any;
  /** Inline error shown above the Create Account button. */
  submitError: string | null = null;
  selectedImage: any;
  /** GN-55: submitForm() had no in-flight guard at all. */
  submitting: boolean = false;

  constructor(private fb: FormBuilder,
    private userService: UserService,
    private countryService: CountryService,
    private router: Router,
    public dialogRef: MatDialogRef<SignupModalComponent>,
    private ngxService: NgxUiLoaderService,
    private snackBarService: SnackBarService,
    private deviceFingerprint: DeviceFingerprintService) { }

  ngOnInit(): void {
    this.formIndex = this.getIndex();
    this.getCountriesData();
    this.signupForm = this.fb.group({
      'firstname': ['', [Validators.required, Validators.minLength(2)]],
      'lastname': ['', [Validators.required, Validators.minLength(2)]],
      'phone': ['', Validators.compose([Validators.required, Validators.minLength(9)])],
      'postalCode': ['', Validators.compose([Validators.required, Validators.minLength(5)])],
      'dob': ['', [Validators.required, minimumAgeValidator(MINIMUM_SIGNUP_AGE)]],
      'gender': ['', Validators.required],
      'country': ['', Validators.required],
      'state': ['', [Validators.required, Validators.minLength(3)]],
      'city': ['', [Validators.required, Validators.minLength(3)]],
      'address': ['', [Validators.required, Validators.minLength(8)]],
      'profilePhoto': ['', [Validators.required, fileValidator]],
      'email': ['', Validators.compose([Validators.required, Validators.email, emailExtensionValidator(['com', 'org'])])],
      'password': ['', Validators.compose([Validators.required, Validators.minLength(8)])],
      'confirmPassword': ['', Validators.compose([Validators.required, Validators.minLength(8)])]
    }
      , { validator: passwordMatchValidator })

  }

  /** Latest birthdate that still satisfies the minimum-age requirement — caps the date picker itself. */
  get maxDob(): string {
    const d = new Date();
    d.setFullYear(d.getFullYear() - MINIMUM_SIGNUP_AGE);
    return localDateString(d);
  }

  closeDialog() {
    this.dialogRef.close('Dialog closed without adding account')
  }
  validateImage(input: HTMLInputElement) {
    const file = input.files && input.files[0];

    if (file) {
      this.signupForm.get('imageUrl')?.updateValueAndValidity();
    }
  }

  toggleFirstIndex(n: number) {
    if (
      this.signupForm.get('firstname')?.invalid ||
      this.signupForm.get('lastName')?.invalid ||
      this.signupForm.get('phone')?.invalid ||
      this.signupForm.get('dob')?.invalid ||
      this.signupForm.get('gender')?.invalid ||
      this.signupForm.get('country')?.invalid
    ) {
      this.invalidForm = true;
    } else {
      this.formIndex += n;
      this.userService.setSignupFormIndex(this.formIndex);
    }
  }

  toggleSecondIndex(n: number) {
    if (
      this.signupForm.get('state')?.invalid ||
      this.signupForm.get('city')?.invalid ||
      this.signupForm.get('postalCode')?.invalid ||
      this.signupForm.get('address')?.invalid ||
      this.signupForm.get('profilePhoto')?.invalid
    ) {
      this.invalidForm = true
    } else
      this.formIndex += n;
    this.userService.setSignupFormIndex(this.formIndex);
  }

  toggleThirdIndex(n: number) {
    if (
      this.signupForm.get('email')?.invalid ||
      this.signupForm.get('password')?.invalid ||
      this.signupForm.get('confirmPassword')?.invalid
    ) {
      this.invalidForm = true
    } else
      this.formIndex += n;
    this.userService.setSignupFormIndex(this.formIndex);
  }

  toggleIndex(n: number) {
    this.formIndex += n;
    this.userService.setSignupFormIndex(this.formIndex);
  }

  getIndex() {
    const storedIndex = localStorage.getItem("signUpFormIndex");
    const index = storedIndex ? parseInt(storedIndex, 10) : 0;
    return index;
  }

  getCountriesData() {
    // GN-74: this used to call CountryService.getCountriesData(), a direct browser call to
    // restcountries.com -- ClientMetaInterceptor stamps every outgoing request (including
    // third-party ones) with custom headers, which turns that into a cross-origin request
    // restcountries.com's CORS policy doesn't allow, so it silently failed to [] every time.
    // The app's own /apis/getCountries (same one the working signup page's location-form uses)
    // has no such cross-origin exposure.
    this.countryService.getCountries().subscribe((response: any[]) => {
      this.countries = response
        .map((country: any) => ({ name: country.name }))
        .filter((country: { name: string }) => !!country.name)
        .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
    });
  }

  onImgSelected(event: any): void {
    const file = event.target.files?.[0] ?? null;
    this.selectedImage = file;

    // A native <input type="file"> has no writable value accessor Angular can
    // bind to via formControlName, so the control's value must be pushed in
    // manually — previously it never was, which meant the profilePhoto
    // control's `required` validator could never clear no matter what the
    // user selected, permanently blocking this step (and submission).
    const control = this.signupForm.get('profilePhoto')!;
    control.setValue(file);
    control.markAsTouched();
    control.updateValueAndValidity();
  }

  submitForm(): void {
    if (this.submitting) return;

    this.submitError = null;
    this.ngxService.start();
    const requestData = new FormData();
    requestData.append('firstname', this.signupForm.get('firstname')?.value);
    requestData.append('lastname', this.signupForm.get('lastname')?.value);
    requestData.append('phone', this.signupForm.get('phone')?.value);
    requestData.append('postalCode', this.signupForm.get('postalCode')?.value);
    requestData.append('dob', this.signupForm.get('dob')?.value);
    requestData.append('gender', this.signupForm.get('gender')?.value);
    requestData.append('country', this.signupForm.get('country')?.value);
    requestData.append('state', this.signupForm.get('state')?.value);
    requestData.append('city', this.signupForm.get('city')?.value);
    requestData.append('address', this.signupForm.get('address')?.value);
    requestData.append('profilePhoto', this.selectedImage);
    requestData.append('email', this.signupForm.get('email')?.value);
    requestData.append('password', this.signupForm.get('password')?.value);

    if (this.signupForm.invalid) {
      this.invalidForm = true
      this.responseMessage = "Invalid form"
      this.ngxService.stop();
      this.signupForm.markAllAsTouched();
      this.submitError = 'Some sign-up details are missing or invalid. Go back through each step and fix the highlighted fields.';
    } else {
      this.submitting = true;
      // PY-32: best-effort -- a fingerprinting failure (very old browser, non-secure context) must never block signup.
      this.deviceFingerprint.get().then(fingerprint => {
        if (fingerprint) requestData.append('deviceFingerprint', fingerprint);
        this.userService.signup(requestData)
          .subscribe((response: any) => {
            this.submitting = false;
            this.signupForm.reset();
            this.userService.setSignupFormIndex(0);
            this.invalidForm = false;
            this.dialogRef.close('User account added successfully');
            this.responseMessage = response?.message;
            this.snackBarService.openSnackBar(this.responseMessage, "");
            this.ngxService.stop();
            this.onSignupEmit.emit();
          }
            , (error: any) => {
              this.submitting = false;
              this.ngxService.stop();
              console.error("error");
              if (error.error?.message) {
                this.responseMessage = error.error?.message;
              } else {
                this.responseMessage = genericError;
              }
              this.submitError = this.responseMessage;
            });
      });
    }
    this.ngxService.stop();
  }

  clear() {
    this.signupForm.reset();
  }

}



