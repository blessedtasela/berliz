import { Component, OnDestroy, OnInit } from '@angular/core';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { Actions, ofType } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { Subject, take, takeUntil } from 'rxjs';

import { Payout, PayoutScheduleStatus } from 'src/app/models/payout.model';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { PayoutService } from 'src/app/services/payout.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { watchLoadError } from 'src/app/shared/load-error/load-error-tracker';
import { AdminSearchField } from 'src/app/shared/admin-search/admin-search-field.interface';
import { genericError } from 'src/validators/form-validators.module';
import {
  loadAllPayouts, loadAllPayoutsFailure, loadAllPayoutsSuccess,
  payOutViaStripe, payOutViaStripeFailure, payOutViaStripeSuccess,
  recalculatePayout, recalculatePayoutFailure, recalculatePayoutSuccess,
} from 'src/app/state/payout/payout.actions';
import { selectAllPayouts, selectPayoutLoading } from 'src/app/state/payout/payout.selectors';

/** Admin — every provider's payouts across the marketplace, with a "Pay out" action for PENDING rows. */
@Component({
  selector: 'app-payouts-list',
  templateUrl: './payouts-list.component.html',
  styleUrls: ['./payouts-list.component.css'],
  standalone: false
})
export class PayoutsListComponent implements OnInit, OnDestroy {
  payouts: Payout[] = [];
  /** Unfiltered count, for the "Showing X of Y" line -- matches the other four admin list pages. */
  totalPayouts = 0;
  payoutsLength = 0;
  /** GN-125: true while the search box has a non-blank query, so the empty-state can tell "genuinely empty" apart from "query matched nothing" -- same convention as users/bookings/payments/subscriptions. */
  hasActiveQuery = false;
  selectedSortOption = 'date';
  loading = false;
  loadError: string | null = null;
  /** The payout currently mid "Pay out" call, so only its own button shows a spinner/disabled state. */
  payingId: number | null = null;
  /** The payout currently mid "Recalculate" call. */
  recalculatingId: number | null = null;

  /** GN-117: real server-side pagination for the default (no search) browse view. `payouts`/
   *  `totalPayouts`/`payoutsLength` above stay exactly as the full-list search-fallback they were. */
  pagedPayouts: Payout[] = [];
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

  /** The rows actually on screen right now -- `payouts` while searching, `pagedPayouts` otherwise.
   *  This single template binds to this (and the two getters below) instead of duplicating the
   *  table markup per mode, since this component has no separate header/list split to swap. */
  get displayPayouts(): Payout[] {
    return this.useFullList ? this.payouts : this.pagedPayouts;
  }

  get displayLoading(): boolean {
    return this.useFullList ? this.loading : this.pagedLoading;
  }

  readonly selectAllPayouts = selectAllPayouts;
  readonly payoutSearchFields: AdminSearchField<Payout>[] = [
    { value: 'provider', label: 'Provider', accessor: p => p.trainerName || p.centerName || '' },
    { value: 'status', label: 'Status', accessor: p => p.status },
    { value: 'stripeTransferId', label: 'Stripe transfer', accessor: p => p.stripeTransferId || '' },
    { value: 'id', label: 'Payout id', accessor: p => p.id?.toString() },
  ];

  /** PY-22: the weekly automatic payout job's schedule/last-run status, for the admin card below the table. Null while loading or if the fetch fails -- the table itself still works either way. */
  scheduleStatus: PayoutScheduleStatus | null = null;

  private destroy$ = new Subject<void>();

  constructor(
    private store: Store,
    private actions$: Actions,
    private dialog: MatDialog,
    private snackBar: SnackBarService,
    private payoutService: PayoutService,
  ) { }

  ngOnInit(): void {
    watchLoadError(this.actions$, loadAllPayoutsFailure, [loadAllPayouts, loadAllPayoutsSuccess], this.destroy$, m => this.loadError = m);
    this.store.dispatch(loadAllPayouts());
    this.loadScheduleStatus();

    this.store.select(selectAllPayouts).pipe(takeUntil(this.destroy$))
      .subscribe(payouts => {
        this.payouts = payouts ?? [];
        this.totalPayouts = this.payouts.length;
        this.payoutsLength = this.payouts.length;
      });

    this.store.select(selectPayoutLoading).pipe(takeUntil(this.destroy$))
      .subscribe(loading => this.loading = loading);

    this.actions$.pipe(ofType(payOutViaStripeSuccess), takeUntil(this.destroy$)).subscribe(({ response }) => {
      this.payingId = null;
      this.snackBar.openSnackBar(response?.message || 'Payout sent', '');
      // GN-117: this only updates the store the full-list fallback reads from -- re-fetch the
      // current page too, since `pagedPayouts` isn't backed by the store.
      if (!this.useFullList) this.fetchPagedPayouts();
    });

    this.actions$.pipe(ofType(payOutViaStripeFailure), takeUntil(this.destroy$)).subscribe(({ error }) => {
      this.payingId = null;
      this.snackBar.openSnackBar(error, 'error');
    });

    this.actions$.pipe(ofType(recalculatePayoutSuccess), takeUntil(this.destroy$)).subscribe(({ response }) => {
      this.recalculatingId = null;
      this.snackBar.openSnackBar(response?.message || 'Payout recalculated', '');
      if (!this.useFullList) this.fetchPagedPayouts();
    });

    this.actions$.pipe(ofType(recalculatePayoutFailure), takeUntil(this.destroy$)).subscribe(({ error }) => {
      this.recalculatingId = null;
      this.snackBar.openSnackBar(error, 'error');
    });

    this.fetchPagedPayouts();
  }

  retryPagedLoad(): void {
    this.fetchPagedPayouts();
  }

  fetchPagedPayouts(): void {
    this.pagedLoading = true;
    this.pagedLoadError = null;
    this.payoutService.getPayoutsPaged(this.pagedPage, this.pagedPageSize, this.pagedSort).subscribe({
      next: (res) => {
        this.pagedLoading = false;
        this.pagedPayouts = res.data.content;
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
    this.fetchPagedPayouts();
  }

  onPageSizeChange(size: number): void {
    this.pagedPageSize = size;
    this.pagedPage = 0;
    this.fetchPagedPayouts();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  retryLoad(): void {
    this.store.dispatch(loadAllPayouts());
  }

  handleSearchResults(results: Payout[]): void {
    this.payouts = results;
    this.totalPayouts = results.length;
  }

  onQueryActive(active: boolean): void {
    const wasActive = this.hasActiveQuery;
    this.hasActiveQuery = active;
    // Search just cleared -- the paged view is about to take back over, so start it fresh at page 0
    // rather than showing whatever page it was last left on, possibly minutes/entities ago.
    if (wasActive && !active) {
      this.pagedPage = 0;
      this.fetchPagedPayouts();
    }
  }

  onSortOptionChange(event: any): void {
    this.selectedSortOption = event.target.value;
    this.sortPayoutsData();
  }

  /** Sorts whichever array `displayPayouts` is currently showing -- `payouts` while searching,
   *  `pagedPayouts` otherwise. Only ever sorts the rows already on screen (client-side, same as
   *  before pagination existed); it does not ask the server to re-sort the other pages. */
  private sortPayoutsData(): void {
    const data = this.useFullList ? this.payouts : this.pagedPayouts;
    switch (this.selectedSortOption) {
      case 'date':
        data.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        break;
      case 'provider':
        data.sort((a, b) => this.providerName(a).localeCompare(this.providerName(b)));
        break;
      case 'status':
        data.sort((a, b) => a.status.localeCompare(b.status));
        break;
      case 'payoutAmount':
        data.sort((a, b) => a.payoutAmount - b.payoutAmount);
        break;
      case 'id':
        data.sort((a, b) => a.id - b.id);
        break;
      case 'lastUpdate':
        data.sort((a, b) => new Date(a.lastUpdate).getTime() - new Date(b.lastUpdate).getTime());
        break;
      default:
        break;
    }
  }

  /** PY-22: admin-visible proof the automatic job is actually running -- tells "still PENDING"
   *  apart from "the job never ran" or "it ran and silently failed". */
  private loadScheduleStatus(): void {
    this.payoutService.getPayoutScheduleStatus().pipe(take(1)).subscribe({
      next: res => { this.scheduleStatus = res?.data ?? null; },
      error: () => { this.scheduleStatus = null; },
    });
  }

  providerName(payout: Payout): string {
    return payout.trainerName || payout.centerName || 'Unknown provider';
  }

  /** PY-22: PENDING (never attempted) or FAILED (a previous attempt didn't go through -- e.g. a
   *  Stripe error) can both be retried manually; PAID cannot. A reason is mandatory -- money
   *  records must never change without a named actor and a logged reason. */
  payOut(payout: Payout): void {
    if (payout.status === 'PAID' || this.payingId) return;
    const dialogConfig = new MatDialogConfig();
    dialogConfig.data = {
      message: `Send ${payout.payoutAmount} to ${this.providerName(payout)} via Stripe? This triggers a real Connect transfer.`,
      confirmation: true,
      disableClose: true,
      requireReason: true,
      reasonLabel: 'Reason (kept in the audit log)',
      reasonPlaceholder: 'e.g. trainer asked for an early release',
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    dialogRef.componentInstance.onEmitStatusChange.subscribe((reason: string) => {
      this.payingId = payout.id;
      this.store.dispatch(payOutViaStripe({ id: payout.id, reason }));
      dialogRef.close('paying out');
    });
  }

  /** PY-24: recompute this payout from the booking's real amountPaid -- for a payout that was
   *  created before the basis fix shipped and still carries the wrong figures. */
  recalculate(payout: Payout): void {
    if (payout.status === 'PAID' || this.recalculatingId || !payout.bookingId) return;
    const dialogConfig = new MatDialogConfig();
    dialogConfig.data = {
      message: `Recompute this payout from the booking's actual paid amount? This replaces the gross/commission/payout figures shown below with the real numbers.`,
      confirmation: true,
      disableClose: true,
      requireReason: true,
      reasonLabel: 'Reason (kept in the audit log)',
      reasonPlaceholder: 'e.g. booking was refunded after the original payout was calculated',
    };
    const dialogRef = this.dialog.open(PromptModalComponent, dialogConfig);
    dialogRef.componentInstance.onEmitStatusChange.subscribe((reason: string) => {
      this.recalculatingId = payout.id;
      this.store.dispatch(recalculatePayout({ bookingId: payout.bookingId as number, reason }));
      dialogRef.close('recalculating');
    });
  }

  statusClasses(status: string): string {
    switch (status) {
      case 'PAID': return 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400 border border-green-100 dark:border-green-900';
      case 'FAILED': return 'bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-400 border border-red-100 dark:border-red-900';
      default: return 'bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 border border-amber-100 dark:border-amber-900'; // PENDING
    }
  }
}
