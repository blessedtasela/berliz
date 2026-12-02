import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { Users } from 'src/app/models/users.interface';
import { PartnerService } from 'src/app/services/partner.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { AuthRedirectService } from 'src/app/services/auth-redirect.service';
import { AuthService } from 'src/app/services/auth.service';
import { PartnerFormComponent } from 'src/app/shared/partner-form/partner-form.component';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { fileValidator, genericError } from 'src/validators/form-validators.module';
import { Store } from '@ngrx/store';
import { Subject, takeUntil } from 'rxjs';
import { loadUser } from 'src/app/state/user/user.actions';
import { selectUser } from 'src/app/state/user/user.selector';

@Component({
    selector: 'app-trainer-partner-form',
    templateUrl: './trainer-partner-form.component.html',
    styleUrls: ['./trainer-partner-form.component.css'],
    standalone: false
})
export class TrainerPartnerFormComponent implements OnInit {

  addPartnerForm!: FormGroup;
  invalidForm = false;
  modalOpen = false;
  user!: Users | null;
  destroy$ = new Subject<void>();
  requirements = [
    'A valid fitness or coaching certification (PDF)',
    'An up-to-date resume or CV (PDF)',
    'A motivation statement between 900 and 1200 characters',
    'A Facebook profile URL',
    'An Instagram profile URL',
    'An optional YouTube profile or channel URL',
    'At least 2 feature videos showcasing your expertise',
    'Accurate personal and professional information',
    'Agreement to comply with Berliz trainer standards and policies'
  ];

  constructor(
    private fb: FormBuilder,
    private store: Store,
    private ngxService: NgxUiLoaderService,
    private snackBar: SnackBarService,
    private partnerService: PartnerService,
    private dialog: MatDialog,
    private authRedirect: AuthRedirectService,
    private authService: AuthService,
  ) { }

  ngOnInit(): void {
   // Load user from store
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
          title: 'Log in to apply as a trainer',
          message: 'You need to be logged in to apply as a trainer. Log in to continue?',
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
        role: 'trainer'
      }
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result) {
        // optional: refresh list / show success / reload data
        this.snackBar.openSnackBar(
          'Trainer application submitted successfully.',
          'success'
        );
      }
    });
  }


}