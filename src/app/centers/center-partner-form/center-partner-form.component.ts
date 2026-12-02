import { Component, OnInit } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Store } from '@ngrx/store';
import { Subject, takeUntil } from 'rxjs';
import { Users } from 'src/app/models/users.interface';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { PartnerFormComponent } from 'src/app/shared/partner-form/partner-form.component';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { AuthRedirectService } from 'src/app/services/auth-redirect.service';
import { AuthService } from 'src/app/services/auth.service';
import { loadUser } from 'src/app/state/user/user.actions';
import { selectUser } from 'src/app/state/user/user.selector';

@Component({
    selector: 'app-center-partner-form',
    templateUrl: './center-partner-form.component.html',
    styleUrls: ['./center-partner-form.component.css'],
    standalone: false
})
export class CenterPartnerFormComponent implements OnInit {

  user!: Users | null;
  destroy$ = new Subject<void>();
  requirements = [
    'A valid business or facility registration certificate (PDF)',
    'An up-to-date resume or business profile (PDF)',
    'A motivation statement between 900 and 1200 characters',
    'A Facebook profile URL',
    'An Instagram profile URL',
    'An optional YouTube profile or channel URL',
    'Accurate business and contact information',
    'Agreement to comply with Berliz center standards and policies'
  ];

  constructor(
    private store: Store,
    private snackBar: SnackBarService,
    private dialog: MatDialog,
    private authRedirect: AuthRedirectService,
    private authService: AuthService,
  ) { }

  ngOnInit(): void {
    this.store.dispatch(loadUser());

    this.store.select(selectUser)
      .pipe(takeUntil(this.destroy$))
      .subscribe(user => {
        this.user = user;
      });
  }

  // ── Modal open / close ────────────────────────────────────────────────────

  openPartnerForm(): void {
    // GN: gating on this.user (populated once the async loadUser() round-trip from ngOnInit
    // settles) raced a signed-in visitor who clicked right after the page loaded -- the store
    // slice was still empty, so they briefly saw the "log in to apply" prompt despite already
    // being logged in. hasSession() is synchronous (reads the token, same convention
    // AuthService documents for every other hard login gate), so it's correct the instant this
    // page is interactive. getCurrentUserEmail() decodes that same token for the email in the
    // same case, rather than waiting on this.user to catch up.
    if (!this.authService.hasSession()) {
      const loginDialogRef = this.dialog.open(PromptModalComponent, {
        width: '400px',
        maxWidth: '95vw',
        data: {
          confirmation: true,
          title: 'Log in to apply as a center',
          message: 'You need to be logged in to apply as a center partner. Log in to continue?',
          confirmText: 'Log in',
          cancelText: 'Cancel',
          icon: 'log-in'
        }
      });

      loginDialogRef.afterClosed().subscribe((result) => {
        if (result) {
          this.authRedirect.goToLogin();
        }
      });
      return;
    }

    const userEmail = this.user?.email ?? this.authService.getCurrentUserEmail() ?? '';

    const dialogRef = this.dialog.open(PartnerFormComponent, {
      width: '496px',
      maxWidth: '95vw',
      disableClose: true,
      data: {
        email: userEmail,
        role: 'center'
      }
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        this.snackBar.openSnackBar(
          'Center application submitted successfully.',
          'success'
        );
      }
    });
  }

}
