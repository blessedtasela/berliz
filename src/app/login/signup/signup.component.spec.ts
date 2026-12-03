import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { SignupComponent } from './signup.component';
import { ReactiveFormsModule, FormBuilder } from '@angular/forms';
import { MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { CountryService } from 'src/app/services/country.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { DeviceFingerprintService } from 'src/app/services/device-fingerprint.service';

describe('SignupComponent', () => {
  let component: SignupComponent;
  let fixture: ComponentFixture<SignupComponent>;
  let userServiceMock: jasmine.SpyObj<UserService>;
  let countryServiceMock: jasmine.SpyObj<CountryService>;
  let snackBarServiceMock: jasmine.SpyObj<SnackBarService>;
  let ngxUiLoaderServiceMock: jasmine.SpyObj<NgxUiLoaderService>;
  let routerMock: jasmine.SpyObj<Router>;

  beforeEach(() => {
    userServiceMock = jasmine.createSpyObj('UserService', ['signup', 'setLoginFormIndex', 'setSignupFormIndex']);
    countryServiceMock = jasmine.createSpyObj('CountryService', ['getCountriesData']);
    snackBarServiceMock = jasmine.createSpyObj('SnackBarService', ['openSnackBar']);
    ngxUiLoaderServiceMock = jasmine.createSpyObj('NgxUiLoaderService', ['start', 'stop']);
    routerMock = jasmine.createSpyObj('Router', ['navigate']);

    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule],
      declarations: [SignupComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        FormBuilder,
        { provide: UserService, useValue: userServiceMock },
        { provide: CountryService, useValue: countryServiceMock },
        { provide: SnackBarService, useValue: snackBarServiceMock },
        { provide: NgxUiLoaderService, useValue: ngxUiLoaderServiceMock },
        { provide: Router, useValue: routerMock },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
        // PY-32: submitForm() now awaits the device fingerprint before calling signup() -- a
        // resolved value keeps these tests deterministic and fast instead of hitting real Web Crypto.
        { provide: DeviceFingerprintService, useValue: { get: () => Promise.resolve('fp-test') } }
      ]
    });

    fixture = TestBed.createComponent(SignupComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create the SignupComponent', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize the form with required fields', () => {
    expect(component.signupForm).toBeDefined();
    expect(component.signupForm.controls['firstname']).toBeDefined();
    expect(component.signupForm.controls['email']).toBeDefined();
    expect(component.signupForm.controls['password']).toBeDefined();
  });

  it('should validate form inputs', () => {
    component.signupForm.controls['firstname'].setValue('');
    component.signupForm.controls['email'].setValue('invalidemail');
    component.signupForm.controls['password'].setValue('123');
    component.signupForm.controls['confirmPassword'].setValue('123');

    expect(component.signupForm.invalid).toBeTrue();
  });

  // Full, currently-valid payload for signupForm — it groups location fields
  // (country/state/city/countryCode/postalCode/address/phone) under a nested
  // 'location' FormGroup rather than at the top level.
  const validSignupFormValue = {
    firstname: 'John',
    lastname: 'Doe',
    gender: 'Male',
    dob: '1990-01-01',
    // imageValidator() checks the File's MIME type, so it needs an explicit
    // image type — a bare `new File([], 'photo.jpg')` has type '' and fails.
    profilePhoto: new File([], 'photo.jpg', { type: 'image/jpeg' }),
    location: {
      country: 'USA',
      state: 'CA',
      city: 'Los Angeles',
      countryCode: 'US',
      postalCode: '12345',
      address: '123 Main St',
      phone: '123456789'
    },
    email: 'john.doe@example.com',
    password: 'password123',
    confirmPassword: 'password123',
    agreeToTerms: true
  };

  it('should submit form successfully when valid', async () => {
    userServiceMock.signup.and.returnValue(of({
      message: 'Signup successful',
      data: '',
      success: true,
      statusCode: 200
    }));
    component.signupForm.setValue(validSignupFormValue);

    component.submitForm();
    await fixture.whenStable();
    expect(ngxUiLoaderServiceMock.start).toHaveBeenCalled();
    expect(userServiceMock.signup).toHaveBeenCalled();
    // The account isn't active until the emailed code is entered, so this
    // goes straight to activation (with the email pre-filled) instead of a
    // bare /login the user has no way to act on yet.
    expect(routerMock.navigate).toHaveBeenCalledWith(
      ['/login/activate-account'],
      { queryParams: { email: 'john.doe@example.com' } }
    );
    expect(snackBarServiceMock.openSnackBar).toHaveBeenCalledWith('Signup successful', '');
  });

  it('should handle signup error', async () => {
    userServiceMock.signup.and.returnValue(throwError({ error: { message: 'Signup failed' } }));
    component.signupForm.setValue(validSignupFormValue);

    component.submitForm();
    await fixture.whenStable();
    expect(component.submitError).toBe('Signup failed');
    // GN-55: submitting must reset on failure too, or a real retry after a fixed error would be
    // silently ignored forever.
    expect(component.submitting).toBeFalse();
  });

  // GN-55: submitForm() had no in-flight guard of its own -- it relied entirely on the
  // ngx-ui-loader overlay, which doesn't cover a second Enter-key press before the overlay paints.
  it('ignores a second submit while the first request is still in flight', () => {
    component.signupForm.setValue(validSignupFormValue);
    component.submitting = true;

    component.submitForm();

    expect(userServiceMock.signup).not.toHaveBeenCalled();
  });

  // Cutting the 13-required-field flow down to the essentials: a profile
  // photo and full location (country/state/city/postal/address/phone) are
  // no longer required to create an account -- they're deferred to the
  // onboarding checklist's "complete your profile" step instead.
  describe('optional fields (reduced-friction signup)', () => {
    it('step 1 is valid with no profile photo', () => {
      component.signupForm.patchValue({
        firstname: 'John',
        lastname: 'Doe',
        gender: 'Male',
        dob: '1990-01-01',
        profilePhoto: '',
      });

      expect(component.isStepValid(0)).toBeTrue();
    });

    it('step 2 (location) is valid with every field left blank', () => {
      expect(component.isStepValid(1)).toBeTrue();
    });

    it('still submits successfully with an empty photo and location', async () => {
      userServiceMock.signup.and.returnValue(of({
        message: 'Signup successful', data: '', success: true, statusCode: 200
      }));

      component.signupForm.setValue({
        ...validSignupFormValue,
        profilePhoto: '',
        location: { country: null, state: null, city: null, countryCode: null, postalCode: '', address: '', phone: '' },
      });

      component.submitForm();
      await fixture.whenStable();
      expect(userServiceMock.signup).toHaveBeenCalled();
      expect(snackBarServiceMock.openSnackBar).toHaveBeenCalledWith('Signup successful', '');
    });

    /**
     * SG-09: the test above only checked that signup() was called, not what was actually sent --
     * `data.append('profilePhoto', this.selectedImage!)` with no photo picked appended the
     * stringified `null`, which Spring's multipart binder can't convert to a MultipartFile (only a
     * genuinely empty value is treated as "no file"), and every such sign-up failed with a raw
     * 500. The field must be omitted entirely, not sent as a string placeholder.
     */
    it('omits profilePhoto from the request entirely when none was picked', async () => {
      userServiceMock.signup.and.returnValue(of({ message: 'Signup successful', data: '', success: true, statusCode: 200 }));
      component.selectedImage = null;
      component.signupForm.setValue({
        ...validSignupFormValue,
        profilePhoto: '',
        location: { country: null, state: null, city: null, countryCode: null, postalCode: '', address: '', phone: '' },
      });

      component.submitForm();
      await fixture.whenStable();

      const sentFormData = userServiceMock.signup.calls.mostRecent().args[0] as FormData;
      expect(sentFormData.has('profilePhoto')).toBeFalse();
    });

    it('sends profilePhoto as the real File when one was picked', async () => {
      userServiceMock.signup.and.returnValue(of({ message: 'Signup successful', data: '', success: true, statusCode: 200 }));
      const photo = new File([], 'photo.jpg', { type: 'image/jpeg' });
      component.selectedImage = photo;
      component.signupForm.setValue(validSignupFormValue);

      component.submitForm();
      await fixture.whenStable();

      const sentFormData = userServiceMock.signup.calls.mostRecent().args[0] as FormData;
      expect(sentFormData.get('profilePhoto')).toBe(photo);
    });
  });

  // GN-99: the Next button used to be [disabled] on step validity, which meant a visitor who
  // hadn't touched the invalid field yet could never click it at all -- no banner, no per-field
  // error, nothing. The button now stays clickable and handleNextOrSubmit() itself is what
  // surfaces the existing error UI.
  describe('surfacing errors on an incomplete step (GN-99)', () => {
    it('does not advance and marks every step-0 field touched+dirty when step 0 is incomplete', () => {
      expect(component.formIndex).toBe(0);

      component.handleNextOrSubmit();

      expect(component.formIndex).toBe(0);
      expect(component.invalidForm).toBeTrue();
      expect(component.f('dob').dirty).toBeTrue();
      expect(component.f('dob').touched).toBeTrue();
      expect(component.f('firstname').dirty).toBeTrue();
      expect(component.f('gender').dirty).toBeTrue();
    });

    it('advances to step 1 once step 0 is actually complete', () => {
      component.signupForm.patchValue({
        firstname: 'John', lastname: 'Doe', gender: 'Male', dob: '1990-01-01', profilePhoto: '',
      });

      component.handleNextOrSubmit();

      expect(component.formIndex).toBe(1);
      expect(component.invalidForm).toBeFalse();
    });
  });

  describe('Terms and Privacy agreement (SG-06)', () => {
    it('step 3 is invalid until the agreement checkbox is checked', () => {
      component.signupForm.setValue({ ...validSignupFormValue, agreeToTerms: false });
      expect(component.isStepValid(2)).toBeFalse();

      component.signupForm.patchValue({ agreeToTerms: true });
      expect(component.isStepValid(2)).toBeTrue();
    });

    it('never sends agreeToTerms to the backend -- it is a client-only gate', async () => {
      userServiceMock.signup.and.returnValue(of({ message: 'Signup successful', data: '', success: true, statusCode: 200 }));
      component.signupForm.setValue(validSignupFormValue);

      component.submitForm();
      await fixture.whenStable();

      const sentFormData = userServiceMock.signup.calls.mostRecent().args[0] as FormData;
      expect(sentFormData.has('agreeToTerms')).toBeFalse();
    });
  });

  describe('PY-32: device fingerprint', () => {
    it('appends the device fingerprint to the request', async () => {
      userServiceMock.signup.and.returnValue(of({ message: 'Signup successful', data: '', success: true, statusCode: 200 }));
      component.signupForm.setValue(validSignupFormValue);

      component.submitForm();
      await fixture.whenStable();

      const sentFormData = userServiceMock.signup.calls.mostRecent().args[0] as FormData;
      expect(sentFormData.get('deviceFingerprint')).toBe('fp-test');
    });

    it('still submits without one when fingerprinting fails', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [ReactiveFormsModule],
        declarations: [SignupComponent],
        schemas: [NO_ERRORS_SCHEMA],
        providers: [
          FormBuilder,
          { provide: UserService, useValue: userServiceMock },
          { provide: CountryService, useValue: countryServiceMock },
          { provide: SnackBarService, useValue: snackBarServiceMock },
          { provide: NgxUiLoaderService, useValue: ngxUiLoaderServiceMock },
          { provide: Router, useValue: routerMock },
          { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
          { provide: DeviceFingerprintService, useValue: { get: () => Promise.resolve(null) } }
        ]
      });
      fixture = TestBed.createComponent(SignupComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      userServiceMock.signup.and.returnValue(of({ message: 'Signup successful', data: '', success: true, statusCode: 200 }));
      component.signupForm.setValue(validSignupFormValue);

      component.submitForm();
      await fixture.whenStable();

      expect(userServiceMock.signup).toHaveBeenCalled();
      const sentFormData = userServiceMock.signup.calls.mostRecent().args[0] as FormData;
      expect(sentFormData.has('deviceFingerprint')).toBeFalse();
    });
  });
});
