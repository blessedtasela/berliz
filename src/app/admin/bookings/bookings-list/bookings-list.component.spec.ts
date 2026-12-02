import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { provideMockStore } from '@ngrx/store/testing';

import { BookingsListComponent } from './bookings-list.component';
import { BookingService } from 'src/app/services/booking.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { selectBookings } from 'src/app/state/booking/booking.selectors';
import { of, throwError } from 'rxjs';

describe('BookingsListComponent', () => {
  let component: BookingsListComponent;
  let fixture: ComponentFixture<BookingsListComponent>;

  beforeEach(() => {
    const bookingServiceSpy = jasmine.createSpyObj('BookingService', ['updateStatus', 'remindPayment']);
    const ngxServiceSpy = jasmine.createSpyObj('NgxUiLoaderService', ['start', 'stop']);
    const snackBarSpy = jasmine.createSpyObj('SnackBarService', ['openSnackBar']);
    const dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);

    TestBed.configureTestingModule({
      declarations: [BookingsListComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        DatePipe,
        provideMockStore({ selectors: [{ selector: selectBookings, value: [] }] }),
        { provide: BookingService, useValue: bookingServiceSpy },
        { provide: NgxUiLoaderService, useValue: ngxServiceSpy },
        { provide: SnackBarService, useValue: snackBarSpy },
        { provide: MatDialog, useValue: dialogSpy }
      ]
    });

    fixture = TestBed.createComponent(BookingsListComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  describe('dataChanged (GN-117)', () => {
    it('emits after a status update succeeds, so a paginated parent can re-fetch its current page', () => {
      fixture.detectChanges();
      const svc = TestBed.inject(BookingService) as jasmine.SpyObj<BookingService>;
      const dialogSpy = TestBed.inject(MatDialog) as jasmine.SpyObj<MatDialog>;
      svc.updateStatus.and.returnValue(of({ message: 'Status updated' }) as any);
      spyOn(component, 'handleEmitEvent'); // unrelated store refresh -- not what this test is about
      const emitSpy = spyOn(component.dataChanged, 'emit');
      const onEmitStatusChange = { subscribe: (cb: () => void) => cb() };
      dialogSpy.open.and.returnValue({ componentInstance: { onEmitStatusChange }, close: () => {} } as any);

      component.updateStatus(3, 'completed');

      expect(emitSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('payment reminder', () => {
    it('is offered only for a confirmed or completed booking that is still unpaid', () => {
      expect(component.canRemind({ paymentStatus: 'UNPAID', status: 'confirmed' } as any)).toBeTrue();
      expect(component.canRemind({ paymentStatus: 'UNPAID', status: 'completed' } as any)).toBeTrue();
      expect(component.canRemind({ paymentStatus: 'UNPAID', status: 'pending' } as any)).toBeFalse();
      expect(component.canRemind({ paymentStatus: 'PAID', status: 'confirmed' } as any)).toBeFalse();
      expect(component.canRemind({ status: 'confirmed' } as any)).toBeFalse();
    });

    it('sends the reminder and confirms it', () => {
      const svc = TestBed.inject(BookingService) as jasmine.SpyObj<BookingService>;
      const snack = TestBed.inject(SnackBarService) as jasmine.SpyObj<SnackBarService>;
      svc.remindPayment.and.returnValue(of({ message: 'Reminder sent' }) as any);
      component.remindPayment({ id: 3, paymentStatus: 'UNPAID', status: 'confirmed' } as any);
      expect(svc.remindPayment).toHaveBeenCalledWith(3);
      expect(snack.openSnackBar).toHaveBeenCalledWith('Reminder sent', '');
    });

    it('does not call the server for a booking that is not owed', () => {
      const svc = TestBed.inject(BookingService) as jasmine.SpyObj<BookingService>;
      component.remindPayment({ id: 3, paymentStatus: 'PAID', status: 'confirmed' } as any);
      expect(svc.remindPayment).not.toHaveBeenCalled();
    });

    it('shows the server message when the reminder is refused', () => {
      const svc = TestBed.inject(BookingService) as jasmine.SpyObj<BookingService>;
      const snack = TestBed.inject(SnackBarService) as jasmine.SpyObj<SnackBarService>;
      svc.remindPayment.and.returnValue(throwError(() => ({ error: { message: 'Nothing to remind' } })));
      component.remindPayment({ id: 3, paymentStatus: 'UNPAID', status: 'confirmed' } as any);
      expect(snack.openSnackBar).toHaveBeenCalledWith('Nothing to remind', 'error');
    });
  });

  // PF-58: an admin needs to hand a specific client a direct review link.
  describe('review link', () => {
    it('is offered only for a completed trainer booking', () => {
      expect(component.canCopyReviewLink({ status: 'completed', trainerName: 'Jane Trainer' } as any)).toBeTrue();
      expect(component.canCopyReviewLink({ status: 'confirmed', trainerName: 'Jane Trainer' } as any)).toBeFalse();
      expect(component.canCopyReviewLink({ status: 'completed', trainerName: null } as any)).toBeFalse();
      expect(component.canCopyReviewLink({ status: 'completed', centerName: 'Big Gym' } as any)).toBeFalse();
    });

    it('copies the exact deep link a client reaches from "Leave a review" on their own booking', async () => {
      const write = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
      const snack = TestBed.inject(SnackBarService) as jasmine.SpyObj<SnackBarService>;

      await component.copyReviewLink({ status: 'completed', trainerName: 'Jane Trainer' } as any);

      expect(write).toHaveBeenCalledWith(jasmine.stringMatching(/\/trainers\/jane-trainer#add-review$/));
      expect(snack.openSnackBar).toHaveBeenCalledWith('Review link copied', '');
    });

    it('does nothing for a booking with no review slot', async () => {
      const write = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
      await component.copyReviewLink({ status: 'confirmed', trainerName: 'Jane Trainer' } as any);
      expect(write).not.toHaveBeenCalled();
    });

    it('falls back to showing the link itself if the clipboard write fails', async () => {
      spyOn(navigator.clipboard, 'writeText').and.rejectWith(new Error('denied'));
      const snack = TestBed.inject(SnackBarService) as jasmine.SpyObj<SnackBarService>;

      await component.copyReviewLink({ status: 'completed', trainerName: 'Jane Trainer' } as any);

      expect(snack.openSnackBar).toHaveBeenCalledWith(jasmine.stringMatching(/\/trainers\/jane-trainer#add-review$/), 'error');
    });
  });
});
