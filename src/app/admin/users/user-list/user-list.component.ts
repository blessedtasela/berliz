import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, Input, Output, EventEmitter, OnChanges, DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { dataURItoBlob, genericError } from 'src/validators/form-validators.module';
import { AdminUpdateUserModalComponent } from '../admin-update-user-modal/admin-update-user-modal.component';
import { Users } from 'src/app/models/users.interface';
import { DatePipe } from '@angular/common';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { AdminUpdateUserRoleModalComponent } from '../admin-update-user-role-modal/admin-update-user-role-modal.component';
import { UserDetailsModalComponent } from '../user-details-modal/user-details-modal.component';
import { ImageCroppedEvent } from 'ngx-image-cropper';
import { UpdateEmailModalComponent } from 'src/app/shared/update-email-modal/update-email-modal.component';
import { Store } from '@ngrx/store';
import { selectUsers } from 'src/app/state/user/user.selector';
import { memoizePhotoUriByKey, photoDataUri } from 'src/app/shared/photo-lightbox/photo-data-uri';

@Component({
    selector: 'app-user-list',
    templateUrl: './user-list.component.html',
    styleUrls: ['./user-list.component.css'],
    standalone: false
})
export class UserListComponent implements OnChanges {
  private destroyRef = inject(DestroyRef);
  @Input() usersData: Users[] = [];
  @Input() deepLinkUserId: number | null = null;
  /** GN-125: true while the search box has a non-blank query -- changes the empty-state text. */
  @Input() hasActiveQuery = false;
  /** GN-117: fires whenever this component's own edit actions change a row, so the
   *  parent can re-fetch the current paginated page when in paged (non-search) mode --
   *  `handleEmitEvent()` below only re-syncs this component's OWN local copy from the
   *  full store, which doesn't help the parent's separately-fetched `pagedUsers` page. */
  @Output() dataChanged = new EventEmitter<void>();
  private deepLinkHandled = false;
  responseMessage: any;
  showFullData: boolean = false;
  imageChangedEvent: any = '';
  croppedImage: any = '';
  showCropper: boolean = false;
  updatePhotoId: number = 0;

  /** Which row's photo preview is showing, positioned next to its thumbnail
   *  rather than screen-center so the mouse can actually reach it. */
  hoveredPhotoUserId: number | null = null;
  photoPreviewTop = 0;
  photoPreviewLeft = 0;
  private photoPreviewCloseTimer: ReturnType<typeof setTimeout> | undefined;

  private _photoUri = memoizePhotoUriByKey();

  /** Stable data-URI for a user's base64 profile photo. */
  photoSrc(user: Users): string | null {
    return this._photoUri(user.id, user.profilePhoto);
  }

  constructor(private store: Store,
    private userService: UserService,
    private ngxService: NgxUiLoaderService,
    private snackbarService: SnackBarService,
    private dialog: MatDialog,
    private datePipe: DatePipe,
    private router: Router,
    private rxStompService: RxStompService) {
  }

  ngOnInit(): void {
  }

  ngOnChanges(): void {
    if (!this.deepLinkUserId || this.deepLinkHandled) return;
    if (!this.usersData.some(u => u.id === this.deepLinkUserId)) return;
    this.deepLinkHandled = true;
    this.openUserDetails(this.deepLinkUserId);
  }

  goToProfile(id: number): void {
    this.router.navigate(['/user', id]);
  }

  /** Opens next to the hovered thumbnail; onLeave below gives a grace period
   *  so moving the mouse from the thumbnail up into the preview (they don't
   *  touch) doesn't close it mid-transit. */
  onPhotoEnter(event: MouseEvent, userId: number): void {
    clearTimeout(this.photoPreviewCloseTimer);
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const previewSize = 224; // w-56
    this.photoPreviewTop = Math.max(8, rect.top - previewSize - 8);
    this.photoPreviewLeft = Math.max(8, Math.min(rect.left, window.innerWidth - previewSize - 8));
    this.hoveredPhotoUserId = userId;
  }

  onPhotoLeave(): void {
    clearTimeout(this.photoPreviewCloseTimer);
    this.photoPreviewCloseTimer = setTimeout(() => { this.hoveredPhotoUserId = null; }, 200);
  }

  handleEmitEvent() {
    this.store.select(selectUsers).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((users) => {
      this.usersData = users;
    });
  }

  toggleData() {
    this.showFullData = !this.showFullData;
  }

  openUpdateUser(id: number) {
    try {
      const user = this.usersData.find(user => user.id === id);
      if (user) {
        const dialogRef = this.dialog.open(AdminUpdateUserModalComponent, {
          width: '720px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          disableClose: true,
          data: {
            userData: user,
          }
        });
        const childComponentInstance = dialogRef.componentInstance as AdminUpdateUserModalComponent;
        childComponentInstance.onUpdateUserEmit.subscribe(() => {
          this.handleEmitEvent();
          this.dataChanged.emit();
        });
        dialogRef.afterClosed().subscribe(result => {
          if (result) {
          } else {
          }
        });
      } else {
        this.snackbarService.openSnackBar('User not found for id: ' + id, 'error');
      }
    } catch (error) {
      this.snackbarService.openSnackBar("An error occurred. Check user status", 'error');
    }
  }

  openUpdateUserRole(id: number) {
    try {
      const user = this.usersData.find(user => user.id === id);
      if (user) {
        const dialogRef = this.dialog.open(AdminUpdateUserRoleModalComponent, {
          width: '500px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          data: {
            userData: user,
          }
        });
        const childComponentInstance = dialogRef.componentInstance as AdminUpdateUserRoleModalComponent;
        childComponentInstance.onUpdateUserRole.subscribe(() => {
          this.handleEmitEvent();
          this.dataChanged.emit();
        });
        dialogRef.afterClosed().subscribe(result => {
          if (result) {
          } else {
          }
        });
      } else {
        this.snackbarService.openSnackBar('User not found for id: ' + id, 'error');
      }
    } catch (error) {
      this.snackbarService.openSnackBar("An error occurred. Check user status", 'error');
    }
  }

  onImgSelected(event: any, id: number): void {
    const selectedImage = event.target.files[0];
    if (selectedImage) {
      this.imageChangedEvent = event;
      this.showCropper = true;
      this.updatePhotoId = id;
    }
  }

  imageCropped(event: ImageCroppedEvent) {
    this.croppedImage = event.blob;
  }

  imageLoaded() {
    // This method is called when the image is loaded in the cropper
    // You can perform any actions you need when the image is loaded, such as displaying the cropper
  }

  cropperReady() {
    // This method is called when the cropper is ready
    // You can perform any actions you need when the cropper is ready
  }

  loadImageFailed() {
    // This method is called if there is an error loading the image in the cropper
    // You can handle the error and display a message to the user
  }

  cancelUpload() {
    this.showCropper = false;
    this.updatePhotoId = 0;
  }

  updatePhoto(): void {
    this.ngxService.start();
    const id = this.updatePhotoId;
    const photo = this.croppedImage;
    const requestData = new FormData();
    requestData.append('profilePhoto', photo);
    requestData.append('id', id.toString());
    this.userService.updateProfilePhoto(requestData)
      .subscribe(
        (response: any) => {
          this.ngxService.stop();
          this.responseMessage = response?.message;
          this.snackbarService.openSnackBar(this.responseMessage, "");
          this.showCropper = false;
          this.handleEmitEvent()
          this.dataChanged.emit();
        }, (error: any) => {
          this.ngxService.stop();
          console.error("error");
          if (error.error?.message) {
            this.responseMessage = error.error?.message;
          } else {
            this.responseMessage = genericError;
          }
          this.snackbarService.openSnackBar(this.responseMessage, 'error');
        });
    this.snackbarService.openSnackBar(this.responseMessage, "error");
  }

  removePhoto(id: number): void {
    const user = this.usersData.find(user => user.id === id);
    const dialogConfig = new MatDialogConfig();
    const message = "remove profile photo for this user? - " + user?.email;
    dialogConfig.data = {
      message: message,
      confirmation: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.userService.removePhoto(id)
        .subscribe(
          (response: any) => {
            this.ngxService.stop();
            this.responseMessage = response?.message;
            this.snackbarService.openSnackBar(this.responseMessage, "");
            dialogRef.close('Profile photo removed succesfully')
            this.handleEmitEvent()
            this.dataChanged.emit();
          }, (error: any) => {
            this.ngxService.stop();
            console.error("error");
            if (error.error?.message) {
              this.responseMessage = error.error?.message;
            } else {
              this.responseMessage = genericError;
            }
            this.snackbarService.openSnackBar(this.responseMessage, 'error');
          });
    });
  }

  updateUserStatus(id: number) {
    const dialogConfig = new MatDialogConfig();
    const user = this.usersData.find(user => user.id === id);
    const message = user?.status === 'false'
      ? 'activate this user\'s account?'
      : 'deactivate this user\'s account?';

    dialogConfig.data = {
      message: message,
      confirmation: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.userService.updateStatus(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          dialogRef.close('User status updated succesfully')
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent();
          this.dataChanged.emit();
        }, (error) => {
          this.ngxService.stop();
          this.snackbarService.openSnackBar(error, 'error');
          if (error.error?.message) {
            this.responseMessage = error.error?.message;
          } else {
            this.responseMessage = genericError;
          }
          this.snackbarService.openSnackBar(this.responseMessage, 'error');
        });
    });
  }

  /** SG-11: lets an admin resend the activation code directly, instead of the user being stuck
   *  with no way to get a new one if their own "resend" attempt or the original email failed. */
  resendActivation(id: number) {
    const user = this.usersData.find(user => user.id === id);
    if (!user?.email) return;

    this.ngxService.start();
    this.userService.sendActivationToken(user.email)
      .subscribe({
        next: (response: any) => {
          this.ngxService.stop();
          this.snackbarService.openSnackBar(response?.message || 'Activation email sent.', '');
        },
        error: (error: any) => {
          this.ngxService.stop();
          const message = error.error?.message || genericError;
          this.snackbarService.openSnackBar(message, 'error');
        },
      });
  }

  openUserDetails(id: number) {
    const user = this.usersData.find(user => user.id === id);
    const dialogRef = this.dialog.open(UserDetailsModalComponent, {
      width: '800px',
      maxWidth: '95vw',
      data: {
        userData: user,
        photo: photoDataUri(user?.profilePhoto?.photo)
      },
      panelClass: 'mat-dialog-height',
    });
    const childComponentInstance = dialogRef.componentInstance as UserDetailsModalComponent;
    dialogRef.afterClosed().subscribe(result => {
      if (result) {
      } else {
      }
    });
  }

  deleteUser(id: number) {
    const user = this.usersData.find(user => user.id === id);
    const dialogConfig = new MatDialogConfig();
    const message = "delete this user. This is irreversible.";

    dialogConfig.data = {
      message: message,
      confirmation: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.userService.deleteUser(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent();
          this.dataChanged.emit();
        }, (error) => {
          this.ngxService.stop();
          this.snackbarService.openSnackBar(error, 'error');
          if (error.error?.message) {
            this.responseMessage = error.error?.message;
          } else {
            this.responseMessage = genericError;
          }
          this.snackbarService.openSnackBar(this.responseMessage, 'error');
        });
    });
  }

  openUpdateEmail(id: number) {
    const user = this.usersData.find(user => user.id === id);
    const dialogRef = this.dialog.open(UpdateEmailModalComponent, {
      width: '432px',
      maxWidth: '95vw',
      maxHeight: '90vh',
      disableClose: true,
      data: {
        userData: user,
      }
    });
    const childComponentInstance = dialogRef.componentInstance as UpdateEmailModalComponent;
    childComponentInstance.onUpdateEMail.subscribe(() => {
      this.handleEmitEvent();
      this.dataChanged.emit();
    });
    dialogRef.afterClosed().subscribe(result => {
      if (result) {
      } else {
      }
    });
  }

  formatDate(dateString: any): any {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    return this.datePipe.transform(date, 'dd/MM/yyyy');
  }

}