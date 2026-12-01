import { ApiResponse } from "./Api.interface";
import { AuthResponse } from "./Auth.interface";
import { Testimonials } from "./testimonials.model";
import { WorkoutResponse } from "./workout.interface";
import { PostResponse } from "./post.interface";
import { PublicAchievement } from "./fitness-achievement.model";

export interface Users {
    id: number;
    username?: string;

    firstname: string;
    lastname: string;
    phone: string;
    dob: string;
    gender: string;

    country: string;
    state: string;
    city: string;
    postalCode: string;

    address: string;
    bio: string;

    email: string;
    role: string;

    /** Security hardening (Dec 2026): see backend UserMapper#userResponseToDTO -- cache this
     *  instead of decoding it off the (now HttpOnly) JWT's own "superAdmin" claim. */
    superAdmin?: boolean;

    profilePhoto: any;

    likedCategories: Category[];

    status: string;

    /** GN-85: null for a live account. Set once by self-service account deletion -- a non-null value means a scrubbed "Deleted account", never render its name/photo/actions as if it were live. */
    deletedAt?: string | null;

    /** "public" | "private" — what /user/getPublicProfile/{id} is allowed to expose. */
    profileVisibility?: ProfileVisibility;

    /** "expanded" | "collapsed" | "hidden" — the user's default desktop sidebar display mode. */
    sidebarDisplay?: SidebarDisplay;

    /** Whether the floating message popup widget shows up anywhere in the app. Defaults to true. */
    messagePopupEnabled?: boolean;

    /** Whether other people see this user's achievements on their public profile. Defaults to true. */
    showAchievements?: boolean;

    /** Email notification category preferences — whether these get emailed in addition to the in-app notification. Messages/bookings/account default to true; social (likes/comments) defaults to false — it's opt-in. */
    emailNotifyMessages?: boolean;
    emailNotifyBookings?: boolean;
    emailNotifyAccount?: boolean;
    emailNotifySocial?: boolean;

    date: string;
    lastUpdate: string;

    message?: string;

    /** PY-32, admin-only: this account's most recent trial risk assessment. Undefined for a user who never attempted a trial. */
    trialRiskScore?: number;
    /** "LOW" | "MEDIUM" | "HIGH". Undefined when trialRiskScore is undefined. */
    trialRiskBand?: 'LOW' | 'MEDIUM' | 'HIGH';
    /** One line per signal that fired on the most recent assessment, newline-separated. */
    trialRiskReasons?: string;
}

export type ProfileVisibility = 'public' | 'private';

/**
 * The user's preferred default sidebar display mode on desktop:
 *  - "expanded": full sidebar with labels
 *  - "collapsed": icon-only rail
 *  - "hidden": no sidebar at all, reopened via a floating button
 * Only sets the DEFAULT shown on load — manual toggling (the expand/collapse
 * controls, the floating reopen button) always still works regardless of it.
 */
export type SidebarDisplay = 'expanded' | 'collapsed' | 'hidden';

/**
 * Mirrors the backend `PublicUserProfileResponse`.
 *
 * The first block is always present. Everything below `isPrivate` is only sent
 * when the owner set their visibility to "public" — when `isPrivate` is true
 * those fields are absent and the UI shows the private state instead.
 */
export interface PublicUserProfile {
    id: number;
    username?: string;
    firstname: string;
    lastname: string;
    role: string;
    profilePhoto: any;
    memberSince: string;
    isPrivate: boolean;

    /** Trainer/center professional name when applicable, otherwise firstname + lastname.
     *  Always prefer this over combining firstname/lastname yourself. */
    displayName?: string;

    /** True only when isPrivate is also true and the fields below are populated
     *  anyway because the viewer is Berliz's super admin. */
    viewedAsAdminOverride?: boolean;

    bio?: string;
    city?: string;
    country?: string;
    workoutsCreated?: WorkoutResponse[];

    /** This user's own timeline posts, newest first. Absent when private. */
    posts?: PostResponse[];

    /** Their achievements, newest first. Absent when private (the same visibility switch as everything else here). */
    achievements?: PublicAchievement[];

    /** Trainer-only: this trainer's active testimonials. Absent for every other role. */
    testimonials?: Testimonials[];

    message?: string;
}

/**
 * One row in the anonymous-facing member directory (`GET /user/getPublicDirectory`).
 * Mirrors the backend `PublicDirectoryEntryResponse` — deliberately lighter than
 * `PublicUserProfile` (no `workoutsCreated`) since this backs a list, not a single page.
 */
export interface PublicDirectoryEntry {
    id: number;
    username?: string;
    firstname: string;
    lastname: string;
    role: string;
    profilePhoto: any;
    city?: string;
    country?: string;
    memberSince: string;

    /** Trainer/center professional name when applicable, otherwise firstname + lastname. */
    displayName?: string;
}

export interface Category {
    id: number;
    name: string;
    description: string;
}

export interface Login {
    email: string;
    password: string;
}

export interface Role {
    id: number;
    role: string;
}


export interface LoginResponse extends ApiResponse<AuthResponse> {}
