import { Component, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Actions } from '@ngrx/effects';
import { Store } from '@ngrx/store';
import { Subscription } from 'rxjs';
import { Users } from 'src/app/models/users.interface';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { UserService } from 'src/app/services/user.service';
import { selectUsers, selectUsersLoading } from 'src/app/state/user/user.selector';
import { loadAllUsers, loadUsersFailure, loadUsersSuccess } from 'src/app/state/user/user.actions';
import { watchLoadError } from 'src/app/shared/load-error/load-error-tracker';
import { AdminSearchField } from 'src/app/shared/admin-search/admin-search-field.interface';
import { genericError } from 'src/validators/form-validators.module';

@Component({
    selector: 'app-user',
    templateUrl: './users.component.html',
    styleUrls: ['./users.component.css'],
    standalone: false
})
export class UsersComponent implements OnDestroy {
  usersData: Users[] = [];
  totalUsers: number = 0;
  usersLength: number = 0;
  searchComponent: string = 'user'
  /** GN-125: true while the search box has a non-blank query, so the list can tell "genuinely empty" apart from "query matched nothing". */
  hasActiveQuery = false;
  /** Why the list couldn't be loaded -- so a failed load never reads as an empty table. */
  loadError: string | null = null;
  /** True until the first load settles (success or failure) -- gates the empty-state message so it can't flash during a fetch. */
  loading = true;
  private loadErrorSub?: Subscription;
  private loadingSub?: Subscription;

  /** ?userId=<id> from search -- passed through to UserListComponent, which opens that user's details modal once it has loaded. */
  deepLinkUserId: number | null = null;

  /** GN-117: real server-side pagination for the default (no search, no deep link) browse view.
   *  `usersData`/`totalUsers` above stay exactly as the full-list search-fallback they were. */
  pagedUsers: Users[] = [];
  pagedTotalElements = 0;
  pagedTotalPages = 0;
  pagedPage = 0;
  pagedPageSize = 25;
  pagedSort = 'date';
  pagedLoading = false;
  pagedLoadError: string | null = null;

  /** True whenever the full unpaginated list (not a single page) must drive the table --
   *  active search, or a `?userId=` deep link that could point at a row outside page 1. */
  get useFullList(): boolean {
    return this.hasActiveQuery || !!this.deepLinkUserId;
  }

  readonly selectUsers = selectUsers;
  readonly userSearchFields: AdminSearchField<Users>[] = [
    { value: 'email', label: 'Email', accessor: u => u.email },
    { value: 'name', label: 'Name', accessor: u => `${u.firstname || ''} ${u.lastname || ''}` },
    { value: 'id', label: 'User id', accessor: u => u.id?.toString() },
    { value: 'role', label: 'Role', accessor: u => u.role },
    { value: 'status', label: 'Status', accessor: u => u.status },
  ];

  constructor(private store: Store,
    private route: ActivatedRoute,
    private actions$: Actions,
    private rxStompService: RxStompService,
    private userService: UserService) {
  }

  retryLoad(): void {
    this.store.dispatch(loadAllUsers());
  }

  retryPagedLoad(): void {
    this.fetchPagedUsers();
  }

  fetchPagedUsers(): void {
    this.pagedLoading = true;
    this.pagedLoadError = null;
    this.userService.getAllUsersPaged(this.pagedPage, this.pagedPageSize, this.pagedSort).subscribe({
      next: (res) => {
        this.pagedLoading = false;
        this.pagedUsers = res.data.content;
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
    this.fetchPagedUsers();
  }

  onPageSizeChange(size: number): void {
    this.pagedPageSize = size;
    this.pagedPage = 0;
    this.fetchPagedUsers();
  }

  /** GN-117: UserListComponent's own edit actions (status/role/email/photo/delete) only
   *  re-sync ITS local copy from the full store -- that doesn't touch our separately-fetched
   *  `pagedUsers` page, so re-fetch the current page here whenever we're the one showing it. */
  onUserListChanged(): void {
    if (!this.useFullList) {
      this.fetchPagedUsers();
    }
  }

  ngOnDestroy(): void {
    this.loadErrorSub?.unsubscribe();
    this.loadingSub?.unsubscribe();
  }

  ngOnInit(): void {
    const raw = this.route.snapshot.queryParamMap.get('userId');
    this.deepLinkUserId = raw ? Number(raw) : null;

    this.loadErrorSub = watchLoadError(this.actions$, loadUsersFailure, [loadAllUsers, loadUsersSuccess], null, m => this.loadError = m);
    this.loadingSub = this.store.select(selectUsersLoading).subscribe(l => this.loading = l);
    this.store.dispatch(loadAllUsers());
    this.handleEmitEvent()
    this.fetchPagedUsers();
    // this.userStateService.allUsersData$.subscribe((cachedData) => {
    //   if (!cachedData) {
    //     this.handleEmitEvent()
    //   } else {
    //     this.usersData = cachedData;
    //     this.totalUsers = cachedData.length
    //     this.usersLength = cachedData.length
    //   }
    // });
    // this.watchActivateAccount()
    // this.watchChangePassword()
    // this.watchUpdateProfilePhoto()
    // this.watchUpdateUser()
    // this.watchUpdateUserBio()
    // this.watchUpdateUserRole()
    // this.watchUpdateUserStatus()
    // this.watchGetUserFromMap()
    // this.watchResetPassword()
    // this.watchDeleteUser()
    // this.watchUpdateUserEmail()
  }

  handleEmitEvent() {
    this.store.select(selectUsers).subscribe((allUsers) => {
      this.usersData = allUsers;
      this.totalUsers = allUsers.length
      this.usersLength = allUsers.length
    });
  }

  handleSearchResults(results: Users[]): void {
    this.usersData = results;
    this.totalUsers = results.length;
  }

  onQueryActive(active: boolean): void {
    const wasActive = this.hasActiveQuery;
    this.hasActiveQuery = active;
    // Search just cleared -- the paged view is about to take back over, so start it fresh at page 0
    // rather than showing whatever page it was last left on, possibly minutes/entities ago.
    if (wasActive && !active && !this.deepLinkUserId) {
      this.pagedPage = 0;
      this.fetchPagedUsers();
    }
  }

  watchGetUserFromMap() {
    this.rxStompService.watch('/topic/getUserFromMap').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchChangePassword() {
    this.rxStompService.watch('/topic/changePassword').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchDeleteUser() {
    this.rxStompService.watch('/topic/deleteUser').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchResetPassword() {
    this.rxStompService.watch('/topic/resetPassword').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchActivateAccount() {
    this.rxStompService.watch('/topic/activateAccount').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchUpdateUserStatus() {
    this.rxStompService.watch('/topic/updateUserStatus').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchUpdateUserRole() {
    this.rxStompService.watch('/topic/updateUserRole').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchUpdateUserBio() {
    this.rxStompService.watch('/topic/updateUserBio').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchUpdateUser() {
    this.rxStompService.watch('/topic/updateUser').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

  watchUpdateUserEmail() {
    this.rxStompService.watch('/topic/updateUserEmail').subscribe((message) => {
      this.handleEmitEvent()
    });
  }


  watchUpdateProfilePhoto() {
    this.rxStompService.watch('/topic/updateProfilePhoto').subscribe((message) => {
      this.handleEmitEvent()
    });
  }

}