import { Component } from '@angular/core';
import { Actions } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { Subscription } from 'rxjs';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { Booking } from 'src/app/models/booking.model';
import { BookingService } from 'src/app/services/booking.service';
import { loadAllBookings, loadAllBookingsFailure, loadAllBookingsSuccess } from 'src/app/state/booking/booking.actions';
import { watchLoadError } from 'src/app/shared/load-error/load-error-tracker';
import { selectBookings, selectBookingLoading } from 'src/app/state/booking/booking.selectors';
import { AdminSearchField } from 'src/app/shared/admin-search/admin-search-field.interface';
import { genericError } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-bookings',
    templateUrl: './bookings.component.html',
    styleUrls: ['./bookings.component.css'],
    standalone: false
})
export class BookingsComponent {
  bookingsData: Booking[] = [];
  totalBookings: number = 0;
  bookingsLength: number = 0;
  searchComponent: string = 'booking';
  /** GN-125: true while the search box has a non-blank query, so the list can tell "genuinely empty" apart from "query matched nothing". */
  hasActiveQuery = false;
  subscriptions: Subscription[] = [];
  /** Why the list couldn't be loaded -- so a failed load never reads as an empty table (and never leaves the global spinner stuck). */
  loadError: string | null = null;
  /** True until the first load settles (success or failure) -- gates the empty-state message so it can't flash during a fetch. */
  loading = true;

  /** GN-117: real server-side pagination for the default (no search) browse view.
   *  `bookingsData`/`totalBookings` above stay exactly as the full-list search-fallback they were. */
  pagedBookings: Booking[] = [];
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

  readonly selectBookings = selectBookings;
  readonly bookingSearchFields: AdminSearchField<Booking>[] = [
    { value: 'client', label: 'Client email', accessor: b => b.clientEmail },
    { value: 'trainer', label: 'Trainer', accessor: b => b.trainerName ?? '' },
    { value: 'center', label: 'Center', accessor: b => b.centerName ?? '' },
    { value: 'status', label: 'Status', accessor: b => b.status },
    { value: 'id', label: 'Booking id', accessor: b => b.id?.toString() },
    // PF-58: so the owner can find a booking by its human-readable reference (e.g. "BK-000017")
    // instead of needing the internal numeric id.
    { value: 'reference', label: 'Booking ref', accessor: b => b.reference ?? '' },
  ];

  constructor(private ngxService: NgxUiLoaderService,
    private store: Store, private actions$: Actions,
    private bookingService: BookingService) {
  }

  ngOnInit(): void {
    this.handleEmitEvent();
    this.fetchPagedBookings();
  }

  retryPagedLoad(): void {
    this.fetchPagedBookings();
  }

  fetchPagedBookings(): void {
    this.pagedLoading = true;
    this.pagedLoadError = null;
    this.bookingService.getBookingsPaged(this.pagedPage, this.pagedPageSize, this.pagedSort).subscribe({
      next: (res) => {
        this.pagedLoading = false;
        this.pagedBookings = res.data.content;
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
    this.fetchPagedBookings();
  }

  onPageSizeChange(size: number): void {
    this.pagedPageSize = size;
    this.pagedPage = 0;
    this.fetchPagedBookings();
  }

  /** GN-117: BookingsListComponent's own edit actions only re-sync ITS local copy from the full
   *  store -- that doesn't touch our separately-fetched `pagedBookings` page, so re-fetch the
   *  current page here whenever we're the one showing it. */
  onBookingsListChanged(): void {
    if (!this.useFullList) {
      this.fetchPagedBookings();
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(subscription => subscription.unsubscribe());
  }

  handleEmitEvent() {
    this.subscriptions.push(watchLoadError(this.actions$, loadAllBookingsFailure, [loadAllBookings, loadAllBookingsSuccess], null, m => this.loadError = m));
    this.subscriptions.push(this.store.select(selectBookingLoading).subscribe(l => {
      this.loading = l;
      // The global overlay must clear on failure too -- it only ever started on this dispatch, so this is the one place that can stop it.
      if (l) this.ngxService.start(); else this.ngxService.stop();
    }));
    this.store.dispatch(loadAllBookings());
    this.subscriptions.push(
      this.store.select(selectBookings).subscribe((allBookings) => {
        this.bookingsData = allBookings;
        this.totalBookings = allBookings.length
        this.bookingsLength = allBookings.length
      })
    );
  }

  retryLoad(): void {
    this.store.dispatch(loadAllBookings());
  }

  handleSearchResults(results: Booking[]): void {
    this.bookingsData = results;
    this.totalBookings = results.length;
  }

  onQueryActive(active: boolean): void {
    const wasActive = this.hasActiveQuery;
    this.hasActiveQuery = active;
    // Search just cleared -- the paged view is about to take back over, so start it fresh at page 0
    // rather than showing whatever page it was last left on, possibly minutes/entities ago.
    if (wasActive && !active) {
      this.pagedPage = 0;
      this.fetchPagedBookings();
    }
  }

}
