import { of, throwError, Subject } from 'rxjs';
import { Actions } from '@ngrx/effects';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideMockStore, MockStore } from '@ngrx/store/testing';

import { loadSubscriptions, loadSubscriptionsFailure, loadSubscriptionsSuccess } from 'src/app/state/subscription/subscription.actions';
import { LoadErrorComponent } from 'src/app/shared/load-error/load-error.component';
import { SubscriptionsComponent } from './subscriptions.component';
import { SubscriptionService } from 'src/app/services/subscription.service';
import { selectSubscriptionLoading } from 'src/app/state/subscription/subscription.selectors';

describe('SubscriptionsComponent', () => {
  let component: SubscriptionsComponent;
  let fixture: ComponentFixture<SubscriptionsComponent>;
  let actions$: Subject<any>;
  let subscriptionServiceSpy: jasmine.SpyObj<SubscriptionService>;

  beforeEach(() => {
    actions$ = new Subject<any>();
    subscriptionServiceSpy = jasmine.createSpyObj('SubscriptionService', ['getSubscriptionsPaged']);
    // GN-117: this entity's paged endpoint returns the raw PagedResponse directly, not an
    // ApiResponse envelope -- matches getAllSubscriptions()'s own convention.
    subscriptionServiceSpy.getSubscriptionsPaged.and.returnValue(of({ content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 }));

    TestBed.configureTestingModule({
      declarations: [SubscriptionsComponent],
      imports: [LoadErrorComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: Actions, useValue: actions$ },
        provideMockStore(),
        { provide: SubscriptionService, useValue: subscriptionServiceSpy }
      ]
    });
    fixture = TestBed.createComponent(SubscriptionsComponent);
    component = fixture.componentInstance;
    TestBed.inject(MockStore).overrideSelector(selectSubscriptionLoading, false);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('when the subscriptions cannot be loaded', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('shows a retryable error instead of an empty table', () => {
      actions$.next(loadSubscriptionsFailure({ error: 'Server exploded' }));
      fixture.detectChanges();

      expect(el().textContent).toContain("Couldn't load subscriptions");
      expect(el().textContent).toContain('Server exploded');
      expect(/<app-(?!page-)[a-z-]+-(header|list)\b/.test(el().innerHTML)).toBeFalse();
    });

    it('retrying loads them again, and a success brings the table back', () => {
      actions$.next(loadSubscriptionsFailure({ error: 'Server exploded' }));
      fixture.detectChanges();
      const dispatch = spyOn(TestBed.inject(MockStore), 'dispatch');

      (el().querySelector('app-load-error button') as HTMLButtonElement).click();
      expect(dispatch).toHaveBeenCalledWith(loadSubscriptions());

      actions$.next(loadSubscriptionsSuccess({ response: [] } as any));
      fixture.detectChanges();
      expect(el().querySelector('app-load-error')).toBeNull();
      expect(/<app-[a-z-]+-header\b/.test(el().innerHTML)).toBeTrue();
    });

    it('shows the table (not an error) when nothing failed', () => {
      expect(el().querySelector('app-load-error')).toBeNull();
      expect(/<app-[a-z-]+-header\b/.test(el().innerHTML)).toBeTrue();
    });
  });

  /** GN-117: real server-side pagination for the default (no search) browse view. */
  describe('paginated browse view (GN-117)', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('fetches page 0 with the default sort on init, and shows the pager', () => {
      expect(subscriptionServiceSpy.getSubscriptionsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('going to the next page re-fetches with the new page number', () => {
      subscriptionServiceSpy.getSubscriptionsPaged.calls.reset();
      component.onPageChange(1);
      fixture.detectChanges();

      expect(subscriptionServiceSpy.getSubscriptionsPaged).toHaveBeenCalledWith(1, 25, 'date');
      expect(component.pagedPage).toBe(1);
    });

    it('changing the page size resets to page 0 and re-fetches', () => {
      component.pagedPage = 3;
      subscriptionServiceSpy.getSubscriptionsPaged.calls.reset();
      component.onPageSizeChange(50);
      fixture.detectChanges();

      expect(subscriptionServiceSpy.getSubscriptionsPaged).toHaveBeenCalledWith(0, 50, 'date');
      expect(component.pagedPage).toBe(0);
    });

    it('a failed page fetch shows a retryable error instead of an empty table', () => {
      subscriptionServiceSpy.getSubscriptionsPaged.and.returnValue(throwError(() => ({ error: { message: 'Paged endpoint exploded' } })));
      component.fetchPagedSubscriptions();
      fixture.detectChanges();

      expect(el().textContent).toContain('Paged endpoint exploded');
      expect(el().querySelector('app-subscriptions-header')).toBeNull();
    });

    it('an active search shows the full list instead, with no pager', () => {
      component.onQueryActive(true);
      fixture.detectChanges();

      expect(el().querySelector('app-admin-pagination')).toBeNull();
    });

    it('clearing an active search goes back to the paged view at page 0', () => {
      component.pagedPage = 2;
      component.onQueryActive(true);
      subscriptionServiceSpy.getSubscriptionsPaged.calls.reset();

      component.onQueryActive(false);
      fixture.detectChanges();

      expect(component.pagedPage).toBe(0);
      expect(subscriptionServiceSpy.getSubscriptionsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('an edit from the subscriptions list re-fetches the current page while browsing', () => {
      subscriptionServiceSpy.getSubscriptionsPaged.calls.reset();
      component.onSubscriptionsListChanged();
      expect(subscriptionServiceSpy.getSubscriptionsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('an edit from the subscriptions list does not touch the paged fetch while searching', () => {
      component.onQueryActive(true);
      subscriptionServiceSpy.getSubscriptionsPaged.calls.reset();
      component.onSubscriptionsListChanged();
      expect(subscriptionServiceSpy.getSubscriptionsPaged).not.toHaveBeenCalled();
    });
  });
});
