import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { memoizePhotoUri } from '../photo-lightbox/photo-data-uri';

/**
 * Photo-or-initials avatar, standalone so it can drop into any module
 * without wiring. Same fallback logic as UserHoverCardComponent's
 * `photoSrc`/`initials` getters (user-hover-card.component.ts) -- kept in
 * sync rather than diverging into a third copy-paste, since messaging and
 * the dashboard both need this and neither is really "the" user card.
 */
@Component({
    selector: 'app-avatar',
    imports: [CommonModule],
    template: `
    <img *ngIf="photoSrc; else initialsFallback" [src]="photoSrc" alt=""
      (error)="photoFailed = true"
      class="rounded-full object-cover object-top border shrink-0"
      [ngClass]="borderClass"
      [style.width.px]="size" [style.height.px]="size" />
    <ng-template #initialsFallback>
      <!-- GN-120: no "?" placeholder -- a name we can't derive even one letter from
           (blank/missing) falls back to the standard default-person icon instead. -->
      <img *ngIf="!initials" src="assets/icons/user.png" alt=""
        class="rounded-full object-cover object-top border shrink-0"
        [ngClass]="borderClass"
        [style.width.px]="size" [style.height.px]="size" />
      <div *ngIf="initials" class="rounded-full flex items-center justify-center font-bold shrink-0 border"
        [ngClass]="borderClass"
        [style.width.px]="size" [style.height.px]="size"
        [style.font-size.px]="size * 0.4">
        {{ initials }}
      </div>
    </ng-template>
  `
})
export class AvatarComponent implements OnChanges {
  /** Base64 photo payload (same encoding as User.profilePhoto elsewhere), or null/undefined for the initials fallback. */
  @Input() photo: string | null | undefined;
  @Input() name = '';
  @Input() size = 36;
  /** Tailwind classes for the ring/background -- callers pick a palette (e.g. red for messaging, gray for a neutral list). */
  @Input() borderClass = 'border-gray-200 bg-gray-50 text-gray-500';

  /** Set once the <img> actually fails to load (corrupt/invalid data) -- falls back to initials rather than a broken-image icon. */
  photoFailed = false;

  /** Memoized so the data-URI string keeps a stable reference across change
   *  detection -- otherwise every CD tick reassigns <img [src]> and the browser
   *  re-decodes the image (see memoizePhotoUri). */
  private readonly _uri = memoizePhotoUri();

  get photoSrc(): string | null {
    return this.photoFailed ? null : this._uri(this.photo);
  }

  ngOnChanges(changes: SimpleChanges): void {
    // A new photo deserves a fresh chance to load -- don't stay stuck on the
    // initials fallback forever just because a *previous* photo failed.
    if (changes['photo']) this.photoFailed = false;
  }

  /** GN-120: empty string (not "?") when no letter can be derived -- the template falls
   *  back to the standard default-person icon in that case instead of a "?" placeholder. */
  get initials(): string {
    const parts = (this.name ?? '').trim().split(/\s+/).filter(Boolean);
    const first = parts[0]?.charAt(0) ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
    return (first + last).toUpperCase();
  }
}
