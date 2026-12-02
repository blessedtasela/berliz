import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { of, throwError, Subject } from 'rxjs';

import { PayoutsListComponent } from './payouts-list.component';
import { PayoutService } from 'src/app/services/payout.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { Payout } from 'src/app/models/payout.model';
import { payOutViaStripe, payOutViaStripeSuccess, recalculatePayout } from 'src/app/state/payout/payout.actions';

describe('PayoutsListComponent', () => {
  let component: PayoutsListComponent;
  let fixture: ComponentFixture<PayoutsListComponent>;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let payoutServiceSpy: jasmine.SpyObj<PayoutService>;
  let actions$: Subject<any>;
  let store: MockStore;

  const pendingPayout: Payout = {
    id: 1, bookingId: null, bookingScheduledAt: null, bookingDurationMinutes: null, paymentId: null,
    trainerId: 5, trainerName: 'Jane Trainer', centerId: null, centerName: null,
    grossAmount: 100, commissionAmount: 15, payoutAmount: 85, commissionRate: 0.15,
    status: 'PENDING', stripeTransferId: null, date: new Date(), lastUpdate: new Date(),
  };

  beforeEach(() => {
    dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);
    actions$ = new Subject<any>();
    payoutServiceSpy = jasmine.createSpyObj('PayoutService', ['getPayoutScheduleStatus', 'getPayoutsPaged']);
    payoutServiceSpy.getPayoutScheduleStatus.and.returnValue(of({ data: null } as any));
    payoutServiceSpy.getPayoutsPaged.and.returnValue(of({
      data: { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 },
      success: true, message: '', statusCode: 200
    }));

    TestBed.configureTestingModule({
      declarations: [PayoutsListComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideMockStore(),
        provideMockActions(() => actions$),
        { provide: MatDialog, useValue: dialogSpy },
        { provide: SnackBarService, useValue: jasmine.createSpyObj('SnackBarService', ['openSnackBar']) },
        { provide: PayoutService, useValue: payoutServiceSpy },
      ]
    });

    fixture = TestBed.createComponent(PayoutsListComponent);
    component = fixture.componentInstance;
    store = TestBed.inject(MockStore);
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('falls back from trainer to center to "Unknown provider"', () => {
    expect(component.providerName({ ...pendingPayout, trainerName: 'Jane' } as Payout)).toBe('Jane');
    expect(component.providerName({ ...pendingPayout, trainerName: null, centerName: 'Big Gym' } as Payout)).toBe('Big Gym');
    expect(component.providerName({ ...pendingPayout, trainerName: null, centerName: null } as Payout)).toBe('Unknown provider');
  });

  it('maps PAID/FAILED/PENDING to distinct badge classes', () => {
    expect(component.statusClasses('PAID')).toContain('green');
    expect(component.statusClasses('FAILED')).toContain('red');
    expect(component.statusClasses('PENDING')).toContain('amber');
  });

  it('refuses a payout that is already PAID', () => {
    fixture.detectChanges();
    component.payOut({ ...pendingPayout, status: 'PAID' } as Payout);
    expect(dialogSpy.open).not.toHaveBeenCalled();
  });

  it('allows retrying a FAILED payout, not just a PENDING one', () => {
    fixture.detectChanges();
    dialogSpy.open.and.returnValue({ componentInstance: { onEmitStatusChange: of() } } as any);
    component.payOut({ ...pendingPayout, status: 'FAILED' } as Payout);
    expect(dialogSpy.open).toHaveBeenCalled();
  });

  it('does not open a second confirm dialog while one payout is already being paid', () => {
    fixture.detectChanges();
    component.payingId = 99;
    component.payOut(pendingPayout);
    expect(dialogSpy.open).not.toHaveBeenCalled();
  });

  it('requires a reason, and dispatches it with the payOutViaStripe action', () => {
    fixture.detectChanges();
    const dispatchSpy = spyOn(store, 'dispatch');
    dialogSpy.open.and.returnValue({ componentInstance: { onEmitStatusChange: of('Trainer asked for an early release') }, close: () => {} } as any);

    component.payOut(pendingPayout);

    const config: any = dialogSpy.open.calls.mostRecent().args[1];
    expect(config.data.requireReason).toBe(true);
    expect(dispatchSpy).toHaveBeenCalledWith(payOutViaStripe({ id: pendingPayout.id, reason: 'Trainer asked for an early release' }));
  });

  // PY-24: a "Recalculate" action for a payout created before the real-payment basis fix.
  describe('recalculate', () => {
    const withBooking: Payout = { ...pendingPayout, bookingId: 17 };

    it('opens the confirm dialog for a not-yet-paid-out payout with a bookingId', () => {
      fixture.detectChanges();
      dialogSpy.open.and.returnValue({ componentInstance: { onEmitStatusChange: of() } } as any);

      component.recalculate(withBooking);

      expect(dialogSpy.open).toHaveBeenCalled();
    });

    it('refuses a payout already paid out', () => {
      fixture.detectChanges();
      component.recalculate({ ...withBooking, status: 'PAID' });
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('refuses a payout with no bookingId', () => {
      fixture.detectChanges();
      component.recalculate(pendingPayout);
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('does not open a second dialog while one recalculation is already in flight', () => {
      fixture.detectChanges();
      component.recalculatingId = 99;
      component.recalculate(withBooking);
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('requires a reason, and dispatches it with the recalculate action', () => {
      fixture.detectChanges();
      const dispatchSpy = spyOn(store, 'dispatch');
      dialogSpy.open.and.returnValue({ componentInstance: { onEmitStatusChange: of('The booking was refunded after the original calculation') }, close: () => {} } as any);

      component.recalculate(withBooking);

      const config: any = dialogSpy.open.calls.mostRecent().args[1];
      expect(config.data.requireReason).toBe(true);
      expect(dispatchSpy).toHaveBeenCalledWith(recalculatePayout({ bookingId: 17, reason: 'The booking was refunded after the original calculation' }));
    });
  });

  /** GN-117: real server-side pagination for the default (no search) browse view. */
  describe('paginated browse view (GN-117)', () => {
    it('fetches page 0 with the default sort on init', () => {
      fixture.detectChanges();
      expect(payoutServiceSpy.getPayoutsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('going to the next page re-fetches with the new page number', () => {
      fixture.detectChanges();
      payoutServiceSpy.getPayoutsPaged.calls.reset();

      component.onPageChange(1);

      expect(payoutServiceSpy.getPayoutsPaged).toHaveBeenCalledWith(1, 25, 'date');
      expect(component.pagedPage).toBe(1);
    });

    it('changing the page size resets to page 0 and re-fetches', () => {
      fixture.detectChanges();
      component.pagedPage = 3;
      payoutServiceSpy.getPayoutsPaged.calls.reset();

      component.onPageSizeChange(50);

      expect(payoutServiceSpy.getPayoutsPaged).toHaveBeenCalledWith(0, 50, 'date');
      expect(component.pagedPage).toBe(0);
    });

    it('useFullList and displayPayouts track active search, not the paged fetch', () => {
      fixture.detectChanges();
      component.pagedPayouts = [pendingPayout];
      component.payouts = [];

      expect(component.useFullList).toBeFalse();
      expect(component.displayPayouts).toEqual([pendingPayout]);

      component.onQueryActive(true);
      component.payouts = [pendingPayout, pendingPayout];
      expect(component.useFullList).toBeTrue();
      expect(component.displayPayouts.length).toBe(2);
    });

    it('clearing an active search goes back to the paged view at page 0', () => {
      fixture.detectChanges();
      component.pagedPage = 2;
      component.onQueryActive(true);
      payoutServiceSpy.getPayoutsPaged.calls.reset();

      component.onQueryActive(false);

      expect(component.pagedPage).toBe(0);
      expect(payoutServiceSpy.getPayoutsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('a successful Stripe payout re-fetches the current page while browsing', () => {
      fixture.detectChanges();
      payoutServiceSpy.getPayoutsPaged.calls.reset();

      actions$.next(payOutViaStripeSuccess({ response: { message: 'Payout sent' } } as any));

      expect(payoutServiceSpy.getPayoutsPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('a successful Stripe payout does not touch the paged fetch while searching', () => {
      fixture.detectChanges();
      component.onQueryActive(true);
      payoutServiceSpy.getPayoutsPaged.calls.reset();

      actions$.next(payOutViaStripeSuccess({ response: { message: 'Payout sent' } } as any));

      expect(payoutServiceSpy.getPayoutsPaged).not.toHaveBeenCalled();
    });

    it('a failed page fetch stores the error message instead of throwing', () => {
      fixture.detectChanges();
      payoutServiceSpy.getPayoutsPaged.and.returnValue(throwError(() => ({ error: { message: 'Paged endpoint exploded' } })));

      component.fetchPagedPayouts();

      expect(component.pagedLoadError).toBe('Paged endpoint exploded');
      expect(component.pagedPayouts).toEqual([]);
    });
  });
});
