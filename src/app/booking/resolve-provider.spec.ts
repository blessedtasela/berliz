import { defer, of, throwError } from 'rxjs';
import { fakeAsync, tick } from '@angular/core/testing';

import { environment } from 'src/environments/environment';
import { providerSlug, resolveProviderBySlug } from './resolve-provider';

describe('resolveProviderBySlug', () => {
  const trainers = (data: any[]) => ({ getActiveTrainers: () => of({ data }) }) as any;
  const centers = (data: any[]) => ({ getActiveCenters: () => of({ data }) }) as any;
  const strapi = environment.strapiUrl.replace(/\/$/, '');

  it('turns a Strapi photo path into a full URL so the image actually loads', done => {
    const service = trainers([{ id: 1, name: 'Coach Sam', photoResponse: { photoUrl: '/uploads/sam_abc123.jpg' } }]);

    resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
      expect(provider!.photoUrl).toBe(`${strapi}/uploads/sam_abc123.jpg`);
      done();
    });
  });

  // Regression: the booking page showed the default avatar because the raw "/uploads/..." path was requested from
  // the website's own origin instead of Strapi's.
  it('leaves an already-complete photo URL alone', done => {
    const service = trainers([{ id: 1, name: 'Coach Sam', photoResponse: { photoUrl: 'https://cdn.example.com/sam.jpg' } }]);

    resolveProviderBySlug('trainer', 'coach-sam', service, centers([])).subscribe(provider => {
      expect(provider!.photoUrl).toBe('https://cdn.example.com/sam.jpg');
      done();
    });
  });

  it('gives null (so the page shows its fallback) when the provider has no photo', done => {
    const service = trainers([{ id: 1, name: 'Coach Sam', photoResponse: null }]);

    resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
      expect(provider!.photoUrl).toBeNull();
      done();
    });
  });

  it('resolves a center photo the same way', done => {
    const service = centers([{ id: 4, name: 'Iron Gym', photoResponse: { photoUrl: 'uploads/gym.png' } }]);

    resolveProviderBySlug('center', 'Iron-Gym', trainers([]), service).subscribe(provider => {
      expect(provider!.id).toBe(4);
      expect(provider!.photoUrl).toBe(`${strapi}/uploads/gym.png`);
      done();
    });
  });

  it('finds nothing for an unknown name', done => {
    resolveProviderBySlug('trainer', 'Nobody', trainers([{ id: 1, name: 'Coach Sam' }]), centers([])).subscribe(provider => {
      expect(provider).toBeNull();
      done();
    });
  });

  // BK-50: a lookup that keeps failing (not just a transient blip) must still eventually give up
  // and resolve null, rather than retrying forever.
  it('gives null once retries are exhausted on a lookup that never recovers', fakeAsync(() => {
    const failing = { getActiveTrainers: () => throwError(() => new Error('down')) } as any;
    let result: any = 'not emitted yet';

    resolveProviderBySlug('trainer', 'Coach-Sam', failing, centers([])).subscribe(provider => result = provider);
    tick(500);
    tick(1000);

    expect(result).toBeNull();
  }));

  // BK-50: a transient error (e.g. a redeploy-window 503) used to read identically to "this
  // trainer doesn't exist" -- it should instead retry with backoff and recover.
  it('retries a transient failure with backoff and resolves successfully once it recovers', fakeAsync(() => {
    let attempts = 0;
    const service = {
      getActiveTrainers: () => defer(() => {
        attempts++;
        return attempts < 3 ? throwError(() => new Error('503')) : of({ data: [{ id: 1, name: 'Coach Sam' }] });
      }),
    } as any;
    let result: any = 'not emitted yet';

    resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => result = provider);
    tick(500);
    tick(1000);

    expect(attempts).toBe(3);
    expect(result).not.toBeNull();
    expect(result.id).toBe(1);
  }));

  it('makes the URL segment from the name', () => {
    expect(providerSlug('Coach Sam Lee')).toBe('Coach-Sam-Lee');
  });

  // BookingPageComponent's newMemberPercent reads this to stop promising a free trial once a
  // trainer has switched it off (see BookingServiceImplement#applySessionType) -- this was missing
  // from the mapped object entirely until that gap was found, so the getter always read undefined.
  describe('freeTrialEnabled', () => {
    it('passes a trainer\'s own switch through', done => {
      const service = trainers([{ id: 1, name: 'Coach Sam', freeTrialEnabled: false }]);
      resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
        expect(provider!.freeTrialEnabled).toBeFalse();
        done();
      });
    });

    it('is null (default/on) when the trainer has never touched the switch', done => {
      const service = trainers([{ id: 1, name: 'Coach Sam' }]);
      resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
        expect(provider!.freeTrialEnabled).toBeNull();
        done();
      });
    });

    it('is always null for a center -- a center never offers a trial at all', done => {
      const service = centers([{ id: 1, name: 'Downtown Gym', freeTrialEnabled: false }]);
      resolveProviderBySlug('center', 'Downtown-Gym', trainers([]), service).subscribe(provider => {
        expect(provider!.freeTrialEnabled).toBeNull();
        done();
      });
    });
  });

  describe('discipline/category names (BK-19: the booking page showed none at all)', () => {
    it('pulls a trainer\'s category names from their full category objects', done => {
      const service = trainers([{ id: 1, name: 'Coach Sam', categories: [{ id: 1, name: 'Yoga' }, { id: 2, name: 'Strength' }] }]);

      resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
        expect(provider!.categoryNames).toEqual(['Yoga', 'Strength']);
        done();
      });
    });

    it('pulls a center\'s category names from categoryNames directly', done => {
      const service = centers([{ id: 4, name: 'Iron Gym', categoryNames: ['Boxing', 'CrossFit'] }]);

      resolveProviderBySlug('center', 'Iron-Gym', trainers([]), service).subscribe(provider => {
        expect(provider!.categoryNames).toEqual(['Boxing', 'CrossFit']);
        done();
      });
    });

    it('gives an empty list rather than throwing when a provider has no categories at all', done => {
      const service = trainers([{ id: 1, name: 'Coach Sam' }]);

      resolveProviderBySlug('trainer', 'Coach-Sam', service, centers([])).subscribe(provider => {
        expect(provider!.categoryNames).toEqual([]);
        done();
      });
    });
  });
});
