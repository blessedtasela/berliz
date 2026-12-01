import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ImpersonationBannerComponent } from './impersonation-banner.component';
import { AuthService } from 'src/app/services/auth.service';
import { UserService } from 'src/app/services/user.service';

describe('ImpersonationBannerComponent', () => {
  let component: ImpersonationBannerComponent;
  let fixture: ComponentFixture<ImpersonationBannerComponent>;
  let authService: jasmine.SpyObj<AuthService>;
  let userService: jasmine.SpyObj<UserService>;

  function setup() {
    authService = jasmine.createSpyObj('AuthService', ['isImpersonating', 'getCurrentUserEmail', 'getCurrentUserRole', 'cacheSession', 'endImpersonation']);
    userService = jasmine.createSpyObj('UserService', ['stopImpersonation', 'getUser']);

    TestBed.configureTestingModule({
      imports: [ImpersonationBannerComponent],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: UserService, useValue: userService },
      ],
    });

    fixture = TestBed.createComponent(ImpersonationBannerComponent);
    component = fixture.componentInstance;
  }

  it('stays hidden with no impersonation active, without reading email/role', () => {
    setup();
    authService.isImpersonating.and.returnValue(false);

    fixture.detectChanges();

    expect(component.impersonating).toBeFalse();
    expect(authService.getCurrentUserEmail).not.toHaveBeenCalled();
  });

  it('shows the impersonated identity while active', () => {
    setup();
    authService.isImpersonating.and.returnValue(true);
    authService.getCurrentUserEmail.and.returnValue('trainer@example.com');
    authService.getCurrentUserRole.and.returnValue('trainer');

    fixture.detectChanges();

    expect(component.impersonating).toBeTrue();
    expect(component.email).toBe('trainer@example.com');
    expect(component.role).toBe('trainer');
    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('trainer@example.com');
  });

  /**
   * Security hardening (Dec 2026): the token swap back to the admin's own session is a real
   * server round trip now (HttpOnly cookies), not a pure client-side swap -- returnToAdmin()
   * must wait for it before navigating, or the reload would still run as the impersonated user.
   */
  it('returnToAdmin() restores the admin session server-side, refreshes the cached profile, then navigates', () => {
    setup();
    authService.isImpersonating.and.returnValue(true);
    fixture.detectChanges();
    spyOn<any>(component, 'hardNavigateTo');
    userService.stopImpersonation.and.returnValue(of({ data: 'true', message: '', success: true, statusCode: 200 } as any));
    userService.getUser.and.returnValue(of({ data: { id: 1, email: 'admin@example.com', role: 'admin' }, message: '', success: true, statusCode: 200 } as any));

    component.returnToAdmin();

    expect(userService.stopImpersonation).toHaveBeenCalled();
    expect(authService.cacheSession).toHaveBeenCalledWith(jasmine.objectContaining({ email: 'admin@example.com' }));
    expect(authService.endImpersonation).toHaveBeenCalled();
    expect((component as any).hardNavigateTo).toHaveBeenCalledWith('/dashboard/users');
  });

  it('still navigates back even if refreshing the profile after the restore fails', () => {
    setup();
    authService.isImpersonating.and.returnValue(true);
    fixture.detectChanges();
    spyOn<any>(component, 'hardNavigateTo');
    userService.stopImpersonation.and.returnValue(of({ data: 'true', message: '', success: true, statusCode: 200 } as any));
    userService.getUser.and.returnValue(throwError(() => new Error('down')));

    component.returnToAdmin();

    expect(authService.endImpersonation).toHaveBeenCalled();
    expect((component as any).hardNavigateTo).toHaveBeenCalledWith('/dashboard/users');
  });

  it('still navigates back even if the server-side restore itself fails -- never trap the admin here', () => {
    setup();
    authService.isImpersonating.and.returnValue(true);
    fixture.detectChanges();
    spyOn<any>(component, 'hardNavigateTo');
    userService.stopImpersonation.and.returnValue(throwError(() => new Error('down')));

    component.returnToAdmin();

    expect((component as any).hardNavigateTo).toHaveBeenCalledWith('/dashboard/users');
  });
});
