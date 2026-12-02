import { DatePipe } from '@angular/common';
import { Component, Input, Output, EventEmitter } from '@angular/core';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { Subscription } from 'rxjs';
import { Payments } from 'src/app/models/payment.interface';
import { selectPayments } from 'src/app/state/payment/payment.selectors';
import { PaymentService } from 'src/app/services/payment.service';
import { StripeService } from 'src/app/services/stripe.service';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { genericError } from 'src/validators/form-validators.module';
import { UpdatePaymentsModalComponent } from '../update-payments-modal/update-payments-modal.component';
import { RefundDialogComponent, RefundDialogData, RefundDialogResult } from '../refund-dialog/refund-dialog.component';
import { PaymentDetailsModalComponent } from '../payment-details-modal/payment-details-modal.component';

@Component({
    selector: 'app-payments-list',
    templateUrl: './payments-list.component.html',
    styleUrls: ['./payments-list.component.css'],
    standalone: false
})
export class PaymentsListComponent {
  responseMessage: any;
  showFullData: boolean = false;
  @Input() paymentsData: Payments[] = [];
  @Input() totalPayments: number = 0;
  /** GN-125: true while the search box has a non-blank query -- changes the empty-state text. */
  @Input() hasActiveQuery = false;
  /** GN-117: fires whenever this component's own edit actions (not the websocket watchers, which
   *  only re-sync the full-list fallback this component already shows while NOT paginated) change
   *  a row, so the parent can re-fetch the current paginated page when in paged (non-search) mode. */
  @Output() dataChanged = new EventEmitter<void>();
  subscriptions: Subscription[] = []

  constructor(private datePipe: DatePipe,
    private store: Store,
    private paymentService: PaymentService,
    private stripeService: StripeService,
    private ngxService: NgxUiLoaderService,
    private snackbarService: SnackBarService,
    private dialog: MatDialog,
    private rxStompService: RxStompService,
    private router: Router) {
  }

  ngOnInit() {
    this.watchAddPayment()
    this.watchUpdatePayment()
    this.watchUpdatePaymentStatus()
    this.watchDeletePayment()
  }

  ngOnDestroy() {
    this.subscriptions.forEach(sub => (sub.unsubscribe()))
  }

  handleEmitEvent() {
    this.subscriptions.push(
      this.store.select(selectPayments).subscribe((allPayments) => {
        this.paymentsData = allPayments;
        this.totalPayments = this.paymentsData.length
      }),
    );
  }


  openUpdatePayment(id: number) {
    try {
      const payment = this.paymentsData.find(payment => payment.id === id);
      if (payment) {
        const dialogRef = this.dialog.open(UpdatePaymentsModalComponent, {
          width: '900px',
          maxWidth: '95vw',
          maxHeight: '90vh',
          disableClose: true,
          data: {
            paymentData: payment,
          }
        });
        const childComponentInstance = dialogRef.componentInstance as UpdatePaymentsModalComponent;
        childComponentInstance.onUpdatePaymentEmit.subscribe(() => {
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.afterClosed().subscribe(result => {
            if (result) {
            } else {
            }
          });
        });
      } else {
        this.snackbarService.openSnackBar('payment not found for id: ' + id, 'error');
      }
    } catch (error) {
      this.snackbarService.openSnackBar("An error occurred. Check payment status", 'error');
    }
  }

  openPaymentDetails(id: number) {
    this.router.navigate(['/dashboard/payments', id]);
  }

  updatePaymentStatus(id: number) {
    const dialogConfig = new MatDialogConfig();
    const payment = this.paymentsData.find(payment => payment.id === id);
    const message = payment?.status === 'false'
      ? 'activate this payment?'
      : 'deactivate this payment?';

    dialogConfig.data = {
      message: message,
      confirmation: true,
      disableClose: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.paymentService.updateStatus(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.close('payment status updated successfully')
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

  deletePayment(id: number) {
    const dialogConfig = new MatDialogConfig();
    const message = "delete this payment? This is irreversible.";

    dialogConfig.data = {
      message: message,
      confirmation: true,
      disableClose: true,
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    const sub = dialogRef.componentInstance.onEmitStatusChange.subscribe((res: any) => {
      this.ngxService.start();
      this.paymentService.deletePayment(id)
        .subscribe((response: any) => {
          this.ngxService.stop();
          this.responseMessage = response.message;
          this.snackbarService.openSnackBar(this.responseMessage, '');
          this.handleEmitEvent()
          this.dataChanged.emit();
          dialogRef.close('payment deleted successfully')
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

  /** Admin-only Stripe refund, full or partial. Offered while anything on a Stripe payment is still refundable. */
  canRefund(payment: Payments): boolean {
    if (payment?.paymentMethod !== 'stripe') return false;
    if (typeof payment.refundableAmount === 'number') return payment.refundableAmount > 0;
    return !payment.stripeRefundId;
  }

  refundPayment(payment: Payments) {
    if (!this.canRefund(payment)) return;
    const refundable = typeof payment.refundableAmount === 'number' ? payment.refundableAmount : Number(payment.amount);
    const dialogRef = this.dialog.open<RefundDialogComponent, RefundDialogData, RefundDialogResult>(RefundDialogComponent, {
      maxWidth: '95vw',
      data: {
        who: payment.userEmail || 'this customer',
        refundable,
        alreadyRefunded: Number(payment.refundedAmount ?? 0),
        currency: payment.currency,
      },
    });
    dialogRef.afterClosed().subscribe(amount => {
      // undefined = cancelled; null = refund everything that is left; a number = that part.
      if (amount === undefined) return;
      this.ngxService.start();
      this.stripeService.refundPayment(payment.id, amount ?? undefined).subscribe({
        next: (response: any) => {
          this.ngxService.stop();
          this.snackbarService.openSnackBar(response?.message || 'Refund issued', '');
          this.handleEmitEvent();
          this.dataChanged.emit();
        },
        error: (error: any) => {
          this.ngxService.stop();
          this.snackbarService.openSnackBar(error.error?.message || error.error || genericError, 'error');
        },
      });
    });
  }

  formatDate(dateString: any): any {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    return this.datePipe.transform(date, 'dd/MM/yyyy');
  }

  watchAddPayment() {
    this.rxStompService.watch('/topic/addPayment').subscribe(() => {
      this.handleEmitEvent();
    });
  }

  watchUpdatePayment() {
    this.rxStompService.watch('/topic/updatePayment').subscribe(() => {
      this.handleEmitEvent();
    });
  }

  watchUpdatePaymentStatus() {
    this.rxStompService.watch('/topic/updatePaymentStatus').subscribe(() => {
      this.handleEmitEvent();
    });
  }

  watchDeletePayment() {
    this.rxStompService.watch('/topic/deletePayment').subscribe(() => {
      this.handleEmitEvent();
    });
  }

}
