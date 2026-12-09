// Weekly data refresh: places, reviews, grocery prices and travel times from home.
// Usage: APIFY_TOKEN=... node scripts/refresh.ts   (about $1-2 of Apify credits)
import { readFileSync, writeFileSync } from 'node:fs';
import { ApifyClient } from 'apify-client';
import { haversineKm, estimateLeg, parseHourText, legsFrom, MODES, type Place, type Hours } from '../src/trips.ts';

const profile = JSON.parse(readFileSync(new URL('../profile.json', import.meta.url), 'utf8'));
const token = process.env.APIFY_TOKEN;
if (!token) throw new Error('Set APIFY_TOKEN (Apify console > Settings > API & Integrations).');
const apify = new ApifyClient({ token });
const home = profile.home;
// A circle around home: locationQuery alone spreads results across the whole city.
const near = (radiusKm: number) => ({ customGeolocation: { type: 'Point', coordinates: [home.lng, home.lat], radiusKm } });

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
    reviews: (r.reviews ?? []).filter(x => x.text).slice(0, 15).map(x => ({ stars: x.stars ?? 0, text: x.text!.replace(/<[^>]+>/g, ' ').slice(0, 400) /* reviews arrive with <br> tags */ })),
    trip: {},
  };
}

async function tripFor(p: Place): Promise<void> {
  try {
    const [row] = await run<any>('johnvc/google-maps-directions-api', {
      start_coords: `${home.lat},${home.lng}`, end_coords: `${p.lat},${p.lng}`, travel_mode: 'best', distance_unit: 'miles',
    });
    p.trip = legsFrom(row);
    // An empty row usually means the Actor's free monthly allowance ran out: say so instead of quietly estimating.
    if (!Object.keys(p.trip).length) console.warn(`  no directions for ${p.name}, using estimates`);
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
    searchStringsArray: ['restaurants'], ...near(1.5), maxCrawledPlacesPerSearch: 25,
    language: 'en', skipClosedPlaces: true, maxReviews: 15,
  }),
  run<MapsRow>('compass/crawler-google-places', {
    searchStringsArray: ['grocery store'], ...near(2), maxCrawledPlacesPerSearch: 5, language: 'en',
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
