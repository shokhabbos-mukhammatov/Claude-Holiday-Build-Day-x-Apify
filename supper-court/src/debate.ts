import { readFileSync, existsSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import {
  candidates, localClock, clockText, mapsLink, roundTripCost, perPerson,
  type Candidate, type Clock, type Costs, type Mode, type Place, type Weather,
} from './trips.ts';
import { CAST, CLERK, SYSTEM, VERDICT_SCHEMA, type Speaker } from './prompts.ts';

const root = new URL('../', import.meta.url);
export const profile = JSON.parse(readFileSync(new URL('profile.json', root), 'utf8'));
const dataFile = existsSync(new URL('data/neighborhood.json', root)) ? 'data/neighborhood.json' : 'data/sample.json';
export const data: {
  sample: boolean; generatedAt: string; home: { lat: number; lng: number; label: string };
  places: Place[]; groceries: { item: string; name: string; size: string; price: number; store: string }[];
} = JSON.parse(readFileSync(new URL(dataFile, root), 'utf8'));

const MODEL = 'claude-opus-5-5';
export const live = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.LIVE === '1');
const client = live ? new Anthropic() : null;

export type DebateInput = { mood: string; modes: Mode[]; maxMinutes: number };
export type Emit = (event: string, data: unknown) => void;

// Open-Meteo: free, no key. Fails open (no weather) after 3 s.
export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  try {
    const q = new URLSearchParams({
      latitude: String(lat), longitude: String(lng), current: 'temperature_2m,precipitation,weather_code',
      temperature_unit: 'fahrenheit',
    });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(3000) });
    const c = (await r.json()).current;
    const code = Number(c.weather_code);
    const raining = c.precipitation > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 99);
    const sky = raining ? 'raining' : code <= 1 ? 'clear' : code <= 3 ? 'cloudy' : code <= 48 ? 'foggy' : 'unsettled';
    return { tempF: Math.round(c.temperature_2m), raining, summary: `${Math.round(c.temperature_2m)}°F and ${sky}` };
  } catch {
    return null;
  }
}

const MODE_WORD: Record<Mode, string> = { walk: 'walk', transit: 'Muni/BART', drive: 'rideshare' };

function legText(c: Candidate): string {
  const how = c.mode === 'walk' ? 'on foot' : `by ${c.mode === 'transit' && c.leg.summary ? `transit (${c.leg.summary})` : MODE_WORD[c.mode]}`;
  return `${c.leg.minutes} min ${how}${c.leg.estimate ? ' (estimate)' : ''}, arrive ${clockText(c.arriveAt)}`;
}

function closesText(p: Place, clock: Clock): string {
  const today = p.hours?.[clock.day];
  const range = today?.find(([o, c]) => o <= clock.minutes + 60 && clock.minutes < c);
  return range ? `closes ${clockText(range[1])}` : 'hours not listed';
}

type Case = {
  clock: Clock; weather: Weather; restaurants: Candidate[]; stores: Candidate[];
  evidence: Record<Exclude<Speaker, 'clerk'>, string>;
};

export function buildCase(input: DebateInput, weather: Weather, now = new Date()): Case {
  const clock = localClock(now, profile.timeZone);
  const filter = { modes: input.modes, maxMinutes: input.maxMinutes, clock, weather, costs: profile.costs as Costs };
  // Candidates come closest first. Move places that match the mood ("noodles" finds the noodle shop) and stores
  // with scraped prices to the front, so the closest door doesn't win by default.
  const words = (input.mood.toLowerCase().match(/[a-z]{4,}/g) ?? []).map(w => w.replace(/e?s$/, ''));
  const fits = (p: Place) => words.some(w => `${p.name} ${p.category} ${p.reviews?.map(r => r.text).join(' ')}`.toLowerCase().includes(w));
  const priced = (s: Place) => data.groceries.some(g => s.name.toLowerCase().includes(g.store.toLowerCase().split(' ')[0]));
  const first = <T,>(xs: T[], ok: (x: T) => boolean) => [...xs.filter(ok), ...xs.filter(x => !ok(x))];
  const restaurants = first(candidates(data.places, 'restaurant', filter), fits).slice(0, 5);
  const stores = first(candidates(data.places, 'grocery', filter), priced).slice(0, 2);
  const judge = `The Judge: ${profile.recipient}. Mood tonight: "${input.mood || 'no comment'}".
Likes: ${profile.likes.join(', ') || 'anything'}. Dislikes: ${profile.dislikes.join(', ') || 'none'}. Allergies: ${profile.allergies.join(', ') || 'none'}.
Getting around tonight by: ${input.modes.map(m => MODE_WORD[m]).join(', ')}; at most ${input.maxMinutes} minutes each way.
It is ${clockText(clock.minutes)}. Weather: ${weather?.summary ?? 'unknown'}.`;

  const rest = restaurants.map(r => `- ${r.name} (${r.category ?? 'restaurant'}, ${r.price ?? '?'}, ${r.rating ?? '?'} stars): ${legText(r)}; ${closesText(r, clock)}.
  Reviews: ${(r.reviews ?? []).slice(0, 4).map(v => `"${v.text}" (${v.stars}★)`).join(' ') || 'none'}`).join('\n');
  const shops = stores.map(s => `- ${s.name}: ${legText(s)}; ${closesText(s, clock)}.`).join('\n');
  const groceries = data.groceries
    .filter(g => stores.some(s => s.name.toLowerCase().includes(g.store.toLowerCase().split(' ')[0])))
    .filter((g, _, all) => !all.some(o => o.item === g.item && o.price < g.price)) // cheapest row per staple keeps the prompt small
    .map(g => `${g.name} ${g.size} $${g.price.toFixed(2)} at ${g.store}`).join('; ');
  const allLegs = [...restaurants, ...stores].map(c =>
    `- ${c.name}: ${input.modes.map(m => c.trip[m] ? `${MODE_WORD[m]} ${c.trip[m]!.minutes} min` : '').filter(Boolean).join(', ')}; ${closesText(c, clock)}`).join('\n');
  const costTable = [
    ...restaurants.map(r => `- Eat out at ${r.name}: food about $${perPerson(r.price)} per person (estimate from price level ${r.price ?? 'unknown'}) + trip $${r.roundTripCost.toFixed(2)} round trip by ${MODE_WORD[r.mode]}${r.mode === 'drive' ? ' (estimate)' : ''}`),
    ...stores.map(s => `- Cook in, shopping at ${s.name}: groceries priced below + trip $${s.roundTripCost.toFixed(2)} round trip by ${MODE_WORD[s.mode]}`),
  ].join('\n');

  const none = 'Nothing fits the Judge\'s limits tonight. Say so plainly and suggest loosening them.';
  return {
    clock, weather, restaurants, stores,
    evidence: {
      mo: `${judge}\n\nTrips from home (round trip doubles these):\n${allLegs || none}`,
      tony: `${judge}\n\nRestaurants that are open on arrival and within the limit:\n${rest || none}`,
      nonna: `${judge}\n\nGrocery stores within the limit:\n${shops || none}\n\nGrocery prices: ${groceries || 'none scraped; say prices are unknown'}`,
      penny: `${judge}\n\nCost table:\n${costTable || none}\n\nGrocery prices: ${groceries || 'unknown'}`,
    },
  };
}

type Turn = { speaker: Speaker | 'judge'; text: string };
const transcriptText = (t: Turn[]) => t.map(x => `${x.speaker === 'judge' ? 'THE JUDGE (objection)' : CAST[x.speaker].name}: ${x.text}`).join('\n\n');

async function speak(speaker: Exclude<Speaker, 'clerk'>, c: Case, transcript: Turn[], emit: Emit, signal: AbortSignal): Promise<string> {
  emit('turn', { speaker, ...CAST[speaker] });
  let text = '';
  if (!client) {
    for (const word of demoLine(speaker, c).split(/(?<= )/)) {
      if (signal.aborted) break;
      text += word;
      emit('delta', { speaker, text: word });
      await new Promise(r => setTimeout(r, 28));
    }
  } else {
    const prompt = `EVIDENCE\n${c.evidence[speaker]}\n\nDEBATE SO FAR\n${transcriptText(transcript) || '(you speak first)'}\n\nYour turn, ${CAST[speaker].name}.`;
    const stream = client.beta.messages.stream({
      model: MODEL, max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'low' }, system: SYSTEM[speaker], messages: [{ role: 'user', content: prompt }],
    }, { signal });
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        text += ev.delta.text;
        emit('delta', { speaker, text: ev.delta.text });
      }
    }
    const final = await stream.finalMessage();
    console.log(`usage ${speaker}: ${final.usage.input_tokens} in, ${final.usage.output_tokens} out`);
    if (final.stop_reason === 'refusal') text ||= '(declined to testify)';
  }
  emit('turn-end', { speaker });
  return text.trim();
}

export type Verdict = {
  side: 'eat_out' | 'cook_in'; placeId: string; dish: string; items: string[]; foodCost: number;
  decidingPoints: string[]; confidence: 'low' | 'medium' | 'high'; ruling: string;
};

async function rule(c: Case, input: DebateInput, transcript: Turn[], signal: AbortSignal): Promise<Verdict> {
  const ids = [...c.restaurants, ...c.stores].map(p => p.id);
  if (!client) return demoVerdict(c, input);
  const list = [...c.restaurants.map(r => `${r.id}: ${r.name} (restaurant)`), ...c.stores.map(s => `${s.id}: ${s.name} (grocery store)`)].join('\n');
  const res = await client.beta.messages.create({
    model: MODEL, max_tokens: 4000, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: VERDICT_SCHEMA(ids) } },
    system: CLERK,
    messages: [{ role: 'user', content: `Judge's mood: "${input.mood}"\n\nCandidates:\n${list}\n\nGrocery prices: ${c.evidence.nonna.split('Grocery prices: ')[1]}\n\nDEBATE\n${transcriptText(transcript)}` }],
  }, { signal });
  console.log(`usage clerk: ${res.usage.input_tokens} in, ${res.usage.output_tokens} out`);
  const block = res.content.find(b => b.type === 'text');
  if (res.stop_reason === 'refusal' || !block || block.type !== 'text') throw new Error('The clerk could not write a ruling.');
  return JSON.parse(block.text);
}

// The verdict card: model picks, code supplies every fact about getting there.
function card(v: Verdict, c: Case) {
  const place = [...c.restaurants, ...c.stores].find(p => p.id === v.placeId) ?? (v.side === 'eat_out' ? c.restaurants[0] : c.stores[0]);
  // The place decides the side, so a store is never ruled "eat out" and a restaurant never "cook in".
  v = { ...v, side: c.stores.includes(place) ? 'cook_in' : 'eat_out' };
  const shopAndCook = v.side === 'cook_in' ? 15 + 30 : 0; // shortcut: flat shopping + cooking time
  return {
    ...v,
    place: { id: place.id, name: place.name, lat: place.lat, lng: place.lng, category: place.category },
    trip: {
      mode: place.mode, minutes: place.leg.minutes, summary: place.leg.summary ?? null, estimate: !!place.leg.estimate,
      leaveBy: clockText(c.clock.minutes + 5), arriveAt: clockText(place.arriveAt + 5),
      roundTripCost: place.roundTripCost, mapsUrl: mapsLink(data.home, place, place.mode),
    },
    readyAt: v.side === 'cook_in' ? clockText(c.clock.minutes + 5 + place.leg.minutes * 2 + shopAndCook) : null,
    totalCost: Math.round((v.foodCost + place.roundTripCost) * 100) / 100,
  };
}

export async function runDebate(input: DebateInput, emit: Emit, objections: string[], signal: AbortSignal) {
  const weather = await fetchWeather(data.home.lat, data.home.lng);
  const c = buildCase(input, weather);
  const pin = (p: Candidate, side: string) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, side, minutes: p.leg.minutes, mode: p.mode });
  emit('case', {
    live, sample: data.sample, weather, now: clockText(c.clock.minutes), home: data.home,
    pins: [...c.restaurants.map(p => pin(p, 'tony')), ...c.stores.map(p => pin(p, 'nonna'))],
  });
  if (!c.restaurants.length && !c.stores.length) {
    emit('empty', { message: 'Nothing is open within your limits. Loosen the travel time or add a way to get around.' });
    return;
  }
  const transcript: Turn[] = [];
  const order: Exclude<Speaker, 'clerk'>[] = ['mo', 'tony', 'nonna', 'penny', 'tony', 'nonna'];
  for (const speaker of order) {
    if (signal.aborted) return;
    while (objections.length) transcript.push({ speaker: 'judge', text: objections.shift()! });
    transcript.push({ speaker, text: await speak(speaker, c, transcript, emit, signal) });
  }
  while (objections.length) transcript.push({ speaker: 'judge', text: objections.shift()! });
  emit('turn', { speaker: 'clerk', ...CAST.clerk });
  emit('verdict', card(await rule(c, input, transcript, signal), c));
}

// ---- Demo mode: no API key needed, so the page can be tried and styled. Scripted from the same evidence.
const trip = (c: Candidate) => c.mode === 'walk' ? `a ${c.leg.minutes}-minute walk`
  : c.mode === 'transit' ? `${c.leg.minutes} minutes on ${c.leg.summary ? `the ${c.leg.summary}` : 'Muni'}` : `a ${c.leg.minutes}-minute ride`;
const fare = (c: Candidate) => c.roundTripCost ? `$${c.roundTripCost.toFixed(2)}` : 'nothing';

function demoLine(speaker: Exclude<Speaker, 'clerk'>, c: Case): string {
  const r = c.restaurants[0], s = c.stores[0], r2 = c.restaurants[1];
  const best = r?.reviews?.length ? r.reviews.reduce((a, b) => (b.stars > a.stars ? b : a)) : null; // Tony quotes his best review
  const quote = best ? `"${best.text}"` : 'the reviews are kind';
  const wet = c.weather?.raining ? 'It is raining, so every walk counts double. ' : '';
  switch (speaker) {
    case 'mo': return r
      ? `${wet}${r.name} is ${trip(r)}. ${s ? `${s.name} is ${trip(s)}.` : 'No grocery store fits tonight.'} ${r2 ? `${r2.name} is ${r2.leg.minutes} minutes out.` : ''} That is the map, Your Honor. I take no side.`
      : `${wet}Nothing to eat out is within reach tonight. ${s ? `${s.name} is ${s.leg.minutes} minutes away.` : ''}`;
    case 'tony': return r
      ? `Your Honor, ${r.name}. ${quote} ${r.leg.minutes} minutes and you are sitting down, no dishes, no grocery bags. ${r.rating ?? ''} stars from people who went back.`
      : `I have nothing open within your limits tonight, Your Honor. I yield.`;
    case 'nonna': return s
      ? `Fresh noodles, chili crisp, green onions, an egg. ${s.name} is ${s.leg.minutes} minutes away. Twenty minutes at the stove and it is yours, made the way you like it, no cilantro.`
      : `No store fits tonight, Your Honor. Even Nonna cannot cook air.`;
    case 'penny': return r && s
      ? `Tony's plan is about $${perPerson(r.price)} for food plus ${fare(r)} to get there. Nonna's groceries come to about $13 plus ${fare(s)}. Nonna wins on money. Tony wins on effort. Those food prices are estimates.`
      : `With one side empty, the cost question answers itself.`;
  }
}

function demoVerdict(c: Case, input: DebateInput): Verdict {
  const cook = (/cook|home|cheap|broke|save|budget/i.test(input.mood) && c.stores.length) || !c.restaurants.length;
  return cook
    ? { side: 'cook_in', placeId: c.stores[0].id, dish: 'Chili crisp noodles with a jammy egg', items: ['Fresh ramen noodles', 'Chili crisp', 'Green onions', 'Eggs'], foodCost: 13, decidingPoints: ['Cheapest option tonight', 'Store is close and open'], confidence: 'medium', ruling: 'The court sends you home to cook, with chili crisp as counsel.' }
    : { side: 'eat_out', placeId: c.restaurants[0].id, dish: 'Whatever the regulars order', items: ['One main for you', 'One spicy plate to share'], foodCost: perPerson(c.restaurants[0].price), decidingPoints: ['Close and open on arrival', 'Matches the mood'], confidence: 'medium', ruling: `The court rules for ${c.restaurants[0].name}. Leave the dishes for another night.` };
}
