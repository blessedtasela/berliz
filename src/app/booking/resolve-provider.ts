import { Observable, catchError, map, of, retry, timer } from 'rxjs';

import { CenterService } from 'src/app/services/center.service';
import { TrainerService } from 'src/app/services/trainer.service';
import { resolveStrapiUrl } from 'src/app/utils/strapi-url.util';

export type ProviderKind = 'trainer' | 'center';

export interface ResolvedProvider {
  id: number;
  name: string;
  /** A full URL, ready for `<img [src]>` (the provider's Strapi photo path is resolved here, once, for every page that shows it). */
  photoUrl: string | null;
  /** Public contact details the provider chose to publish (centers only so far). */
  contactEmail?: string | null;
  contactPhone?: string | null;
  /** A trainer's own trial-session price; null = the platform's CA$100 trial. */
  trialPrice?: number | null;
  /** A trainer's own switch for the free trial (see BookingServiceImplement#applySessionType) -- null/absent means on. Trainers only; a center never offers a trial at all. */
  freeTrialEnabled?: boolean | null;
  /** A trainer's own price per person in a group session; null = the platform's CA$75. */
  groupPrice?: number | null;
  /** What this provider trains in -- shown on the booking page so a client knows what they're booking before they pick a time. */
  categoryNames?: string[];
}

/** "Jo Smith" <-> "Jo-Smith": the provider's name is its URL segment. */
export function providerSlug(name: string): string {
  return name.replace(/ /g, '-');
}

/**
 * Finds the active trainer/center a `/trainers/:name/...` or `/centers/:name/...` page is about, from the name in
 * the URL. Emits null when there is no such provider (or the lookup failed), so the page can say so.
 */
export function resolveProviderBySlug(
  kind: ProviderKind,
  slug: string | null,
  trainerService: TrainerService,
  centerService: CenterService,
): Observable<ResolvedProvider | null> {
  if (!slug) return of(null);

  const list$: Observable<{ data?: any[] } | null> = kind === 'trainer' ? trainerService.getActiveTrainers() : centerService.getActiveCenters();
  return list$.pipe(
    // BK-50: a transient error here (e.g. a redeploy-window 503) used to read identically to
    // "this trainer/center doesn't exist" -- retry with backoff before giving up.
    retry({ count: 2, delay: (_error, retryCount) => timer(retryCount * 500) }),
    catchError(() => of(null)),
    map(response => {
      const providers: any[] = response?.data ?? [];
      const match = providers.find(p => p.name && providerSlug(p.name).toLowerCase() === slug.toLowerCase());
      return match
        ? {
          id: match.id,
          name: match.name,
          // Strapi hands back a path like /uploads/x.jpg; bound as-is it is requested from this site's own origin, 404s,
          // and the page falls back to the default avatar.
          photoUrl: resolveStrapiUrl(match.photoResponse?.photoUrl) || null,
          contactEmail: match.contactEmail || null,
          contactPhone: match.contactPhone || null,
          trialPrice: match.trialPrice ?? null,
          freeTrialEnabled: kind === 'trainer' ? (match.freeTrialEnabled ?? null) : null,
          groupPrice: match.groupPrice ?? null,
          // Trainers carry full category objects; centers only ever got the names added alongside
          // their existing categoryIds (see CenterResponse) -- normalise both to a plain name list.
          categoryNames: kind === 'trainer'
            ? (match.categories ?? []).map((c: { name: string }) => c.name).filter(Boolean)
            : (match.categoryNames ?? []).filter(Boolean),
        }
        : null;
    }),
  );
}
