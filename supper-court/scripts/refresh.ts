// Weekly data refresh: places, reviews, grocery prices and travel times from home.
// Usage: APIFY_TOKEN=... node scripts/refresh.ts   (about $1-2 of Apify credits)
import { readFileSync, writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { haversineKm, estimateLeg, parseHourText, MODES, type Place, type Hours, type Leg, type Mode } from '../src/trips.ts';

const profile = JSON.parse(readFileSync(new URL('../profile.json', import.meta.url), 'utf8'));
const token = process.env.APIFY_TOKEN;
if (!token) throw new Error('Set APIFY_TOKEN (Apify console > Settings > API & Integrations).');
const apify = new ApifyClient({ token });
const home = profile.home;

const STAPLES = ['rice', 'ramen noodles', 'spaghetti', 'eggs', 'chicken thighs', 'tofu', 'ground beef', 'onion', 'garlic',
  'green onions', 'ginger', 'tomatoes', 'bell pepper', 'broccoli', 'spinach', 'lime', 'tortillas', 'black beans',
  'cheddar cheese', 'butter', 'soy sauce', 'chili crisp', 'coconut milk', 'curry paste', 'canned tomatoes',
  'parmesan', 'bread', 'potatoes', 'salmon', 'mushrooms'];

async function run<T>(actor: string, input: Record<string, unknown>): Promise<T[]> {
  console.log(`> ${actor}`);
  const r = await apify.actor(actor).call(input);
  if (r.status !== 'SUCCEEDED') throw new Error(`${actor} ended ${r.status}`);
  const { items } = await apify.dataset(r.defaultDatasetId).listItems();
  console.log(`  ${items.length} rows, $${(r.usageTotalUsd ?? 0).toFixed(3)}`);
  return items as T[];
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function toHours(rows?: { day: string; hours: string }[]): Hours | undefined {
  if (!rows?.length) return undefined;
  const out: Hours = {};
  for (const { day, hours } of rows) {
    const i = DAYS.indexOf(day);
    if (i >= 0) out[i] = parseHourText(hours);
  }
  return out;
}

type MapsRow = {
  title: string; placeId: string; location?: { lat: number; lng: number } | null; categoryName?: string | null;
  totalScore?: number | null; reviewsCount?: number | null; price?: string | null; url?: string; street?: string | null;
  neighborhood?: string | null; permanentlyClosed?: boolean; temporarilyClosed?: boolean;
  openingHours?: { day: string; hours: string }[]; reviews?: { text?: string | null; stars?: number | null }[];
};

function toPlace(r: MapsRow, kind: Place['kind']): Place | null {
  if (!r.location || r.permanentlyClosed || r.temporarilyClosed) return null;
  return {
    id: r.placeId, name: r.title, kind, category: r.categoryName ?? undefined,
    // Street and district only: no house number needed for the debate.
    address: [r.street, r.neighborhood].filter(Boolean).join(', ') || undefined,
    lat: r.location.lat, lng: r.location.lng,
    rating: r.totalScore ?? undefined, reviewsCount: r.reviewsCount ?? undefined, price: r.price ?? undefined,
    url: r.url, hours: toHours(r.openingHours),
    reviews: (r.reviews ?? []).filter(x => x.text).slice(0, 15).map(x => ({ stars: x.stars ?? 0, text: x.text!.slice(0, 400) })),
    trip: {},
  };
}

// "1 hr 5 min" -> 65; "12 mins" -> 12
const minutesOf = (s?: string) => {
  if (!s) return NaN;
  const h = /(\d+)\s*h/.exec(s); const m = /(\d+)\s*min/.exec(s);
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0) || NaN;
};
// "1.2 mi" | "800 ft" | "2.1 km" | "950 m" -> km
const kmOf = (s?: string) => {
  const m = /([\d.,]+)\s*(mi|ft|km|m)\b/.exec(s ?? '');
  if (!m) return NaN;
  const n = Number(m[1].replace(',', ''));
  return { mi: n * 1.609, ft: n * 0.0003048, km: n, m: n / 1000 }[m[2] as 'mi']!;
};
const MODE_OF: Record<string, Mode> = { walking: 'walk', transit: 'transit', driving: 'drive' };

// shortcut: the directions Actor documents its rows loosely; this reads the fields it lists and
// falls back to estimates for anything missing. Check data/neighborhood.json after the first run.
function legsFrom(row: any): Partial<Record<Mode, Leg>> {
  const legs: Partial<Record<Mode, Leg>> = {};
  for (const d of row?.directions ?? []) {
    const mode = MODE_OF[String(d.travel_mode ?? '').toLowerCase()];
    if (!mode || legs[mode]) continue;
    const minutes = minutesOf(d.formatted_duration);
    const km = kmOf(d.formatted_distance);
    if (!Number.isFinite(minutes)) continue;
    const lines = mode === 'transit'
      ? (d.trips ?? []).map((t: any) => t.title ?? t.service_run_by?.name).filter(Boolean)
      : [];
    legs[mode] = {
      minutes, km: Number.isFinite(km) ? Math.round(km * 10) / 10 : NaN,
      summary: lines.length ? lines.slice(0, 3).join(' → ') : d.via ?? undefined,
    };
  }
  return legs;
}

async function tripFor(p: Place): Promise<void> {
  try {
    const [row] = await run<any>('johnvc/google-maps-directions-api', {
      start_coords: `${home.lat},${home.lng}`, end_coords: `${p.lat},${p.lng}`, travel_mode: 'best', distance_unit: 'miles',
    });
    p.trip = legsFrom(row);
  } catch (e) {
    console.warn(`  directions failed for ${p.name}: ${(e as Error).message}`);
  }
  const straight = haversineKm(home, p);
  for (const mode of MODES) {
    const leg = p.trip[mode];
    if (!leg) p.trip[mode] = estimateLeg(straight, mode);
    else if (!Number.isFinite(leg.km)) leg.km = estimateLeg(straight, mode).km;
  }
}

const [restaurantRows, groceryRows, priceRows] = await Promise.all([
  run<MapsRow>('compass/crawler-google-places', {
    searchStringsArray: ['restaurants'], locationQuery: home.searchArea, maxCrawledPlacesPerSearch: 25,
    language: 'en', skipClosedPlaces: true, maxReviews: 15,
  }),
  run<MapsRow>('compass/crawler-google-places', {
    searchStringsArray: ['grocery store'], locationQuery: home.searchArea, maxCrawledPlacesPerSearch: 5, language: 'en',
  }),
  run<any>('yugenox/instacart-grocery-scraper', {
    locations: [home.zip], mode: 'search', searchTerms: STAPLES, maxItemsPerSearch: 3, maxStoresPerLocation: 3,
    onlyInStock: true, skipSponsored: true,
  }).catch(e => { console.warn(`  grocery prices failed: ${e.message}`); return []; }),
]);

const places = [
  ...restaurantRows.map(r => toPlace(r, 'restaurant')),
  ...groceryRows.map(r => toPlace(r, 'grocery')),
].filter((p): p is Place => p !== null);

// One directions run per place, a few at a time.
for (let i = 0; i < places.length; i += 5) await Promise.all(places.slice(i, i + 5).map(tripFor));

const groceries = priceRows
  .filter(r => r.dataType === 'product' && typeof r.price === 'number')
  .map(r => ({ item: r.searchTerm, name: r.name, size: r.size, price: r.price, store: r.store, onSale: !!r.isOnSale }));

const out = { generatedAt: new Date().toISOString(), sample: false, home: { lat: home.lat, lng: home.lng, label: home.label }, places, groceries };
writeFileSync(new URL('../data/neighborhood.json', import.meta.url), JSON.stringify(out, null, 1));
const estimated = places.filter(p => Object.values(p.trip).some(l => l?.estimate)).length;
console.log(`Wrote ${places.length} places (${estimated} with estimated trips) and ${groceries.length} grocery prices.`);
