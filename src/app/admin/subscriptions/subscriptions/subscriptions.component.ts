import { Actions } from '@ngrx/effects';
import { Component } from '@angular/core';
import { Store } from '@ngrx/store';
import { Subscription } from 'rxjs';
import { Subscriptions } from 'src/app/models/subscriptions.interface';
import { SubscriptionService } from 'src/app/services/subscription.service';
import { loadSubscriptions, loadSubscriptionsFailure, loadSubscriptionsSuccess } from 'src/app/state/subscription/subscription.actions';
import { watchLoadError } from 'src/app/shared/load-error/load-error-tracker';
import { selectSubscriptions, selectSubscriptionLoading } from 'src/app/state/subscription/subscription.selectors';
import { AdminSearchField } from 'src/app/shared/admin-search/admin-search-field.interface';
import { genericError } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-subscriptions',
    templateUrl: './subscriptions.component.html',
    styleUrls: ['./subscriptions.component.css'],
    standalone: false
})
export class SubscriptionsComponent {
  subscriptionsData: Subscriptions[] = [];
  totalSubscriptions: number = 0;
  subscriptionsLength: number = 0;
  searchComponent: string = 'category'
  /** GN-125: true while the search box has a non-blank query, so the list can tell "genuinely empty" apart from "query matched nothing". */
  hasActiveQuery = false;
  subscriptions: Subscription[] = [];
  /** Why the list couldn't be loaded -- so a failed load never reads as an empty table. */
  loadError: string | null = null;
  /** True until the first load settles (success or failure) -- gates the empty-state message so it can't flash during a fetch. */
  loading = true;

  /** GN-117: real server-side pagination for the default (no search) browse view.
   *  `subscriptionsData`/`totalSubscriptions` above stay exactly as the full-list search-fallback they were. */
  pagedSubscriptions: Subscriptions[] = [];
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

  readonly selectSubscriptions = selectSubscriptions;
  readonly subscriptionSearchFields: AdminSearchField<Subscriptions>[] = [
    { value: 'user', label: 'User email', accessor: s => s.user?.email },
    { value: 'trainer', label: 'Trainer', accessor: s => s.trainer?.name },
    { value: 'center', label: 'Center', accessor: s => s.center?.name },
    { value: 'plan', label: 'Plan', accessor: s => s.plan },
    { value: 'mode', label: 'Mode', accessor: s => s.mode },
    { value: 'status', label: 'Status', accessor: s => s.status },
    { value: 'id', label: 'Subscription id', accessor: s => s.id?.toString() },
  ];

  constructor(private store: Store, private actions$: Actions,
    private subscriptionService: SubscriptionService) {
  }

  ngOnInit(): void {
    this.handleEmitEvent();
    this.fetchPagedSubscriptions();
  }

  retryPagedLoad(): void {
    this.fetchPagedSubscriptions();
  }

  /** The backend returns PagedResponse<...> directly here, not an ApiResponse envelope --
   *  matches getAllSubscriptions()'s own raw-response convention on this entity. */
  fetchPagedSubscriptions(): void {
    this.pagedLoading = true;
    this.pagedLoadError = null;
    this.subscriptionService.getSubscriptionsPaged(this.pagedPage, this.pagedPageSize, this.pagedSort).subscribe({
      next: (res) => {
        this.pagedLoading = false;
        this.pagedSubscriptions = res.content;
        this.pagedTotalElements = res.totalElements;
        this.pagedTotalPages = res.totalPages;
      },
      error: (error) => {
        this.pagedLoading = false;
        this.pagedLoadError = error?.error?.message || genericError;
      }
    });
  }

  onPageChange(page: number): void {
    this.pagedPage = page;
    this.fetchPagedSubscriptions();
  }

  onPageSizeChange(size: number): void {
    this.pagedPageSize = size;
    this.pagedPage = 0;
    this.fetchPagedSubscriptions();
  }

  /** GN-117: SubscriptionsListComponent's own edit actions only re-sync ITS local copy from the
   *  full store -- that doesn't touch our separately-fetched `pagedSubscriptions` page, so re-fetch
   *  the current page here whenever we're the one showing it. */
  onSubscriptionsListChanged(): void {
    if (!this.useFullList) {
      this.fetchPagedSubscriptions();
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(subscription => subscription.unsubscribe());
  }

  handleEmitEvent() {
    this.subscriptions.push(watchLoadError(this.actions$, loadSubscriptionsFailure, [loadSubscriptions, loadSubscriptionsSuccess], null, m => this.loadError = m));
    this.subscriptions.push(this.store.select(selectSubscriptionLoading).subscribe(l => this.loading = l));
    this.store.dispatch(loadSubscriptions());
    this.subscriptions.push(
      this.store.select(selectSubscriptions).subscribe((allSubscriptions) => {
        this.subscriptionsData = allSubscriptions;
        this.totalSubscriptions = allSubscriptions.length
        this.subscriptionsLength = allSubscriptions.length
      })
    );
  }

  handleSearchResults(results: Subscriptions[]): void {
    this.subscriptionsData = results;
    this.totalSubscriptions = results.length;
  }

  onQueryActive(active: boolean): void {
    const wasActive = this.hasActiveQuery;
    this.hasActiveQuery = active;
    // Search just cleared -- the paged view is about to take back over, so start it fresh at page 0
    // rather than showing whatever page it was last left on, possibly minutes/entities ago.
    if (wasActive && !active) {
      this.pagedPage = 0;
      this.fetchPagedSubscriptions();
    }
  }


  retryLoad(): void {
    this.store.dispatch(loadSubscriptions());
  }
}
