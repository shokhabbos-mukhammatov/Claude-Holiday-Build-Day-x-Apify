// Travel logic: deterministic, runs before any model call.

export type Mode = 'walk' | 'transit' | 'drive';
export const MODES: Mode[] = ['walk', 'transit', 'drive'];

export type Leg = { minutes: number; km: number; summary?: string; estimate?: boolean };
// Per weekday (0 = Sunday), open ranges in minutes from midnight. A close past 1440 runs past midnight.
export type Hours = Record<string, [number, number][]>;
export type Review = { stars: number; text: string };
export type Place = {
  id: string;
  name: string;
  kind: 'restaurant' | 'grocery';
  category?: string;
  address?: string;
  lat: number;
  lng: number;
  rating?: number;
  reviewsCount?: number;
  price?: string;
  url?: string;
  hours?: Hours;
  reviews?: Review[];
  trip: Partial<Record<Mode, Leg>>;
};
export type Costs = {
  transitFareOneWay: number;
  rideshareBase: number;
  ridesharePerMile: number;
  ridesharePerMinute: number;
  rideshareMinimum: number;
};
export type Clock = { day: number; minutes: number };
export type Weather = { tempF: number; raining: boolean; summary: string } | null;
export type Candidate = Place & { mode: Mode; leg: Leg; arriveAt: number; roundTripCost: number };

const ROUTE_FACTOR = 1.3; // streets are longer than a straight line
const SPEED_KMH: Record<Mode, number> = { walk: 4.8, transit: 25 / 1.5, drive: 25 };
const OVERHEAD_MIN: Record<Mode, number> = { walk: 0, transit: 8, drive: 5 }; // waiting, parking

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function estimateLeg(straightKm: number, mode: Mode): Leg {
  const km = straightKm * ROUTE_FACTOR;
  const minutes = Math.round((km / SPEED_KMH[mode]) * 60 + OVERHEAD_MIN[mode]);
  return { minutes: Math.max(1, minutes), km: Math.round(km * 10) / 10, estimate: true };
}

// Day and minutes-since-midnight in the recipient's time zone, whatever the server's zone is.
export function localClock(date: Date, timeZone: string): Clock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => parts.find(p => p.type === t)!.value;
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

// "11 AM to 2:30 PM, 5 to 10 PM" | "Open 24 hours" | "Closed" -> ranges in minutes.
export function parseHourText(text: string): [number, number][] {
  const t = text.replace(/ | /g, ' ').replace(/[–—]/g, ' to ').trim();
  if (/closed/i.test(t)) return [];
  if (/24 hours/i.test(t)) return [[0, 1440]];
  const ranges: [number, number][] = [];
  for (const chunk of t.split(',')) {
    const m = chunk.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*to\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
    if (!m) continue;
    const endMer = (m[6] || '').toUpperCase();
    const startMer = (m[3] || endMer).toUpperCase();
    const toMin = (h: string, mm: string | undefined, mer: string) => {
      let hour = Number(h) % 12;
      if (mer === 'PM') hour += 12;
      return hour * 60 + Number(mm || 0);
    };
    let open = toMin(m[1], m[2], startMer);
    let close = toMin(m[4], m[5], endMer);
    // "5 to 10 PM" with no start meridiem: if that put open after close, the start was AM-of-same-half.
    if (!m[3] && open > close) open -= 12 * 60;
    if (close <= open) close += 1440; // runs past midnight
    ranges.push([open, close]);
  }
  return ranges;
}

// Open for the whole stay [at, at + stay)? `at` may run past midnight (minutes >= 1440).
export function openFor(hours: Hours | undefined, clock: Clock, at: number, stay: number): boolean {
  if (!hours) return true; // unknown hours: don't punish the place
  const checks = [
    { ranges: hours[clock.day] || [], shift: 0 },
    { ranges: hours[(clock.day + 6) % 7] || [], shift: -1440 }, // yesterday's late ranges
    { ranges: hours[(clock.day + 1) % 7] || [], shift: 1440 }, // arriving after midnight
  ];
  return checks.some(({ ranges, shift }) =>
    ranges.some(([o, c]) => o + shift <= at && at + stay <= c + shift));
}

export function roundTripCost(mode: Mode, leg: Leg, costs: Costs): number {
  if (mode === 'walk') return 0;
  if (mode === 'transit') return costs.transitFareOneWay * 2;
  // shortcut: rideshare is a formula estimate, not a quote; good enough to compare options.
  const oneWay = Math.max(costs.rideshareMinimum,
    costs.rideshareBase + costs.ridesharePerMile * leg.km * 0.621 + costs.ridesharePerMinute * leg.minutes);
  return Math.round(oneWay * 2 * 100) / 100;
}

// Minutes a mode "costs" before it beats a slower one: nobody pays for a rideshare to save two minutes.
const MODE_PENALTY: Record<Mode, number> = { walk: 0, transit: 3, drive: 10 };

// Best allowed way to get to one place, or null when none fits.
export function bestLeg(place: Place, modes: Mode[], maxMinutes: number, weather: Weather): { mode: Mode; leg: Leg } | null {
  let best: { mode: Mode; leg: Leg; score: number } | null = null;
  for (const mode of modes) {
    const leg = place.trip[mode];
    if (!leg || leg.minutes > maxMinutes) continue;
    // Rain makes a long walk feel twice as long.
    const felt = mode === 'walk' && weather?.raining && leg.minutes > 8 ? leg.minutes * 2 : leg.minutes;
    if (felt > maxMinutes) continue;
    const score = felt + MODE_PENALTY[mode];
    if (!best || score < best.score) best = { mode, leg, score };
  }
  return best && { mode: best.mode, leg: best.leg };
}

export type Filter = { modes: Mode[]; maxMinutes: number; clock: Clock; weather: Weather; costs: Costs };

export function candidates(places: Place[], kind: Place['kind'], f: Filter): Candidate[] {
  const stay = kind === 'restaurant' ? 45 : 15;
  const out: Candidate[] = [];
  for (const p of places) {
    if (p.kind !== kind) continue;
    const pick = bestLeg(p, f.modes, f.maxMinutes, f.weather);
    if (!pick) continue;
    const arriveAt = f.clock.minutes + pick.leg.minutes;
    if (!openFor(p.hours, f.clock, arriveAt, stay)) continue;
    out.push({ ...p, ...pick, arriveAt, roundTripCost: roundTripCost(pick.mode, pick.leg, f.costs) });
  }
  const score = (c: Candidate) => (c.rating ?? 4) * 10 - c.leg.minutes * 0.5;
  return out.sort((a, b) => score(b) - score(a));
}

const TRAVELMODE: Record<Mode, string> = { walk: 'walking', transit: 'transit', drive: 'driving' };

export function mapsLink(home: { lat: number; lng: number }, place: { lat: number; lng: number; name: string }, mode: Mode): string {
  const q = new URLSearchParams({
    api: '1',
    origin: `${home.lat},${home.lng}`,
    destination: `${place.lat},${place.lng}`,
    travelmode: TRAVELMODE[mode],
  });
  return `https://www.google.com/maps/dir/?${q}`;
}

export function clockText(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// Reads one johnvc/google-maps-directions-api row (travel_mode "best"). Durations are seconds, distances meters.
// "best" details the winning mode in directions[]; the other modes only come as bare durations[].
const MODE_OF: Record<string, Mode> = { walking: 'walk', transit: 'transit', driving: 'drive' };
export function legsFrom(row: any): Partial<Record<Mode, Leg>> {
  const legs: Partial<Record<Mode, Leg>> = {};
  for (const d of [...(row?.directions ?? []), ...(row?.durations ?? [])]) {
    const mode = MODE_OF[String(d.travel_mode ?? '').toLowerCase()];
    if (!mode || legs[mode] || !(d.duration > 0)) continue;
    const lines = (d.trips ?? []).filter((t: any) => t.travel_mode === 'Transit').map((t: any) => t.title).filter(Boolean);
    legs[mode] = {
      minutes: Math.round(d.duration / 60),
      km: d.distance > 0 ? Math.round(d.distance / 100) / 10 : NaN, // NaN: refresh fills in an estimated distance
      summary: lines.length ? lines.slice(0, 3).join(' → ') : d.via,
    };
  }
  return legs;
}

// Food cost per person from Google's price field: "$$" levels or ranges such as "$10–20" and "$100+".
const PRICE_LEVEL: Record<string, number> = { $: 15, $$: 28, $$$: 55, $$$$: 90 };
export function perPerson(price?: string): number {
  const n = (price?.match(/\d+/g) ?? []).map(Number);
  return n.length ? Math.round(n.reduce((a, b) => a + b) / n.length) : PRICE_LEVEL[price ?? '$$'] ?? 25;
}
