# Supper Court

Supper Court is a gift app. The person who gets it is the Judge. They say how they feel about dinner, how they will get around and how far they will go. Four characters then argue about dinner with real local data.

- Muni Mo testifies about the trip. He gives walk, Muni/BART and rideshare times, the weather and closing times.
- Takeout Tony argues for one restaurant and quotes its real reviews.
- Chef Nonna argues for one dish to cook and prices it at a nearby store.
- Penny compares the two totals, including the ride.

The Judge can object during the debate. The Clerk then rules. The verdict card names the place, what to order or buy, when to leave and the total cost. It links to Google Maps directions.

The app was built for the Claude Holiday Build Day x Apify. The event theme was "build yourself a gift".

## Run it

The app needs Node 22.18 or later. Node runs the TypeScript files directly, so there is no build step.

```bash
npm install
npm start            # http://localhost:3000
```

`npm start` and `npm run refresh` read a `.env` file in this folder if there is one (it is git-ignored). Without Anthropic credentials, the app runs a scripted demo debate on fictional sample places. A label on the page says so. To run real debates, sign in first:

```bash
ant auth login       # or put ANTHROPIC_API_KEY=... in a .env file here
npm start
```

## Make it theirs

1. Edit `profile.json`. Set the name, the sender, the note, the home area, coordinates and ZIP, likes, dislikes, allergies, inside jokes, usual ways to get around, the transit fare and the rideshare rates.
2. Pull their real neighborhood from Apify. One run costs about $1 to $2 of credits. On a free Apify account the directions Actor stops after $1 a month (about one run); after that, trips fall back to straight-line estimates marked "estimate".

   ```bash
   APIFY_TOKEN=... npm run refresh
   ```

   The script writes `data/neighborhood.json`, and the app uses it in place of the sample data. It calls three Actors:

   | Data | Actor |
   |---|---|
   | Restaurants, grocery stores, hours, ratings and reviews | `compass/crawler-google-places` |
   | Grocery prices at the home ZIP | `yugenox/instacart-grocery-scraper` |
   | Walk, transit and drive times from home, one run per place | `johnvc/google-maps-directions-api` |

   When a directions lookup fails, the script estimates the trip from the straight-line distance and marks it as an estimate. After the first run, open `data/neighborhood.json` and compare a few travel times with Google Maps.

## How it decides

- `src/trips.ts` filters places before any model call. It keeps only the chosen ways to get around and the time limit. It drops places that will be closed on arrival. A walk longer than 8 minutes counts double in the rain. A rideshare has to save 10 minutes before it beats a walk.
- `src/debate.ts` runs the turns in a fixed order: Mo, Tony, Nonna, Penny, Tony, Nonna. Each turn is one streamed Claude call to `claude-opus-5-5` at low effort. Each character sees only its own evidence. The Clerk returns its ruling as JSON through structured outputs. The code fills in every travel fact and builds the Maps link.
- `npm test` runs the travel tests. `npm run typecheck` checks the types.

## Deploy

Deploy on Railway: create a service from this GitHub repo, set its root directory to `supper-court`, and add `ANTHROPIC_API_KEY` as a variable. Optional: `MAPBOX_TOKEN` (a public `pk.` token, URL-restricted to your domain) switches the map to Mapbox; without it the map uses the keyless OPNVKarte transit map. `railway.json` sets the start command and health check. `data/neighborhood.json` ships with the app, so the host never needs the Apify token.

The design rules are in `DESIGN.md`.
