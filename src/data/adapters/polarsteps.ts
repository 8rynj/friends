/**
 * Polarsteps adapter — unofficial (Spec §6/§8, ROADMAP 3B).
 *
 * Polarsteps has no public developer API or OAuth program. Its own web app
 * reads public profiles from `api.polarsteps.com/users/byusername/<name>`,
 * and that endpoint answers without any cookie or token for a member whose
 * trips are public — it only requires a `Polarsteps-Api-Version` header
 * (without one every path 404s). Verified 2026-12-06 with version 73 against
 * a real public profile, with credentials omitted. So like Letterboxd and
 * Goodreads this is a no-keys, username-keyed public-profile pull.
 *
 * It surfaces the cities (step localities) across the member's public trips,
 * most-recent trip first, followed by the countries they were in — matching
 * the city/country strings people type into self-reported `travel`, which the
 * engine's `travel` facet intersects with `polarsteps.places`.
 *
 * Caveats: only public trips are returned to an anonymous caller; the
 * endpoint and its version header are undocumented and could change without
 * notice (if pulls start 404ing for real usernames, bump
 * `POLARSTEPS_API_VERSION` to whatever polarsteps.com sends). On web the call
 * is subject to browser CORS — native (iOS/Android) is unaffected.
 */
import { PulledData } from '../types';

export class PolarstepsError extends Error {}

/** The API version polarsteps.com's own web client sends. */
export const POLARSTEPS_API_VERSION = '73';

/** Cap so a long-time traveller doesn't flood the profile with villages. */
const MAX_PLACES = 30;

interface PolarstepsLocation {
  locality?: string | null;
  name?: string | null;
  country?: string | null;
}

interface PolarstepsStep {
  start_time?: string | number | null;
  location?: PolarstepsLocation | null;
}

interface PolarstepsTrip {
  start_date?: string | number | null;
  steps?: PolarstepsStep[] | null;
}

export interface PolarstepsUser {
  trips?: PolarstepsTrip[] | null;
}

function toTime(v: string | number | null | undefined): number {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Turns a byusername response into a deduped place list: cities first (most
 * recent trip first, in step order within a trip), then countries.
 */
export function extractPlaces(user: PolarstepsUser): string[] {
  const trips = [...(user.trips ?? [])].sort((a, b) => toTime(b.start_date) - toTime(a.start_date));
  const seen = new Set<string>();
  const cities: string[] = [];
  const countries: string[] = [];
  const add = (list: string[], raw: string | null | undefined) => {
    const v = raw?.trim();
    if (!v) return;
    const key = v.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(v);
  };
  for (const trip of trips) {
    const steps = [...(trip.steps ?? [])].sort((a, b) => toTime(a.start_time) - toTime(b.start_time));
    for (const step of steps) {
      const loc = step.location;
      if (!loc) continue;
      add(cities, loc.locality || loc.name);
    }
  }
  for (const trip of trips) {
    for (const step of trip.steps ?? []) add(countries, step.location?.country);
  }
  return [...cities.slice(0, MAX_PLACES), ...countries];
}

/**
 * Pulls places visited from a member's public Polarsteps trips.
 * `rawUsername` is the handle in their profile URL (polarsteps.com/<username>).
 */
export async function pullPolarsteps(rawUsername: string): Promise<PulledData> {
  const username = rawUsername
    .trim()
    .replace(/^@/, '')
    .replace(/^(https?:\/\/)?(www\.)?polarsteps\.com\//i, '')
    .replace(/[/?#].*$/, '');
  if (!username) throw new PolarstepsError('Enter your Polarsteps username.');

  let res: Response;
  try {
    res = await fetch(`https://api.polarsteps.com/users/byusername/${encodeURIComponent(username)}`, {
      headers: { Accept: 'application/json', 'Polarsteps-Api-Version': POLARSTEPS_API_VERSION },
    });
  } catch {
    throw new PolarstepsError('Could not reach Polarsteps — check your connection and try again.');
  }
  if (res.status === 404) {
    throw new PolarstepsError(`No public Polarsteps profile found for "${username}".`);
  }
  if (!res.ok) {
    throw new PolarstepsError('Polarsteps is unreachable right now — try again later.');
  }

  let user: PolarstepsUser;
  try {
    user = (await res.json()) as PolarstepsUser;
  } catch {
    throw new PolarstepsError('Polarsteps sent an unexpected response — try again later.');
  }

  const places = extractPlaces(user);
  if (places.length === 0) {
    throw new PolarstepsError(`"${username}" has no public Polarsteps trips yet.`);
  }
  return { polarsteps: { places } };
}
