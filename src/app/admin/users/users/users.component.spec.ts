import { Actions } from '@ngrx/effects';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { NEVER, of, throwError, Subject } from 'rxjs';

import { loadAllUsers, loadUsersFailure, loadUsersSuccess } from 'src/app/state/user/user.actions';
import { LoadErrorComponent } from 'src/app/shared/load-error/load-error.component';
import { UsersComponent } from './users.component';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { UserService } from 'src/app/services/user.service';
import { selectUsersLoading } from 'src/app/state/user/user.selector';

describe('UsersComponent', () => {
  let component: UsersComponent;
  let fixture: ComponentFixture<UsersComponent>;
  let actions$: Subject<any>;
  let userServiceSpy: jasmine.SpyObj<UserService>;

  beforeEach(() => {
    actions$ = new Subject<any>();
    const rxStompServiceSpy = jasmine.createSpyObj('RxStompService', ['watch']);
    rxStompServiceSpy.watch.and.returnValue(NEVER);
    userServiceSpy = jasmine.createSpyObj('UserService', ['getAllUsersPaged']);
    userServiceSpy.getAllUsersPaged.and.returnValue(of({
      data: { content: [], page: 0, size: 25, totalElements: 0, totalPages: 0 },
      success: true, message: '', statusCode: 200
    }));

    TestBed.configureTestingModule({
      imports: [LoadErrorComponent, RouterTestingModule],
      declarations: [UsersComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: Actions, useValue: actions$ },
        provideMockStore(),
        { provide: RxStompService, useValue: rxStompServiceSpy },
        { provide: UserService, useValue: userServiceSpy }
      ]
    });
    fixture = TestBed.createComponent(UsersComponent);
    component = fixture.componentInstance;
    TestBed.inject(MockStore).overrideSelector(selectUsersLoading, false);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('when the users cannot be loaded', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('shows a retryable error instead of an empty table', () => {
      actions$.next(loadUsersFailure({ error: 'Server exploded' }));
      fixture.detectChanges();

      expect(el().textContent).toContain("Couldn't load users");
      expect(el().textContent).toContain('Server exploded');
      expect(/<app-(?!page-)[a-z-]+-(header|list)\b/.test(el().innerHTML)).toBeFalse();
    });

    it('retrying loads them again, and a success brings the table back', () => {
      actions$.next(loadUsersFailure({ error: 'Server exploded' }));
      fixture.detectChanges();
      const dispatch = spyOn(TestBed.inject(MockStore), 'dispatch');

      (el().querySelector('app-load-error button') as HTMLButtonElement).click();
      expect(dispatch).toHaveBeenCalledWith(loadAllUsers());

      actions$.next(loadUsersSuccess({ response: [] } as any));
      fixture.detectChanges();
      expect(el().querySelector('app-load-error')).toBeNull();
      expect(/<app-[a-z-]+-header\b/.test(el().innerHTML)).toBeTrue();
    });

    it('shows the table (not an error) when nothing failed', () => {
      expect(el().querySelector('app-load-error')).toBeNull();
      expect(/<app-[a-z-]+-header\b/.test(el().innerHTML)).toBeTrue();
    });
  });

  /** GN-73: this page used to go straight from blank to "49 cards" with no loading indicator at all. */
  describe('while the list is still loading (GN-73)', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('shows a spinner, not the table or the empty/error state', () => {
      TestBed.inject(MockStore).overrideSelector(selectUsersLoading, true);
      TestBed.inject(MockStore).refreshState();
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="users-loading"]')).toBeTruthy();
      expect(el().querySelector('app-user-header')).toBeNull();
      expect(el().querySelector('app-load-error')).toBeNull();
    });

    it('hides the spinner once loading resolves', () => {
      TestBed.inject(MockStore).overrideSelector(selectUsersLoading, true);
      TestBed.inject(MockStore).refreshState();
      fixture.detectChanges();

      actions$.next(loadUsersSuccess({ response: [] } as any));
      TestBed.inject(MockStore).overrideSelector(selectUsersLoading, false);
      TestBed.inject(MockStore).refreshState();
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="users-loading"]')).toBeNull();
    });
  });

  /** GN-117: real server-side pagination for the default (no search, no deep link) browse view. */
  describe('paginated browse view (GN-117)', () => {
    const el = () => fixture.nativeElement as HTMLElement;

    it('fetches page 0 with the default sort on init, and shows the pager', () => {
      expect(userServiceSpy.getAllUsersPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('going to the next page re-fetches with the new page number', () => {
      userServiceSpy.getAllUsersPaged.calls.reset();
      component.onPageChange(1);
      fixture.detectChanges();

      expect(userServiceSpy.getAllUsersPaged).toHaveBeenCalledWith(1, 25, 'date');
      expect(component.pagedPage).toBe(1);
    });

    it('changing the page size resets to page 0 and re-fetches', () => {
      component.pagedPage = 3;
      userServiceSpy.getAllUsersPaged.calls.reset();
      component.onPageSizeChange(50);
      fixture.detectChanges();

      expect(userServiceSpy.getAllUsersPaged).toHaveBeenCalledWith(0, 50, 'date');
      expect(component.pagedPage).toBe(0);
    });

    it('a failed page fetch shows a retryable error instead of an empty table', () => {
      userServiceSpy.getAllUsersPaged.and.returnValue(throwError(() => ({ error: { message: 'Paged endpoint exploded' } })));
      component.fetchPagedUsers();
      fixture.detectChanges();

      expect(el().textContent).toContain('Paged endpoint exploded');
      expect(el().querySelector('app-user-header')).toBeNull();
    });

    it('an active search shows the full list instead, with no pager', () => {
      component.onQueryActive(true);
      fixture.detectChanges();

      expect(el().querySelector('app-admin-pagination')).toBeNull();
    });

    it('clearing an active search goes back to the paged view at page 0', () => {
      component.pagedPage = 2;
      component.onQueryActive(true);
      userServiceSpy.getAllUsersPaged.calls.reset();

      component.onQueryActive(false);
      fixture.detectChanges();

      expect(component.pagedPage).toBe(0);
      expect(userServiceSpy.getAllUsersPaged).toHaveBeenCalledWith(0, 25, 'date');
      expect(el().querySelector('app-admin-pagination')).toBeTruthy();
    });

    it('does not re-fetch just because queryActive(false) fires on initial mount', () => {
      userServiceSpy.getAllUsersPaged.calls.reset();
      component.onQueryActive(false);
      expect(userServiceSpy.getAllUsersPaged).not.toHaveBeenCalled();
    });

    it('an edit from the user list re-fetches the current page while browsing', () => {
      userServiceSpy.getAllUsersPaged.calls.reset();
      component.onUserListChanged();
      expect(userServiceSpy.getAllUsersPaged).toHaveBeenCalledWith(0, 25, 'date');
    });

    it('an edit from the user list does not touch the paged fetch while searching', () => {
      component.onQueryActive(true);
      userServiceSpy.getAllUsersPaged.calls.reset();
      component.onUserListChanged();
      expect(userServiceSpy.getAllUsersPaged).not.toHaveBeenCalled();
    });

    it('a ?userId= deep link uses the full list, bypassing pagination entirely', () => {
      component.deepLinkUserId = 42;
      fixture.detectChanges();

      expect(component.useFullList).toBeTrue();
      expect(el().querySelector('app-admin-pagination')).toBeNull();
    });
  });
});
