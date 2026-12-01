import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs/internal/Observable';
import { environment } from 'src/environments/environment';
import { ProfileVisibility, PublicDirectoryEntry, PublicUserProfile, SidebarDisplay, Users } from '../models/users.interface';
import { AuthResponse } from '../models/Auth.interface';
import { ApiResponse } from '../models/Api.interface';
import { AuthRedirectService } from './auth-redirect.service';
import { AuthService } from './auth.service';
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
    private authService: AuthService,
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

  /**
   * @param mobileRedirect set only when this page is the mobile app's in-app-browser hand-off
   *   (LoginFormComponent) -- tells the backend to keep returning the raw tokens in the body
   *   (AuthCookieUtil#shouldUseCookies) instead of HttpOnly cookies, which would never reach
   *   the native app.
   */
  login(data: any, mobileRedirect?: string | null): Observable<ApiResponse<AuthResponse>> {

    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/user/login",
      mobileRedirect ? { ...data, mobileRedirect } : data,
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
  loginWithGoogle(idToken: string, referredBy?: string | number | null, mobileRedirect?: string | null): Observable<ApiResponse<AuthResponse>> {
    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/auth/google",
      { token: idToken, ...(referredBy ? { referredBy: String(referredBy) } : {}), ...(mobileRedirect ? { mobileRedirect } : {}) },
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
  loginWithFacebook(accessToken: string, referredBy?: string | number | null, mobileRedirect?: string | null): Observable<ApiResponse<AuthResponse>> {
    return this.httpClient.post<ApiResponse<AuthResponse>>(
      this.url + "/auth/facebook",
      { token: accessToken, ...(referredBy ? { referredBy: String(referredBy) } : {}), ...(mobileRedirect ? { mobileRedirect } : {}) },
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

  /** See UserRest#stopImpersonation -- restores the real admin's own HttpOnly cookies server-side. */
  stopImpersonation(): Observable<ApiResponse<string>> {
    return this.httpClient.post<ApiResponse<string>>(
      this.url + `/user/stopImpersonation`,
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
   * Public, unauthenticated member directory. Only users with profileVisibility
   * "public" are ever returned. `search` matches first/last name substring;
   * `role` is an exact (case-insensitive) match. Both optional.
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
    this.authService.clearTokens();
  }

  /** GN-49: must reset the NgRx `user` state too, not just the cached session profile --
   *  otherwise a second account signing in on the same tab can briefly (or not-so-briefly)
   *  show the PREVIOUS user's name/photo/role in the navbar/sidebar until loadUser()'s response
   *  overwrites it. Also tells the server to end the session (security hardening, Dec 2026):
   *  the real credential is an HttpOnly cookie now, which only the server can clear -- best
   *  effort, since an unreachable backend must never trap someone in a "logged in" UI. */
  logout(): any {
    this.httpClient.post(this.url + '/user/logout', {}).subscribe({ error: () => { /* best effort */ } });
    this.clearLogOutLocalStorage();
    this.store.dispatch(logoutUser());
    this.authRedirect.goToLogin();
  }

  setPartnerFormIndex(index: number) {
    this.partnerFormIndex = index;
    localStorage.setItem("partnerFormIndex", index.toString());
  }

  startRefreshTokenTimer() {
    // 59 minutes = 59 * 60 * 1000 ms
    const refreshInterval = 59 * 60 * 1000;

    setTimeout(() => {
      if (this.authService.hasSession()) {
        this.refreshToken({}).subscribe({
          next: (response: any) => {
            // The backend answers 200 with success:false (and no user) when it rejects a
            // refresh, so keep the current cached profile then -- same tolerance as before.
            if (!response?.success) return;
            this.authService.cacheSession(response?.data?.user);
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
