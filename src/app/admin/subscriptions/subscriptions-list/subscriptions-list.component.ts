import { DatePipe } from '@angular/common';
import { Component, Input, Output, EventEmitter, OnDestroy } from '@angular/core';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { Subscription } from 'rxjs';
import { Subscriptions } from 'src/app/models/subscriptions.interface';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { genericError } from 'src/validators/form-validators.module';
import { SubscriptionService } from 'src/app/services/subscription.service';
import { Store } from '@ngrx/store';
import { loadSubscriptions } from 'src/app/state/subscription/subscription.actions';
import { selectSubscriptions } from 'src/app/state/subscription/subscription.selectors';
import { UpdateSubscriptionsModalComponent } from '../update-subscriptions-modal/update-subscriptions-modal.component';
import { SubscriptionDetailsModalComponent } from '../subscription-details-modal/subscription-details-modal.component';

@Component({
    selector: 'app-subscriptions-list',
    templateUrl: './subscriptions-list.component.html',
    styleUrls: ['./subscriptions-list.component.css'],
    standalone: false
})
export class SubscriptionsListComponent implements OnDestroy {
  responseMessage: any;
  showFullData: boolean = false;
  @Input() subscriptionsData: Subscriptions[] = [];
  @Input() totalSubscriptions: number = 0;
  /** GN-125: true while the search box has a non-blank query -- changes the empty-state text. */
  @Input() hasActiveQuery = false;
  /** GN-117: fires whenever this component's own edit actions (not the websocket watchers, which
   *  only re-sync the full-list fallback this component already shows while NOT paginated) change
   *  a row, so the parent can re-fetch the current paginated page when in paged (non-search) mode. */
  @Output() dataChanged = new EventEmitter<void>();

  private subscriptions: Subscription[] = [];

  constructor(private datePipe: DatePipe,
    private subscriptionService: SubscriptionService,
    private ngxService: NgxUiLoaderService,
    private snackbarService: SnackBarService,
    private dialog: MatDialog,
    private rxStompService: RxStompService,
    private store: Store,
    private router: Router) {
  }

  ngOnInit() {
    this.watchGetSubscriptionFromMap()
    this.watchUpdateSubscription()
    this.watchUpdateStatus()
    this.watchDeleteSubscription()
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(s => s.unsubscribe());
  }

  handleEmitEvent() {
    this.store.dispatch(loadSubscriptions());
    this.store.select(selectSubscriptions).subscribe((allSubscriptions) => {
      this.subscriptionsData = allSubscriptions;
      this.totalSubscriptions = this.subscriptionsData.length
    });
  }


  /** Stripe-billed or comped subscriptions can be nudged; App Store / Google Play ones are the store's to bill. */
  canRemind(subscription: Subscriptions): boolean {
    return !subscription?.store;
  }

  remind(subscription: Subscriptions) {
    if (!this.canRemind(subscription)) return;
    this.ngxService.start();
    this.subscriptionService.remind(subscription.id).subscribe({
      next: (body: string) => {
        this.ngxService.stop();
        let message = 'Reminder sent';
        try { message = JSON.parse(body)?.message || message; } catch { if (body) message = body; }
        this.snackbarService.openSnackBar(message, '');
      },
      error: (error: any) => {
        this.ngxService.stop();
        let message = genericError;
        const e = error?.error;
        try { message = (typeof e === 'string' ? JSON.parse(e)?.message : e?.message) || message; } catch { if (typeof e === 'string' && e) message = e; }
        this.snackbarService.openSnackBar(message, 'error');
      },
    });
  }

  openUpdateSubscription(id: number) {
    try {
      const subscription = this.subscriptionsData.find(subscription => subscription.id === id);
      if (subscription) {
        const dialogRef = this.dialog.open(UpdateSubscriptionsModalComponent, {
          width: '560px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          disableClose: true,
          data: {
            subscriptionData: subscription,
          }
        });
        const childComponentInstance = dialogRef.componentInstance as UpdateSubscriptionsModalComponent;
        childComponentInstance.onUpdateSubscriptionEmit.subscribe(() => {
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.afterClosed().subscribe(result => {
            if (result) {
            } else {
            }
          });
        });
      } else {
        this.snackbarService.openSnackBar('subscription not found for id: ' + id, 'error');
      }
    } catch (error) {
      this.snackbarService.openSnackBar("An error occurred. Check subscription status", 'error');
    }
  }

  openSubscriptionDetails(id: number) {
    this.router.navigate(['/dashboard/subscriptions', id]);
  }

  updateSubscriptionStatus(id: number) {
    const dialogConfig = new MatDialogConfig();
    const subscription = this.subscriptionsData.find(subscription => subscription.id === id);
    const message = subscription?.status === 'false'
      ? 'activate this subscription?'
      : 'deactivate this subscription?';

    dialogConfig.data = {
      message: message,
      confirmation: true,
      disableClose: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.subscriptionService.updateStatus(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.close('subscription status updated successfully')
          dialogRef.afterClosed().subscribe(result => {
            if (result) {
            } else {
            }
          })
        })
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
  }

  deleteSubscription(id: number) {
    const dialogConfig = new MatDialogConfig();
    const message = "delete this subscription? This is irreversible.";

    dialogConfig.data = {
      message: message,
      confirmation: true,
      disableClose: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.subscriptionService.deleteSubscription(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.close('subscription deleted successfully')
          dialogRef.afterClosed().subscribe(result => {
            if (result) {
            } else {
            }
          })
        })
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
  }

  formatDate(dateString: any): any {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    return this.datePipe.transform(date, 'dd/MM/yyyy');
  }

  watchUpdateSubscription() {
    this.subscriptions.push(
      this.rxStompService.watch('/topic/updateSubscription').subscribe(() => {
        this.handleEmitEvent();
      })
    );
  }

  watchGetSubscriptionFromMap() {
    this.subscriptions.push(
      this.rxStompService.watch('/topic/getSubscriptionFromMap').subscribe(() => {
        this.handleEmitEvent();
      })
    );
  }

  watchUpdateStatus() {
    this.subscriptions.push(
      this.rxStompService.watch('/topic/updateSubscriptionStatus').subscribe(() => {
        this.handleEmitEvent();
      })
    );
  }

  watchDeleteSubscription() {
    this.subscriptions.push(
      this.rxStompService.watch('/topic/deleteSubscription').subscribe(() => {
        this.handleEmitEvent();
      })
    );
  }

}

