import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { of } from 'rxjs';
import { provideMockStore } from '@ngrx/store/testing';

import { CenterPartnerFormComponent } from './center-partner-form.component';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { AuthService } from 'src/app/services/auth.service';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { PartnerFormComponent } from 'src/app/shared/partner-form/partner-form.component';

describe('CenterPartnerFormComponent', () => {
  let component: CenterPartnerFormComponent;
  let fixture: ComponentFixture<CenterPartnerFormComponent>;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let authServiceSpy: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    const snackbarSpy = jasmine.createSpyObj('SnackBarService', ['openSnackBar']);
    dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);
    const routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    authServiceSpy = jasmine.createSpyObj('AuthService', ['hasSession', 'getCurrentUserEmail']);

    TestBed.configureTestingModule({
      declarations: [CenterPartnerFormComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideMockStore(),
        { provide: SnackBarService, useValue: snackbarSpy },
        { provide: MatDialog, useValue: dialogSpy },
        { provide: Router, useValue: routerSpy },
        { provide: AuthService, useValue: authServiceSpy }
      ]
    });
    fixture = TestBed.createComponent(CenterPartnerFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /** GN: this.user only arrives once the async loadUser() dispatched in ngOnInit settles -- a
   *  signed-in visitor clicking right after the page loads used to hit the "log in" prompt
   *  regardless, since the store slice was still empty. hasSession() is synchronous. */
  it('opens the partner form immediately for a signed-in session, even before the user object has loaded', () => {
    authServiceSpy.hasSession.and.returnValue(true);
    authServiceSpy.getCurrentUserEmail.and.returnValue('still-loading@example.com');
    dialogSpy.open.and.returnValue({ afterClosed: () => of(null) } as any);
    component.user = null; // the store slice hasn't resolved yet

    component.openPartnerForm();

    expect(dialogSpy.open).toHaveBeenCalledWith(PartnerFormComponent, jasmine.objectContaining({
      data: { email: 'still-loading@example.com', role: 'center' }
    }));
  });

  it('prefers the loaded user object\'s email once it has arrived', () => {
    authServiceSpy.hasSession.and.returnValue(true);
    authServiceSpy.getCurrentUserEmail.and.returnValue('from-token@example.com');
    dialogSpy.open.and.returnValue({ afterClosed: () => of(null) } as any);
    component.user = { email: 'from-store@example.com' } as any;

    component.openPartnerForm();

    expect(dialogSpy.open).toHaveBeenCalledWith(PartnerFormComponent, jasmine.objectContaining({
      data: { email: 'from-store@example.com', role: 'center' }
    }));
  });

  it('shows the login prompt instead when there is no session at all', () => {
    authServiceSpy.hasSession.and.returnValue(false);
    dialogSpy.open.and.returnValue({ afterClosed: () => of(null) } as any);

    component.openPartnerForm();

    expect(dialogSpy.open).toHaveBeenCalledWith(PromptModalComponent, jasmine.any(Object));
  });
});
