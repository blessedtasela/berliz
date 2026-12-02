import { of, throwError, Subject } from 'rxjs';
import { Actions } from '@ngrx/effects';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideMockStore, MockStore } from '@ngrx/store/testing';

import { loadPayments, loadPaymentsFailure, loadPaymentsSuccess } from 'src/app/state/payment/payment.actions';
import { LoadErrorComponent } from 'src/app/shared/load-error/load-error.component';
import { PaymentsComponent } from './payments.component';
import { PaymentService } from 'src/app/services/payment.service';
import { selectPaymentLoading } from 'src/app/state/payment/payment.selectors';

describe('PaymentsComponent', () => {
  let component: PaymentsComponent;
  let fixture: ComponentFixture<PaymentsComponent>;
  let actions$: Subject<any>;
  let paymentServiceSpy: jasmine.SpyObj<PaymentService>;

  beforeEach(() => {
    actions$ = new Subject<any>();
    paymentServiceSpy = jasmine.createSpyObj('PaymentService', ['getPaymentsPaged']);
    paymentServiceSpy.getPaymentsPaged.and.returnValue(of({
      data: { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 },
      success: true, message: '', statusCode: 200
    }));

    TestBed.configureTestingModule({
      declarations: [PaymentsComponent],
      imports: [LoadErrorComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: Actions, useValue: actions$ },
        provideMockStore(),
        { provide: PaymentService, useValue: paymentServiceSpy }
      ]
    });
    fixture = TestBed.createComponent(PaymentsComponent);
    component = fixture.componentInstance;
    TestBed.inject(MockStore).overrideSelector(selectPaymentLoading, false);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('when the payments cannot be loaded', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('shows a retryable error instead of an empty table', () => {
      actions$.next(loadPaymentsFailure({ error: 'Server exploded' }));
      fixture.detectChanges();

      expect(el().textContent).toContain("Couldn't load payments");
      expect(el().textContent).toContain('Server exploded');
      expect(/<app-(?!page-)[a-z-]+-(header|list)\b/.test(el().innerHTML)).toBeFalse();
    });

    it('retrying loads them again, and a success brings the table back', () => {
      actions$.next(loadPaymentsFailure({ error: 'Server exploded' }));
      fixture.detectChanges();
      const dispatch = spyOn(TestBed.inject(MockStore), 'dispatch');

      (el().querySelector('app-load-error button') as HTMLButtonElement).click();
      expect(dispatch).toHaveBeenCalledWith(loadPayments());

      actions$.next(loadPaymentsSuccess({ response: [] } as any));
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
      expect(paymentServiceSpy.getPaymentsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('going to the next page re-fetches with the new page number', () => {
      paymentServiceSpy.getPaymentsPaged.calls.reset();
      component.onPageChange(1);
      fixture.detectChanges();

      expect(paymentServiceSpy.getPaymentsPaged).toHaveBeenCalledWith(1, 25, 'date');
      expect(component.pagedPage).toBe(1);
    });

    it('changing the page size resets to page 0 and re-fetches', () => {
      component.pagedPage = 3;
      paymentServiceSpy.getPaymentsPaged.calls.reset();
      component.onPageSizeChange(50);
      fixture.detectChanges();

      expect(paymentServiceSpy.getPaymentsPaged).toHaveBeenCalledWith(0, 50, 'date');
      expect(component.pagedPage).toBe(0);
    });

    it('a failed page fetch shows a retryable error instead of an empty table', () => {
      paymentServiceSpy.getPaymentsPaged.and.returnValue(throwError(() => ({ error: { message: 'Paged endpoint exploded' } })));
      component.fetchPagedPayments();
      fixture.detectChanges();

      expect(el().textContent).toContain('Paged endpoint exploded');
      expect(el().querySelector('app-payments-header')).toBeNull();
    });

    it('an active search shows the full list instead, with no pager', () => {
      component.onQueryActive(true);
      fixture.detectChanges();

      expect(el().querySelector('app-admin-pagination')).toBeNull();
    });

    it('clearing an active search goes back to the paged view at page 0', () => {
      component.pagedPage = 2;
      component.onQueryActive(true);
      paymentServiceSpy.getPaymentsPaged.calls.reset();

      component.onQueryActive(false);
      fixture.detectChanges();

      expect(component.pagedPage).toBe(0);
      expect(paymentServiceSpy.getPaymentsPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('an edit from the payments list re-fetches the current page while browsing', () => {
      paymentServiceSpy.getPaymentsPaged.calls.reset();
      component.onPaymentsListChanged();
      expect(paymentServiceSpy.getPaymentsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('an edit from the payments list does not touch the paged fetch while searching', () => {
      component.onQueryActive(true);
      paymentServiceSpy.getPaymentsPaged.calls.reset();
      component.onPaymentsListChanged();
      expect(paymentServiceSpy.getPaymentsPaged).not.toHaveBeenCalled();
    });
  });
});
