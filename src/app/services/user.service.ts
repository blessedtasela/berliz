import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs/internal/Observable';
import { environment } from 'src/environments/environment';
import { ProfileVisibility, PublicDirectoryEntry, PublicUserProfile, SidebarDisplay, Users } from '../models/users.interface';
import { AuthResponse } from '../models/Auth.interface';
import { ApiResponse, PagedResponse } from '../models/Api.interface';
import { AuthRedirectService } from './auth-redirect.service';
import { EmailNotificationPreferences } from '../state/user-profile/user-profile.actions';
import { logoutUser } from '../state/user/user.actions';

@Injectable({
  providedIn: 'root'
})
export class UserService {
  signUpFormIndex: number = 1;
  url = environment.api;
  partnerFormIndex: number = 0;

  constructor(private httpClient: HttpClient,
    private authRedirect: AuthRedirectService,
    private store: Store) { }

  signup(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.post<ApiResponse<string>>(
      this.url + "/user/signup",
      data
    );
  }

  quickAdd(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.post<ApiResponse<string>>(
      this.url + "/user/quickAdd",
      data,
      {
        headers: new HttpHeaders().set('Content-Type', 'application/json')
      }
    );
  }

  sendActivationToken(email: string): Observable<ApiResponse<string>> {
    return this.httpClient.post<ApiResponse<string>>(
      this.url + `/user/sendActivationToken/${encodeURIComponent((email ?? '').trim())}`,
      null
    );
  }

  login(data: any): Observable<ApiResponse<AuthResponse>> {

    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/user/login",
      data,
      {
        headers: new HttpHeaders()
          .set('Content-Type', 'application/json')
      }
    );

  }

  refreshToken(
    token: any
  ): Observable<ApiResponse<AuthResponse>> {

    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/user/refreshToken",
      token
    );

  }

  /**
   * Verifies a Google ID token (obtained client-side via Google Identity Services)
   * server-side and logs the user in, creating an account on first sign-in. Issues the
   * same JWT pair as {@link login}.
   * @param referredBy optional referring user's id (from a shared ?ref= link) -- only
   *   meaningful the first time this email signs in, when it creates a brand-new account.
   */
  loginWithGoogle(idToken: string, referredBy?: string | number | null): Observable<ApiResponse<AuthResponse>> {
    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/auth/google",
      { token: idToken, ...(referredBy ? { referredBy: String(referredBy) } : {}) },
      {
        headers: new HttpHeaders()
          .set('Content-Type', 'application/json')
      }
    );
  }

  /**
   * Verifies a Facebook user access token (obtained client-side via the Facebook JS
   * SDK) server-side and logs the user in, creating an account on first sign-in.
   * Issues the same JWT pair as {@link login}.
   * @param referredBy optional referring user's id (from a shared ?ref= link) -- only
   *   meaningful the first time this email signs in, when it creates a brand-new account.
   */
  loginWithFacebook(accessToken: string, referredBy?: string | number | null): Observable<ApiResponse<AuthResponse>> {
    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/auth/facebook",
      { token: accessToken, ...(referredBy ? { referredBy: String(referredBy) } : {}) },
      {
        headers: new HttpHeaders()
          .set('Content-Type', 'application/json')
      }
    );
  }

  validateEmail(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/validateEmail",
      data
    );
  }

  updateEmail(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateEmail",
      data
    );
  }

  updateUser(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/update",
      data
    );
  }

  updateSuperUser(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateSuperUser",
      data
    );
  }

  updateBio(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateBio",
      data
    );
  }

  updateProfilePhoto(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateProfilePhoto",
      data
    );
  }

  updateProfilePhotoAdmin(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateProfilePhotoAdmin",
      data
    );
  }

  removePhoto(id: number): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + `/user/removePhoto/${id}`,
      null
    );
  }

  forgotPassword(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.post<ApiResponse<string>>(
      this.url + "/user/forgotPassword",
      data
    );
  }

  resetPassword(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/resetPassword",
      data
    );
  }

  changePassword(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/changePassword",
      data
    );
  }

  activateAccount(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/activateAccount",
      data
    );
  }

  deactivateAccount(): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/deactivateAccount",
      {}
    );
  }

  /** Permanently deletes the signed-in user's account. A refusal (wrong password, upcoming bookings, renewing
   * subscription) comes back as a normal 200 with `data.deleted === false` and the reason in `data.message`. */
  deleteMyAccount(password?: string): Observable<ApiResponse<{ deleted: boolean; message: string }>> {
    return this.httpClient.post<ApiResponse<{ deleted: boolean; message: string }>>(
      this.url + "/account/delete",
      { password: password || undefined }
    );
  }

  updateStatus(id: number): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + `/user/updateUserStatus/${id}`,
      null
    );
  }

  /** PY-32: super admin only -- grants this user a one-time approval to be given a trial despite a HIGH risk band. */
  overrideTrialRisk(id: number): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + `/user/overrideTrialRisk/${id}`,
      null
    );
  }

  /** GN-78: super admin only -- mints a fresh token pair for the target user. See AuthService.startImpersonation for what the caller does with the result. */
  impersonate(id: number): Observable<ApiResponse<AuthResponse>> {
    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + `/user/impersonate/${id}`,
      null
    );
  }

  updateUserRole(data: any): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateRole",
      data
    );
  }

  checkToken(): Observable<ApiResponse<string>> {
    return this.httpClient.get<ApiResponse<string>>(
      this.url + "/user/checkToken"
    );
  }

  getUser(): Observable<ApiResponse<Users>> {
    return this.httpClient.get<ApiResponse<Users>>(
      this.url + "/user/getUser"
    );
  }

  /**
   * Public, unauthenticated. Always resolves for an existing user — a private
   * profile comes back with `isPrivate: true` and the gated fields omitted,
   * not as an error.
   */
  getPublicProfile(id: number): Observable<ApiResponse<PublicUserProfile>> {
    return this.httpClient.get<ApiResponse<PublicUserProfile>>(
      this.url + `/user/getPublicProfile/${id}`
    );
  }

  /** Same as getPublicProfile(id), resolved by username -- what profile pages actually call now that /user/:id routes use it. */
  getPublicProfileByUsername(username: string): Observable<ApiResponse<PublicUserProfile>> {
    return this.httpClient.get<ApiResponse<PublicUserProfile>>(
      this.url + `/user/getPublicProfile/username/${username}`
    );
  }

  /** Authenticated. 3-30 chars, lowercase letters/digits/underscore, must be unique. Applies to the caller only. */
  updateUsername(username: string): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + `/user/updateUsername`,
      { username }
    );
  }

  /** Flips the signed-in user's own profile between "public" and "private". */
  updateProfileVisibility(profileVisibility: ProfileVisibility): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateProfileVisibility",
      { profileVisibility }
    );
  }

  /** Sets the signed-in user's own default sidebar display mode. */
  updateSidebarDisplay(sidebarDisplay: SidebarDisplay): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateSidebarDisplay",
      { sidebarDisplay }
    );
  }

  /** Turns the floating message popup widget on/off for the signed-in user. */
  updateMessagePopupEnabled(enabled: boolean): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateMessagePopupEnabled",
      { messagePopupEnabled: String(enabled) }
    );
  }

  /** Shows or hides the signed-in user's achievements on their public profile (the owner always still sees them). */
  updateShowAchievements(show: boolean): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateShowAchievements",
      { showAchievements: String(show) }
    );
  }

  /** Sets any/all of the signed-in user's email notification category preferences in one call -- only the keys present are changed. */
  updateEmailNotificationPreferences(preferences: EmailNotificationPreferences): Observable<ApiResponse<string>> {
    const body: Record<string, string> = {};
    if (preferences.emailNotifyMessages !== undefined) body['emailNotifyMessages'] = String(preferences.emailNotifyMessages);
    if (preferences.emailNotifyBookings !== undefined) body['emailNotifyBookings'] = String(preferences.emailNotifyBookings);
    if (preferences.emailNotifyAccount !== undefined) body['emailNotifyAccount'] = String(preferences.emailNotifyAccount);
    if (preferences.emailNotifySocial !== undefined) body['emailNotifySocial'] = String(preferences.emailNotifySocial);

    return this.httpClient.put<ApiResponse<string>>(
      this.url + "/user/updateEmailNotificationPreferences",
      body
    );
  }

  /**
   * GN-118: signed-in member directory (backs Connections' "Find people" search, the dashboard
   * members list, and @mention autocomplete) -- requires authentication despite the name, and no
   * longer filters by profileVisibility: "private" hides a profile from the anonymous public web,
   * not from other signed-in members. `search` matches first/last name substring; `role` is an
   * exact (case-insensitive) match. Both optional.
   */
  getPublicDirectory(search?: string | null, role?: string | null): Observable<ApiResponse<PublicDirectoryEntry[]>> {
    let params = new HttpParams();
    if (search) { params = params.set('search', search); }
    if (role) { params = params.set('role', role); }

    return this.httpClient.get<ApiResponse<PublicDirectoryEntry[]>>(
      this.url + "/user/getPublicDirectory",
      { params }
    );
  }

  getAllUsers(): Observable<ApiResponse<Users[]>> {
    return this.httpClient.get<ApiResponse<Users[]>>(
      this.url + "/user/getAllUsers"
    );
  }

  /** GN-117: paginated/sorted counterpart for the admin table's default (no active search) view
   *  -- getAllUsers() stays as the full-table fetch the search box falls back to while a query is
   *  active. `sort` is one of "date" (default), "name", "email", "id"; `dir` ("asc"|"desc")
   *  optionally overrides that field's own default direction. */
  getAllUsersPaged(page: number, size: number, sort?: string, dir?: string): Observable<ApiResponse<PagedResponse<Users>>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (sort) params = params.set('sort', sort);
    if (dir) params = params.set('dir', dir);
    return this.httpClient.get<ApiResponse<PagedResponse<Users>>>(
      this.url + "/user/getAllUsersPaged",
      { params }
    );
  }

  getActiveUsers(): Observable<ApiResponse<Users[]>> {
    return this.httpClient.get<ApiResponse<Users[]>>(
      this.url + "/user/getActiveUsers"
    );
  }

  deleteUser(id: number): Observable<ApiResponse<string>> {
    return this.httpClient.delete<ApiResponse<string>>(
      this.url + `/user/delete/${id}`
    );
  }

  forcePasswordChange(id: number, password: string): Observable<ApiResponse<string>> {
    return this.httpClient.put<ApiResponse<string>>(
      this.url + `/user/forcePasswordChange/${id}`,
      { password }
    );
  }

  setSignupFormIndex(index: number) {
    this.signUpFormIndex = index;
    localStorage.setItem("signUpFormIndex", index.toString());
  }

  removeSignupFormIndex(index: number) {
    this.signUpFormIndex = index;
    localStorage.removeItem("signUpFormIndex");
  }


  clearLogOutLocalStorage() {
    localStorage.removeItem('todaysTodo');
    localStorage.removeItem('token');
    localStorage.removeItem('refresh_token');
  }

  /** GN-49: must reset the NgRx `user` state too, not just localStorage -- otherwise a second
   *  account signing in on the same tab can briefly (or not-so-briefly) show the PREVIOUS
   *  user's name/photo/role in the navbar/sidebar until loadUser()'s response overwrites it. */
  logout(): any {
    this.clearLogOutLocalStorage();
    this.store.dispatch(logoutUser());
    // GN-96: goToLogin() would chain the current page back as a returnUrl (e.g.
    // /login?returnUrl=%2Fhome logging out from Home) -- not useful after an explicit logout.
    this.authRedirect.goToLoginAfterLogout();
  }

  setPartnerFormIndex(index: number) {
    this.partnerFormIndex = index;
    localStorage.setItem("partnerFormIndex", index.toString());
  }

  startRefreshTokenTimer() {
    // 59 minutes = 59 * 60 * 1000 ms
    const refreshInterval = 59 * 60 * 1000;

    setTimeout(() => {
      const refreshToken = localStorage.getItem('refresh_token');
      if (refreshToken) {
        this.refreshToken({ token: refreshToken }).subscribe({
          next: (response: any) => {
            // The backend answers 200 with null tokens when it rejects a refresh, so keep the current ones then.
            const auth = response?.data;
            if (!auth?.accessToken) return;
            localStorage.setItem('token', auth.accessToken);
            if (auth.refreshToken) localStorage.setItem('refresh_token', auth.refreshToken);
          },
          error: (err) => {
            console.error('Token refresh failed:', err);
            // Handle: redirect to login, show modal, etc.
          }
        });
      }
    }, refreshInterval);
  }
}
