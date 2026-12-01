import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { Subject, merge, takeUntil } from 'rxjs';
import { City, Country, State } from 'src/app/models/Location.interface';
import { Users } from 'src/app/models/users.interface';
import { CountryService } from 'src/app/services/country.service';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { UserService } from 'src/app/services/user.service';
import { AuthService } from 'src/app/services/auth.service';
import { DeleteAccountDialogComponent } from 'src/app/shared/delete-account-dialog/delete-account-dialog.component';
import { PromptModalComponent } from 'src/app/shared/prompt-modal/prompt-modal.component';
import { UpdateEmailModalComponent } from 'src/app/shared/update-email-modal/update-email-modal.component';
import { emailExtensionValidator, genericError } from 'src/validators/form-validators.module';

import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import { loadUser, refreshUser } from 'src/app/state/user/user.actions';
import { ApiResponse } from 'src/app/models/Api.interface';
import { selectUser } from 'src/app/state/user/user.selector';
import { ProfileVisibility, SidebarDisplay } from 'src/app/models/users.interface';
import {
  updateProfileVisibility,
  updateProfileVisibilityFailure,
  updateProfileVisibilitySuccess,
  updateSidebarDisplayFailure,
  updateSidebarDisplaySuccess,
  updateMessagePopupEnabled,
  updateMessagePopupEnabledFailure,
  updateMessagePopupEnabledSuccess,
  updateEmailNotificationPreferences,
  updateEmailNotificationPreferencesFailure,
  updateEmailNotificationPreferencesSuccess,
  EmailNotificationPreferences,
} from 'src/app/state/user-profile/user-profile.actions';
import { selectSavingVisibility, selectSavingSidebarDisplay, selectSavingMessagePopupEnabled, selectSavingEmailNotificationPreferences } from 'src/app/state/user-profile/user-profile.selector';
import { SidebarStateService } from 'src/app/services/sidebar-state.service';
import { BrowserNotificationService, NotificationCategory } from 'src/app/services/browser-notification.service';
import { BlockService } from 'src/app/services/block.service';
import { BlockedUser } from 'src/app/models/block.model';
import { NavControlsService, NavControlsStyle, NavControlsAppearance } from 'src/app/services/nav-controls.service';
import { NavbarStyleService, NavbarStyle } from 'src/app/services/navbar-style.service';
import { ThemeService, ThemeMode } from 'src/app/services/theme.service';
import { TodaysTodoPromptService, TodaysTodoPromptFrequency } from 'src/app/services/todays-todo-prompt.service';
import { WhatsNewService } from 'src/app/services/whats-new.service';
import { WebAuthnService } from 'src/app/services/webauthn.service';
import { WebAuthnCredentialResponse } from 'src/app/models/webauthn.interface';
import { memoizePhotoUriByKey } from 'src/app/shared/photo-lightbox/photo-data-uri';

@Component({
    selector: 'app-user-profile-settings',
    templateUrl: './user-profile-settings.component.html',
    styleUrls: ['./user-profile-settings.component.css'],
    standalone: false
})
export class UserProfileSettingsComponent implements OnInit, OnDestroy {

  user!: Users;
  updateUserForm!: FormGroup;
  responseMessage: any;
  invalidForm = false;
  originalValue: any;
  /** Inline save failure for the main profile form (shown just above its Save button). */
  submitError: string | null = null;
  /** Inline save failures for the individual preference cards. */
  visibilityError: string | null = null;
  sidebarError: string | null = null;
  messagePopupError: string | null = null;
  emailPreferencesError: string | null = null;
  passkeyError: string | null = null;

  countries: Country[] = [];
  states: State[] = [];
  cities: City[] = [];

  selectedCountryIso2 = '';
  selectedStateIso2 = '';

  // ── Public profile visibility ───────────────────────────────────────────
  /** Value on the user record from /user/getUser. Private until proven otherwise. */
  private serverVisibility: ProfileVisibility = 'private';
  /** Set once the user flips the toggle in this session; takes precedence. */
  private localVisibility: ProfileVisibility | null = null;
  savingVisibility = false;

  // ── Achievements on the public profile ──────────────────────────────────
  /** Null until the user flips the switch, then the value just saved; otherwise the server's value wins. */
  private localShowAchievements: boolean | null = null;
  private serverShowAchievements = true;
  savingShowAchievements = false;

  // ── Sidebar display preference ──────────────────────────────────────────
  savingSidebarDisplay = false;

  // ── Message popup preference ────────────────────────────────────────────
  /** Value on the user record from /user/getUser. On until proven otherwise. */
  private serverMessagePopupEnabled = true;
  /** Set once the user flips the toggle in this session; takes precedence. */
  private localMessagePopupEnabled: boolean | null = null;
  savingMessagePopupEnabled = false;

  // ── Email notification preferences ──────────────────────────────────────
  /** Values on the user record from /user/getUser. On until proven otherwise -- except social, which is opt-in and off until proven otherwise. */
  private serverEmailNotifyMessages = true;
  private serverEmailNotifyBookings = true;
  private serverEmailNotifyAccount = true;
  private serverEmailNotifySocial = false;
  /** Keys the user has flipped in this session; take precedence per-key. */
  private localEmailNotificationPreferences: EmailNotificationPreferences = {};
  savingEmailNotificationPreferences = false;

  // ── Username ─────────────────────────────────────────────────────────────
  usernameDraft = '';
  savingUsername = false;
  usernameError: string | null = null;
  private readonly USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;

  // ── Blocked users ────────────────────────────────────────────────────────
  blockedUsers: BlockedUser[] = [];

  private readonly _blockedUri = memoizePhotoUriByKey();
  blockedPhotoSrc(b: BlockedUser): string | null {
    return this._blockedUri(b.blockedUserId, b.blockedUserPhoto);
  }
  loadingBlockedUsers = false;

  private destroy$ = new Subject<void>();

  constructor(
    private store: Store,
    private actions$: Actions,
    private userService: UserService,
    private authService: AuthService,
    private countryService: CountryService,
    private ngxService: NgxUiLoaderService,
    private snackBarService: SnackBarService,
    private formBuilder: FormBuilder,
    private dialog: MatDialog,
    private router: Router,
    public sidebarState: SidebarStateService,
    private browserNotifications: BrowserNotificationService,
    private blockService: BlockService,
    private navControls: NavControlsService,
    public whatsNew: WhatsNewService,
    private navbarStyleService: NavbarStyleService,
    private themeService: ThemeService,
    private todaysTodoPromptService: TodaysTodoPromptService,
    public webAuthnService: WebAuthnService,
  ) { }

  ngOnInit(): void {
    // Load user initially
    this.store.dispatch(loadUser());
    this.loadBlockedUsers();
    this.loadPasskeys();

    // Subscribe to user state
    this.store.select(selectUser)
      .pipe(takeUntil(this.destroy$))
      .subscribe(user => {
        if (user) {
          this.user = user;
          this.serverVisibility = user.profileVisibility === 'public' ? 'public' : 'private';
          this.serverShowAchievements = user.showAchievements !== false;
          this.localShowAchievements = null;
          this.serverMessagePopupEnabled = user.messagePopupEnabled !== false;
          this.serverEmailNotifyMessages = user.emailNotifyMessages !== false;
          this.serverEmailNotifyBookings = user.emailNotifyBookings !== false;
          this.serverEmailNotifyAccount = user.emailNotifyAccount !== false;
          this.serverEmailNotifySocial = user.emailNotifySocial === true;
          // Only seed the draft the first time (or if the field was empty) --
          // don't clobber whatever the user is mid-typing on a later refreshUser().
          if (!this.usernameDraft) this.usernameDraft = user.username ?? '';
          this.initOrPatchForm();
          this.originalValue = structuredClone(user);
          this.updateUserForm.patchValue(user);
        }
      });

    // Load countries
    this.getCountriesData();

    // Profile visibility — in-flight flag plus success/failure feedback.
    this.store.select(selectSavingVisibility)
      .pipe(takeUntil(this.destroy$))
      .subscribe(saving => this.savingVisibility = saving);

    this.actions$
      .pipe(ofType(updateProfileVisibilitySuccess), takeUntil(this.destroy$))
      .subscribe(({ response, profileVisibility }) => {
        this.localVisibility = profileVisibility;
        this.visibilityError = null;
        this.snackBarService.openSnackBar(
          response?.message || (profileVisibility === 'public'
            ? 'Your profile is now public'
            : 'Your profile is now private'),
          ''
        );
        // Keep /user/getUser in sync so a reload doesn't show the old value.
        this.store.dispatch(refreshUser());
      });

    this.actions$
      .pipe(ofType(updateProfileVisibilityFailure), takeUntil(this.destroy$))
      .subscribe(({ error }) => this.visibilityError = error || genericError);

    // Sidebar display — in-flight flag plus success/failure feedback.
    this.store.select(selectSavingSidebarDisplay)
      .pipe(takeUntil(this.destroy$))
      .subscribe(saving => this.savingSidebarDisplay = saving);

    this.actions$
      .pipe(ofType(updateSidebarDisplaySuccess), takeUntil(this.destroy$))
      .subscribe(({ response, sidebarDisplay }) => {
        this.sidebarError = null;
        this.snackBarService.openSnackBar(
          response?.message || `Sidebar display set to ${sidebarDisplay}`,
          ''
        );
        // Keep /user/getUser in sync so a reload doesn't show the old value.
        this.store.dispatch(refreshUser());
      });

    this.actions$
      .pipe(ofType(updateSidebarDisplayFailure), takeUntil(this.destroy$))
      .subscribe(({ error }) => this.sidebarError = error || genericError);

    // Message popup — in-flight flag plus success/failure feedback.
    this.store.select(selectSavingMessagePopupEnabled)
      .pipe(takeUntil(this.destroy$))
      .subscribe(saving => this.savingMessagePopupEnabled = saving);

    this.actions$
      .pipe(ofType(updateMessagePopupEnabledSuccess), takeUntil(this.destroy$))
      .subscribe(({ response, messagePopupEnabled }) => {
        this.localMessagePopupEnabled = messagePopupEnabled;
        this.messagePopupError = null;
        this.snackBarService.openSnackBar(
          response?.message || (messagePopupEnabled
            ? 'Message popup turned on'
            : 'Message popup turned off'),
          ''
        );
        // Keep /user/getUser in sync so a reload doesn't show the old value.
        this.store.dispatch(refreshUser());
      });

    this.actions$
      .pipe(ofType(updateMessagePopupEnabledFailure), takeUntil(this.destroy$))
      .subscribe(({ error }) => this.messagePopupError = error || genericError);

    // Email notification preferences — in-flight flag plus success/failure feedback.
    this.store.select(selectSavingEmailNotificationPreferences)
      .pipe(takeUntil(this.destroy$))
      .subscribe(saving => this.savingEmailNotificationPreferences = saving);

    this.actions$
      .pipe(ofType(updateEmailNotificationPreferencesSuccess), takeUntil(this.destroy$))
      .subscribe(({ response, preferences }) => {
        this.localEmailNotificationPreferences = { ...this.localEmailNotificationPreferences, ...preferences };
        this.emailPreferencesError = null;
        this.snackBarService.openSnackBar(response?.message || 'Email notification preferences updated', '');
        // Keep /user/getUser in sync so a reload doesn't show the old value.
        this.store.dispatch(refreshUser());
      });

    this.actions$
      .pipe(ofType(updateEmailNotificationPreferencesFailure), takeUntil(this.destroy$))
      .subscribe(({ error }) => this.emailPreferencesError = error || genericError);
  }

  // -------------------------
  // PROFILE VISIBILITY
  // -------------------------

  /** Locally-chosen value wins over whatever the last /user/getUser returned. */
  get profileVisibility(): ProfileVisibility {
    return this.localVisibility ?? this.serverVisibility;
  }

  get isProfilePublic(): boolean {
    return this.profileVisibility === 'public';
  }

  /** Link to the page other people would see. */
  get publicProfileLink(): string | null {
    if (this.user?.username) return `/user/${this.user.username}`;
    return this.user?.id ? `/user/${this.user.id}` : null;
  }

  get showAchievements(): boolean {
    return this.localShowAchievements ?? this.serverShowAchievements;
  }

  toggleShowAchievements(): void {
    if (this.savingShowAchievements) return;

    const next = !this.showAchievements;
    this.savingShowAchievements = true;
    this.userService.updateShowAchievements(next)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: res => {
          this.savingShowAchievements = false;
          this.localShowAchievements = next;
          this.snackBarService.openSnackBar(res?.data || res?.message || 'Saved.', '');
          this.store.dispatch(refreshUser());
        },
        error: err => {
          this.savingShowAchievements = false;
          this.snackBarService.openSnackBar(err?.error?.message || genericError, 'error');
        },
      });
  }

  toggleProfileVisibility(): void {
    if (this.savingVisibility) return;

    const next: ProfileVisibility = this.isProfilePublic ? 'private' : 'public';
    this.store.dispatch(updateProfileVisibility({ profileVisibility: next }));
  }

  // -------------------------
  // SIDEBAR DISPLAY
  // -------------------------

  /** Always the live, authoritative mode — same value the sidebar itself is showing right now. */
  get sidebarDisplay(): SidebarDisplay {
    return this.sidebarState.currentMode;
  }

  setSidebarDisplay(display: SidebarDisplay): void {
    if (this.savingSidebarDisplay || display === this.sidebarDisplay) return;

    // SidebarStateService.setMode() now both applies it live AND persists it as
    // the new preference (any manual toggle does) — no separate dispatch needed
    // here, it would just be a duplicate save.
    this.sidebarState.setMode(display);
  }

  // -------------------------
  // MESSAGE POPUP
  // -------------------------

  /** Locally-chosen value wins over whatever the last /user/getUser returned. */
  get messagePopupEnabled(): boolean {
    return this.localMessagePopupEnabled ?? this.serverMessagePopupEnabled;
  }

  toggleMessagePopupEnabled(): void {
    if (this.savingMessagePopupEnabled) return;

    this.store.dispatch(updateMessagePopupEnabled({ messagePopupEnabled: !this.messagePopupEnabled }));
  }

  // -------------------------
  // EMAIL NOTIFICATION PREFERENCES
  // -------------------------

  get emailNotifyMessages(): boolean {
    return this.localEmailNotificationPreferences.emailNotifyMessages ?? this.serverEmailNotifyMessages;
  }

  get emailNotifyBookings(): boolean {
    return this.localEmailNotificationPreferences.emailNotifyBookings ?? this.serverEmailNotifyBookings;
  }

  get emailNotifyAccount(): boolean {
    return this.localEmailNotificationPreferences.emailNotifyAccount ?? this.serverEmailNotifyAccount;
  }

  get emailNotifySocial(): boolean {
    return this.localEmailNotificationPreferences.emailNotifySocial ?? this.serverEmailNotifySocial;
  }

  get allEmailNotificationsEnabled(): boolean {
    return this.emailNotifyMessages && this.emailNotifyBookings && this.emailNotifyAccount && this.emailNotifySocial;
  }

  toggleEmailNotifyMessages(): void {
    if (this.savingEmailNotificationPreferences) return;
    this.store.dispatch(updateEmailNotificationPreferences({ preferences: { emailNotifyMessages: !this.emailNotifyMessages } }));
  }

  toggleEmailNotifyBookings(): void {
    if (this.savingEmailNotificationPreferences) return;
    this.store.dispatch(updateEmailNotificationPreferences({ preferences: { emailNotifyBookings: !this.emailNotifyBookings } }));
  }

  toggleEmailNotifyAccount(): void {
    if (this.savingEmailNotificationPreferences) return;
    this.store.dispatch(updateEmailNotificationPreferences({ preferences: { emailNotifyAccount: !this.emailNotifyAccount } }));
  }

  toggleEmailNotifySocial(): void {
    if (this.savingEmailNotificationPreferences) return;
    this.store.dispatch(updateEmailNotificationPreferences({ preferences: { emailNotifySocial: !this.emailNotifySocial } }));
  }

  /** One-tap shortcut: turn every email notification category on, or off, at once. */
  setAllEmailNotifications(enabled: boolean): void {
    if (this.savingEmailNotificationPreferences) return;
    this.store.dispatch(updateEmailNotificationPreferences({
      preferences: { emailNotifyMessages: enabled, emailNotifyBookings: enabled, emailNotifyAccount: enabled, emailNotifySocial: enabled }
    }));
  }

  // -------------------------
  // USERNAME
  // -------------------------

  get usernameChanged(): boolean {
    return this.usernameDraft.trim().toLowerCase() !== (this.user?.username ?? '');
  }

  /** Same shape the backend enforces (UserServiceImplement.USERNAME_PATTERN) -- checked client-side just to fail fast, the server is still the real authority. */
  get usernameFormatValid(): boolean {
    return this.USERNAME_PATTERN.test(this.usernameDraft.trim().toLowerCase());
  }

  saveUsername(): void {
    if (this.savingUsername || !this.usernameChanged) return;

    const candidate = this.usernameDraft.trim().toLowerCase();
    this.usernameDraft = candidate;
    if (!this.usernameFormatValid) {
      this.usernameError = 'Username must be 3-30 characters: lowercase letters, numbers, and underscores only';
      return;
    }

    this.usernameError = null;
    this.savingUsername = true;
    this.userService.updateUsername(candidate)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: res => {
          this.savingUsername = false;
          this.user = { ...this.user, username: candidate };
          this.snackBarService.openSnackBar(res.data || `Username changed to @${candidate}`, '');
          this.store.dispatch(refreshUser());
        },
        error: err => {
          this.savingUsername = false;
          // Taken / disallowed-word / bad-format rejections all come back as a
          // real 400 with the message in the body (GlobalExceptionHandler).
          this.usernameError = err.error?.message || genericError;
        },
      });
  }

  // -------------------------
  // BLOCKED USERS
  // -------------------------

  loadBlockedUsers(): void {
    this.loadingBlockedUsers = true;
    this.blockService.getBlockedUsers()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: res => {
          this.loadingBlockedUsers = false;
          this.blockedUsers = res.data ?? [];
        },
        error: () => this.loadingBlockedUsers = false,
      });
  }

  unblock(user: BlockedUser): void {
    this.blockService.unblockUser(user.blockedUserId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.blockedUsers = this.blockedUsers.filter(b => b.blockedUserId !== user.blockedUserId);
          this.snackBarService.openSnackBar(`Unblocked ${user.blockedUserName}`, '');
        },
        error: () => this.snackBarService.openSnackBar(`Could not unblock ${user.blockedUserName}`, 'error'),
      });
  }

  // ═══════════ BROWSER NOTIFICATIONS ═══════════
  // Per-device (localStorage), not synced across devices — see
  // BrowserNotificationService for why, and which categories actually have
  // a live event to fire on today.

  get browserNotificationsSupported(): boolean {
    return this.browserNotifications.supported;
  }

  get browserNotificationPermission(): NotificationPermission | 'unsupported' {
    return this.browserNotifications.permission;
  }

  get browserNotificationsEnabled(): boolean {
    return this.browserNotifications.masterEnabled;
  }

  isNotificationCategoryEnabled(category: NotificationCategory): boolean {
    return this.browserNotifications.isCategoryEnabled(category);
  }

  // ═══════════ PASSKEYS ═══════════

  passkeys: WebAuthnCredentialResponse[] = [];
  passkeysLoading = false;
  addingPasskey = false;
  removingPasskeyId: number | null = null;

  loadPasskeys(): void {
    this.passkeysLoading = true;
    this.webAuthnService.getMyCredentials()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => { this.passkeys = res?.data ?? []; this.passkeysLoading = false; },
        error: () => { this.passkeys = []; this.passkeysLoading = false; },
      });
  }

  addPasskey(): void {
    this.passkeyError = null;
    this.addingPasskey = true;
    const label = this.guessDeviceLabel();
    this.webAuthnService.registerPasskey(label)
      .then(() => {
        this.addingPasskey = false;
        this.snackBarService.openSnackBar('Passkey added', '');
        this.loadPasskeys();
      })
      .catch(err => {
        this.addingPasskey = false;
        if (err?.name === 'NotAllowedError') return; // user cancelled — not an error worth a toast
        this.passkeyError = err?.message || 'Could not add this passkey.';
      });
  }

  removePasskey(credential: WebAuthnCredentialResponse): void {
    if (this.removingPasskeyId) return;
    this.passkeyError = null;
    this.removingPasskeyId = credential.id;
    this.webAuthnService.deleteCredential(credential.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: () => {
          this.removingPasskeyId = null;
          this.passkeys = this.passkeys.filter(p => p.id !== credential.id);
          this.snackBarService.openSnackBar('Passkey removed', '');
        },
        error: (err) => {
          this.removingPasskeyId = null;
          this.passkeyError = err?.error?.message || 'Could not remove this passkey.';
        },
      });
  }

  /** A rough, best-effort device name so a user with several passkeys can tell them apart without typing one themselves. */
  private guessDeviceLabel(): string {
    const ua = navigator.userAgent;
    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Macintosh/.test(ua)) return 'Mac';
    if (/Android/.test(ua)) return 'Android device';
    if (/Windows/.test(ua)) return 'Windows device';
    return 'Passkey';
  }

  // ═══════════ NAVBAR APPEARANCE ═══════════
  // Per-device (localStorage) — see NavbarStyleService.

  get navbarStyle(): NavbarStyle {
    return this.navbarStyleService.style;
  }

  setNavbarStyle(style: NavbarStyle): void {
    this.navbarStyleService.setStyle(style);
  }

  // ═══════════ APPEARANCE (LIGHT / DARK / SYSTEM) ═══════════
  // Per-device (localStorage) — see ThemeService. Only affects the
  // dashboard chrome + whatever pages have been converted to dark: variants
  // so far — the public marketing site stays permanently dark by design,
  // same as before this setting existed.

  get themeMode(): ThemeMode {
    return this.themeService.mode;
  }

  setThemeMode(mode: ThemeMode): void {
    this.themeService.setMode(mode);
    this.whatsNew.markSeen('theme-settings');
  }

  // ═══════════ DAILY PLANNING PROMPT ═══════════
  // Per-device (localStorage) — see TodaysTodoPromptService. Controls the
  // "what are you doing today" popup DashboardMainComponent shows.

  get todaysTodoPromptFrequency(): TodaysTodoPromptFrequency {
    return this.todaysTodoPromptService.frequency;
  }

  setTodaysTodoPromptFrequency(frequency: TodaysTodoPromptFrequency): void {
    this.todaysTodoPromptService.setFrequency(frequency);
  }

  // ═══════════ IN-APP NAVIGATION ═══════════
  // Per-device (localStorage) — see NavControlsService.

  get navControlsStyle(): NavControlsStyle {
    return this.navControls.style;
  }

  setNavControlsStyle(style: NavControlsStyle): void {
    this.navControls.setStyle(style);
    // Marked seen on interaction rather than on page load — Settings is a
    // long page with many unrelated sections, so simply landing here isn't
    // good evidence the user actually noticed this one.
    this.whatsNew.markSeen('nav-controls-settings');
  }

  get navControlsHasCustomPosition(): boolean {
    return this.navControls.hasCustomPosition;
  }

  resetNavControlsPosition(): void {
    this.navControls.resetPosition();
    this.snackBarService.openSnackBar('Position reset — it\'ll reappear centered at the bottom.', '');
  }

  get navControlsAppearance(): NavControlsAppearance {
    return this.navControls.appearance;
  }

  setNavControlsAppearance(appearance: NavControlsAppearance): void {
    this.navControls.setAppearance(appearance);
  }

  async toggleBrowserNotifications(): Promise<void> {
    if (!this.browserNotificationsEnabled) {
      const permission = await this.browserNotifications.requestPermission();
      if (permission !== 'granted') {
        if (permission === 'denied') {
          this.snackBarService.openSnackBar(
            'Notifications are blocked for this site in your browser settings — enable them there first.', 'error'
          );
        }
        return;
      }
    }
    this.browserNotifications.setMasterEnabled(!this.browserNotificationsEnabled);
  }

  toggleNotificationCategory(category: NotificationCategory): void {
    this.browserNotifications.setCategoryEnabled(category, !this.isNotificationCategoryEnabled(category));
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // -------------------------
  // FORM INIT / PATCH
  // -------------------------
  private initOrPatchForm() {
    if (!this.updateUserForm) {
      // PF-52: phone/location/address/bio are the same fields the reduced-friction sign-up
      // already made optional (deferred to the onboarding checklist's "complete your profile"
      // step) -- but this form still required all of them. A quick-signup account with none of
      // them filled in had a permanently invalid form no matter what it actually changed, so
      // Save stayed disabled and nothing it typed into firstname/lastname/dob/bio could ever
      // save. Only the fields the signup flow itself treats as mandatory stay required here.
      this.updateUserForm = this.formBuilder.group({
        id: [this.user.id],
        firstname: [this.user.firstname, [Validators.required, Validators.minLength(2)]],
        lastname: [this.user.lastname, [Validators.required, Validators.minLength(2)]],
        phone: [this.user.phone, [Validators.minLength(9)]],
        postalCode: [this.user.postalCode, [Validators.minLength(5)]],
        dob: [this.user.dob, Validators.required],
        gender: [this.user.gender, Validators.required],
        country: [this.user.country],
        state: [this.user.state],
        city: [this.user.city],
        address: [this.user.address, [Validators.minLength(8)]],
        bio: [this.user.bio, [Validators.minLength(10)]],
        email: [
          this.user.email,
          [Validators.required, Validators.email, emailExtensionValidator(['com', 'org'])]
        ]
      });
    } else {
      this.updateUserForm.patchValue(this.user);
    }
  }

  // -------------------------
  // COUNTRY / STATE / CITY
  // -------------------------
  getCountriesData() {
    this.countryService.getCountries()
      .pipe(takeUntil(this.destroy$))
      .subscribe(res => this.countries = res);
  }

  onCountryChange(country: any) {
    if (!country?.id) return;

    this.selectedCountryIso2 = country.iso2;
    this.updateUserForm.patchValue({ state: '', city: '' });
    this.states = [];
    this.cities = [];

    this.countryService.getStates(country.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe(res => this.states = res);
  }

  onStateChange(state: any) {
    if (!state?.id) return;

    this.updateUserForm.patchValue({ city: '' });
    this.cities = [];

    this.countryService.getCities(state.id)
      .pipe(takeUntil(this.destroy$))
      .subscribe(res => this.cities = res);
  }

  onGenderChange(gender: string) {
    if (!gender) return;

    this.updateUserForm.patchValue({ gender });
    this.updateUserForm.get('gender')?.markAsDirty();
    this.updateUserForm.get('gender')?.markAsTouched();
  }

  // -------------------------
  // UPDATE USER
  // -------------------------
  onSubmitForm() {
    this.submitError = null;
    this.ngxService.start();

    if (this.updateUserForm.invalid) {
      this.invalidForm = true;
      this.updateUserForm.markAllAsTouched();
      this.submitError = 'Some profile fields are missing or invalid. Fix the highlighted fields and save again.';
      this.ngxService.stop();
      return;
    }

    this.userService.updateUser(this.updateUserForm.value)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          this.snackBarService.openSnackBar(response?.message || 'Profile details saved', '');
          this.store.dispatch(refreshUser());
          this.updateUserForm.markAsPristine();
          this.updateUserForm.markAsUntouched();
          this.invalidForm = false;
          this.ngxService.stop();
        },
        error: (error) => {
          this.submitError = error.error?.message || genericError;
          this.ngxService.stop();
        }
      });
  }

  // -------------------------
  // DEACTIVATE ACCOUNT
  // -------------------------
  deactivateAccount() {
    const dialogRef = this.dialog.open(PromptModalComponent, {
      data: {
        message: "Deactivate your account. You won't be able to login anymore.",
        confirmation: true
      }
    });

    dialogRef.componentInstance.onEmitStatusChange
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.userService.deactivateAccount().subscribe({
          next: (response: any) => {
            this.authService.clearTokens();
            this.snackBarService.openSnackBar(response, '');
            this.router.navigate(['/home']);
          },
          error: (error) => {
            this.snackBarService.openSnackBar(error.error?.message || genericError, 'error');
          }
        });
      });
  }

  // -------------------------
  // DELETE ACCOUNT (permanent)
  // -------------------------
  openDeleteAccount() {
    const dialogRef = this.dialog.open(DeleteAccountDialogComponent, { width: '420px', maxWidth: '95vw' });

    dialogRef.afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe(deleted => {
        if (!deleted) return;
        this.snackBarService.openSnackBar('Your account has been deleted.', '');
        this.userService.logout();
      });
  }

  // -------------------------
  // UPDATE EMAIL MODAL
  // -------------------------
  openUpdateEmail() {
    const dialogRef = this.dialog.open(UpdateEmailModalComponent, {
      minWidth: '400px',
      disableClose: true,
      data: { userData: this.user },
    });

    dialogRef.componentInstance.onUpdateEMail
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.store.dispatch(refreshUser()));
  }
}
