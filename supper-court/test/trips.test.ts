import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineKm, estimateLeg, parseHourText, openFor, roundTripCost, bestLeg, candidates, mapsLink, localClock, clockText, legsFrom, perPerson,
  type Place, type Costs,
} from '../src/trips.ts';

const costs: Costs = { transitFareOneWay: 3, rideshareBase: 4.5, ridesharePerMile: 1.9, ridesharePerMinute: 0.45, rideshareMinimum: 9 };

test('haversine: Ferry Building to Dolores Park is about 5 km', () => {
  const km = haversineKm({ lat: 37.7955, lng: -122.3937 }, { lat: 37.7596, lng: -122.4269 });
  assert.ok(km > 4.6 && km < 5.2, String(km));
});

test('estimateLeg is slower on foot than by car', () => {
  assert.ok(estimateLeg(2, 'walk').minutes > estimateLeg(2, 'drive').minutes);
  assert.equal(estimateLeg(2, 'walk').estimate, true);
});

test('parseHourText handles split, short and overnight hours', () => {
  assert.deepEqual(parseHourText('11 AM to 2:30 PM, 5 to 10 PM'), [[660, 870], [1020, 1320]]);
  assert.deepEqual(parseHourText('11 to 2 PM'), [[660, 840]]);
  assert.deepEqual(parseHourText('10 PM to 2 AM'), [[1320, 1560]]);
  assert.deepEqual(parseHourText('Open 24 hours'), [[0, 1440]]);
  assert.deepEqual(parseHourText('Closed'), []);
  assert.deepEqual(parseHourText('6 AM–midnight'.replace('midnight', '12 AM')), [[360, 1440]]);
});

test('openFor: late ranges carry past midnight, closing time is respected', () => {
  const hours = { 5: [[1320, 1560]] as [number, number][], 6: [[660, 1320]] as [number, number][] };
  // Saturday 1:00 AM is inside Friday's 10 PM to 2 AM range.
  assert.equal(openFor(hours, { day: 6, minutes: 60 }, 60, 30), true);
  // Saturday 9:30 PM arrival with a 45-minute stay runs past the 10 PM close.
  assert.equal(openFor(hours, { day: 6, minutes: 1290 }, 1290, 45), false);
  // Arriving after midnight on Friday night counts against Saturday? No: Friday's own late range covers it.
  assert.equal(openFor(hours, { day: 5, minutes: 1430 }, 1450, 30), true);
  assert.equal(openFor(undefined, { day: 1, minutes: 0 }, 0, 45), true);
});

test('roundTripCost: walking is free, transit is two fares, rideshare has a floor', () => {
  assert.equal(roundTripCost('walk', { minutes: 10, km: 1 }, costs), 0);
  assert.equal(roundTripCost('transit', { minutes: 10, km: 3 }, costs), 6);
  assert.equal(roundTripCost('drive', { minutes: 2, km: 0.5 }, costs), 18);
});

const place = (over: Partial<Place>): Place => ({
  id: 'x', name: 'X', kind: 'restaurant', lat: 37.76, lng: -122.42, rating: 4.5,
  trip: { walk: { minutes: 14, km: 1.1 }, transit: { minutes: 12, km: 1.4 }, drive: { minutes: 6, km: 1.5 } },
  ...over,
});

test('bestLeg respects allowed modes, max minutes, rain and cost', () => {
  // 14-min walk beats a 12-min bus; a 6-min rideshare does not beat a 14-min walk.
  assert.equal(bestLeg(place({}), ['walk', 'transit', 'drive'], 20, null)?.mode, 'walk');
  assert.equal(bestLeg(place({}), ['transit', 'drive'], 20, null)?.mode, 'transit');
  assert.equal(bestLeg(place({ trip: { walk: { minutes: 40, km: 3 }, drive: { minutes: 8, km: 3 } } }), ['walk', 'drive'], 45, null)?.mode, 'drive');
  assert.equal(bestLeg(place({}), ['walk'], 20, null)?.mode, 'walk');
  assert.equal(bestLeg(place({}), ['walk'], 20, { tempF: 50, raining: true, summary: 'rain' }), null);
  assert.equal(bestLeg(place({}), ['walk', 'transit'], 10, null), null);
});

test('candidates drops closed and too-far places and ranks the rest', () => {
  const clock = { day: 2, minutes: 19 * 60 };
  const places = [
    place({ id: 'near', rating: 4.2 }),
    place({ id: 'far', trip: { walk: { minutes: 50, km: 4 } } }),
    place({ id: 'closed', hours: { 2: [[660, 1170]] } }), // closes 7:30 PM
    place({ id: 'store', kind: 'grocery' }),
    place({ id: 'best', rating: 4.8 }),
  ];
  const got = candidates(places, 'restaurant', { modes: ['walk', 'transit'], maxMinutes: 20, clock, weather: null, costs });
  assert.deepEqual(got.map(c => c.id), ['best', 'near']);
  assert.equal(got[0].arriveAt, 19 * 60 + 14);
});

test('mapsLink builds a Google Maps directions URL', () => {
  const url = new URL(mapsLink({ lat: 1, lng: 2 }, { lat: 3, lng: 4, name: 'Taqueria & Co' }, 'transit'));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
  assert.equal(url.searchParams.get('destination'), '3,4');
  assert.equal(url.searchParams.get('travelmode'), 'transit');
});

test('localClock reads the recipient time zone, clockText formats it', () => {
  const c = localClock(new Date('2026-12-09T03:30:00Z'), 'America/Los_Angeles'); // Tue 7:30 PM PST
  assert.deepEqual(c, { day: 2, minutes: 19 * 60 + 30 });
  assert.equal(clockText(19 * 60 + 5), '7:05 PM');
  assert.equal(clockText(1440 + 30), '12:30 AM');
});

test('legsFrom reads a real directions row: detailed transit leg plus bare durations', () => {
  const row = {
    directions: [{ travel_mode: 'Transit', duration: 1652, distance: 4075, via: 'every 10 min',
      trips: [{ travel_mode: 'Walking', title: 'Walk' }, { travel_mode: 'Transit', title: '49 North Point & Van Ness' }] }],
    durations: [{ travel_mode: 'Driving', duration: 913 }, { travel_mode: 'Transit', duration: 1680 },
      { travel_mode: 'Walking', duration: 3005 }, { travel_mode: 'Cycling', duration: 1295 }],
  };
  const legs = legsFrom(row);
  assert.deepEqual(legs.transit, { minutes: 28, km: 4.1, summary: '49 North Point & Van Ness' });
  assert.equal(legs.drive!.minutes, 15);
  assert.ok(Number.isNaN(legs.drive!.km));
  assert.equal(legs.walk!.minutes, 50);
  assert.deepEqual(legsFrom(undefined), {});
});

test('perPerson reads price levels and ranges', () => {
  assert.equal(perPerson('$10–20'), 15);
  assert.equal(perPerson('$100+'), 100);
  assert.equal(perPerson('$$'), 28);
  assert.equal(perPerson(undefined), 28);
});
