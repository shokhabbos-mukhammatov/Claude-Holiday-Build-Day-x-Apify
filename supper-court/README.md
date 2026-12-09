# Supper Court

A dinner courtroom, made as a gift. The person you give it to is the Judge. They say how they feel about dinner,
how they're getting around and how far they'll go. Then a small court argues it out with real local data:

- **Muni Mo** testifies about getting there: walk, Muni/BART and rideshare times, the weather, closing times.
- **Takeout Tony** argues for one restaurant, quoting its real reviews.
- **Chef Nonna** argues for cooking one dish, priced from a nearby store.
- **Penny** checks the bill, including the ride.

The Judge can object mid-debate. The Clerk rules, and the verdict card has the place, what to order or buy,
when to leave, the total cost and an "Open in Google Maps" link.

Built for the Claude Holiday Build Day x Apify ("build yourself a gift").

## Run it

Requires Node 22.18 or later. TypeScript runs directly, with no build step.

```bash
npm install
npm start            # http://localhost:3000
```

With no Anthropic credentials it runs a **demo debate** on **sample places**: fictional restaurants, scripted
lines. A small pill on the page says so. For real debates:

```bash
ant auth login       # or: export ANTHROPIC_API_KEY=...
npm start
```

## Make it theirs

1. Edit `profile.json`: name, who it's from, the note, home area, coordinates and ZIP, likes, dislikes,
   allergies, inside jokes, usual ways to get around, transit fare and rideshare rates.
2. Pull their real neighborhood from Apify (about $1–2 of credits, run it weekly):

   ```bash
   APIFY_TOKEN=... npm run refresh
   ```

   This writes `data/neighborhood.json`, which replaces the sample data. It uses these Actors:

   | Data | Actor |
   |---|---|
   | Restaurants and grocery stores, hours, ratings, reviews | `compass/crawler-google-places` |
   | Grocery prices at the home ZIP | `yugenox/instacart-grocery-scraper` |
   | Walk, transit and drive times from home | `johnvc/google-maps-directions-api` (one run per place) |

   If a directions lookup fails, the script estimates the trip from straight-line distance and labels it
   "estimate". After the first run, open `data/neighborhood.json` and check a few travel times against Google Maps.

## How it decides

- `src/trips.ts` filters candidates before any model call. It keeps the allowed modes and the max minutes,
  drops anything closed on arrival, and doubles long walks in the rain. A slightly slower walk wins over a
  pricey rideshare.
- `src/debate.ts` runs a fixed order: Mo, Tony, Nonna, Penny, then rebuttals. Each persona is one streamed
  Claude call (`claude-opus-5-5`, low effort) and sees only its own slice of the evidence. The Clerk returns
  JSON through structured outputs. Code, not the model, fills in every travel fact and builds the Maps link.
- `npm test` runs the travel logic tests. `npm run typecheck` checks the types.

## Deploy

Use any Node host that keeps a response open for streaming, such as Render or Railway. Set `ANTHROPIC_API_KEY`
there. `data/neighborhood.json` ships with the app, so the host never needs the Apify token.

Design notes are in `DESIGN.md`.
