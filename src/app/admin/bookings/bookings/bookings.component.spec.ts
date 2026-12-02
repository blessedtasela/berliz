import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { Actions } from '@ngrx/effects';
import { provideMockStore } from '@ngrx/store/testing';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { of, throwError, Subject } from 'rxjs';

import { BookingsComponent } from './bookings.component';
import { BookingService } from 'src/app/services/booking.service';
import { LoadErrorComponent } from 'src/app/shared/load-error/load-error.component';
import { selectBookings, selectBookingLoading } from 'src/app/state/booking/booking.selectors';

describe('BookingsComponent', () => {
  let component: BookingsComponent;
  let fixture: ComponentFixture<BookingsComponent>;
  let bookingServiceSpy: jasmine.SpyObj<BookingService>;

  beforeEach(() => {
    const ngxServiceSpy = jasmine.createSpyObj('NgxUiLoaderService', ['start', 'stop']);
    bookingServiceSpy = jasmine.createSpyObj('BookingService', ['getBookingsPaged']);
    bookingServiceSpy.getBookingsPaged.and.returnValue(of({
      data: { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 },
      success: true, message: '', statusCode: 200
    }));

    TestBed.configureTestingModule({
      declarations: [BookingsComponent],
      imports: [LoadErrorComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideMockStore({ selectors: [{ selector: selectBookings, value: [] }, { selector: selectBookingLoading, value: false }] }),
        { provide: Actions, useValue: new Subject<any>() },
        { provide: NgxUiLoaderService, useValue: ngxServiceSpy },
        { provide: BookingService, useValue: bookingServiceSpy }
      ]
    });

    fixture = TestBed.createComponent(BookingsComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  // PF-58: the owner needs to find a specific booking (e.g. "BK-000017") to send its review link.
  it('can search bookings by their human-readable reference', () => {
    const refField = component.bookingSearchFields.find(f => f.value === 'reference');
    expect(refField).toBeDefined();
    expect(refField!.accessor({ reference: 'BK-000017' } as any)).toBe('BK-000017');
    expect(refField!.accessor({ reference: null } as any)).toBe('');
  });

  /** GN-117: real server-side pagination for the default (no search) browse view. */
  describe('paginated browse view (GN-117)', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('fetches page 0 with the default sort on init, and shows the pager', () => {
      fixture.detectChanges();

      expect(bookingServiceSpy.getBookingsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('going to the next page re-fetches with the new page number', () => {
      fixture.detectChanges();
      bookingServiceSpy.getBookingsPaged.calls.reset();

      component.onPageChange(1);
      fixture.detectChanges();

      expect(bookingServiceSpy.getBookingsPaged).toHaveBeenCalledWith(1, 25, 'date');
      expect(component.pagedPage).toBe(1);
    });

    it('changing the page size resets to page 0 and re-fetches', () => {
      fixture.detectChanges();
      component.pagedPage = 3;
      bookingServiceSpy.getBookingsPaged.calls.reset();

      component.onPageSizeChange(50);
      fixture.detectChanges();

      expect(bookingServiceSpy.getBookingsPaged).toHaveBeenCalledWith(0, 50, 'date');
      expect(component.pagedPage).toBe(0);
    });

    it('a failed page fetch shows a retryable error instead of an empty table', () => {
      fixture.detectChanges();
      bookingServiceSpy.getBookingsPaged.and.returnValue(throwError(() => ({ error: { message: 'Paged endpoint exploded' } })));
      component.fetchPagedBookings();
      fixture.detectChanges();

      expect(el().textContent).toContain('Paged endpoint exploded');
      expect(el().querySelector('app-bookings-header')).toBeNull();
    });

    it('an active search shows the full list instead, with no pager', () => {
      fixture.detectChanges();
      component.onQueryActive(true);
      fixture.detectChanges();

      expect(el().querySelector('app-admin-pagination')).toBeNull();
    });

    it('clearing an active search goes back to the paged view at page 0', () => {
      fixture.detectChanges();
      component.pagedPage = 2;
      component.onQueryActive(true);
      bookingServiceSpy.getBookingsPaged.calls.reset();

      component.onQueryActive(false);
      fixture.detectChanges();

      expect(component.pagedPage).toBe(0);
      expect(bookingServiceSpy.getBookingsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('an edit from the bookings list re-fetches the current page while browsing', () => {
      fixture.detectChanges();
      bookingServiceSpy.getBookingsPaged.calls.reset();

      component.onBookingsListChanged();

      expect(bookingServiceSpy.getBookingsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('an edit from the bookings list does not touch the paged fetch while searching', () => {
      fixture.detectChanges();
      component.onQueryActive(true);
      bookingServiceSpy.getBookingsPaged.calls.reset();

      component.onBookingsListChanged();

      expect(bookingServiceSpy.getBookingsPaged).not.toHaveBeenCalled();
    });
  });
});
