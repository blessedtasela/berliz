import { Actions } from '@ngrx/effects';
import { Component } from '@angular/core';
import { Store } from '@ngrx/store';
import { Subscription } from 'rxjs';
import { Payments } from 'src/app/models/payment.interface';
import { PaymentService } from 'src/app/services/payment.service';
import { loadPayments, loadPaymentsFailure, loadPaymentsSuccess } from 'src/app/state/payment/payment.actions';
import { watchLoadError } from 'src/app/shared/load-error/load-error-tracker';
import { selectPayments, selectPaymentLoading } from 'src/app/state/payment/payment.selectors';
import { AdminSearchField } from 'src/app/shared/admin-search/admin-search-field.interface';
import { genericError } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-payments',
    templateUrl: './payments.component.html',
    styleUrls: ['./payments.component.css'],
    standalone: false
})
export class PaymentsComponent {
  paymentsData: Payments[] = [];
  totalPayments: number = 0;
  paymentsLength: number = 0;
  searchComponent: string = 'payment'
  /** GN-125: true while the search box has a non-blank query, so the list can tell "genuinely empty" apart from "query matched nothing". */
  hasActiveQuery = false;
  subscriptions: Subscription[] = [];
  /** Why the list couldn't be loaded -- so a failed load never reads as an empty table. */
  loadError: string | null = null;
  /** True until the first load settles (success or failure) -- gates the empty-state message so it can't flash during a fetch. */
  loading = true;

  /** GN-117: real server-side pagination for the default (no search) browse view.
   *  `paymentsData`/`totalPayments` above stay exactly as the full-list search-fallback they were. */
  pagedPayments: Payments[] = [];
  pagedTotalElements = 0;
  pagedTotalPages = 0;
  pagedPage = 0;
  pagedPageSize = 25;
  pagedSort = 'date';
  pagedLoading = false;
  pagedLoadError: string | null = null;

  /** True whenever the full unpaginated list (not a single page) must drive the table -- active search. */
  get useFullList(): boolean {
    return this.hasActiveQuery;
  }

  readonly selectPayments = selectPayments;
  readonly paymentSearchFields: AdminSearchField<Payments>[] = [
    { value: 'user', label: 'User email', accessor: p => p.userEmail },
    { value: 'payer', label: 'Payer email', accessor: p => p.payerEmail },
    { value: 'method', label: 'Payment method', accessor: p => p.paymentMethod },
    { value: 'status', label: 'Status', accessor: p => p.status },
    { value: 'id', label: 'Payment id', accessor: p => p.id?.toString() },
  ];

  constructor(public store: Store, private actions$: Actions,
    private paymentService: PaymentService) {
  }

  ngOnInit(): void {
    this.handleEmitEvent();
    this.fetchPagedPayments();
  }

  retryPagedLoad(): void {
    this.fetchPagedPayments();
  }

  fetchPagedPayments(): void {
    this.pagedLoading = true;
    this.pagedLoadError = null;
    this.paymentService.getPaymentsPaged(this.pagedPage, this.pagedPageSize, this.pagedSort).subscribe({
      next: (res) => {
        this.pagedLoading = false;
        this.pagedPayments = res.data.content;
        this.pagedTotalElements = res.data.totalElements;
        this.pagedTotalPages = res.data.totalPages;
      },
      error: (error) => {
        this.pagedLoading = false;
        this.pagedLoadError = error?.error?.message || genericError;
      }
    });
  }

  onPageChange(page: number): void {
    this.pagedPage = page;
    this.fetchPagedPayments();
  }

  onPageSizeChange(size: number): void {
    this.pagedPageSize = size;
    this.pagedPage = 0;
    this.fetchPagedPayments();
  }

  /** GN-117: PaymentsListComponent's own edit actions only re-sync ITS local copy from the full
   *  store -- that doesn't touch our separately-fetched `pagedPayments` page, so re-fetch the
   *  current page here whenever we're the one showing it. */
  onPaymentsListChanged(): void {
    if (!this.useFullList) {
      this.fetchPagedPayments();
    }
  }

  ngOnDestroy() {
    this.subscriptions.forEach(subscription => (subscription.unsubscribe()));
  }

  handleEmitEvent() {
    this.subscriptions.push(watchLoadError(this.actions$, loadPaymentsFailure, [loadPayments, loadPaymentsSuccess], null, m => this.loadError = m));
    this.subscriptions.push(this.store.select(selectPaymentLoading).subscribe(l => this.loading = l));
    this.store.dispatch(loadPayments());
    this.subscriptions.push(
      this.store.select(selectPayments).subscribe((allPayments) => {
        this.paymentsData = allPayments;
        this.totalPayments = allPayments.length
        this.paymentsLength = allPayments.length
      }),
    );
  }

  handleSearchResults(results: Payments[]): void {
    this.paymentsData = results;
    this.totalPayments = results.length;
  }

  onQueryActive(active: boolean): void {
    const wasActive = this.hasActiveQuery;
    this.hasActiveQuery = active;
    // Search just cleared -- the paged view is about to take back over, so start it fresh at page 0
    // rather than showing whatever page it was last left on, possibly minutes/entities ago.
    if (wasActive && !active) {
      this.pagedPage = 0;
      this.fetchPagedPayments();
    }
  }


  retryLoad(): void {
    this.store.dispatch(loadPayments());
  }
}
