# Loudstreets Games

A React, TypeScript, Vite, and Chakra UI site for small, shareable games. Krillion is the first game: build a timed quiz, set point values for accepted answers, play it, and present a live scoreboard. The game concept is inspired by [Deep Dive](https://github.com/Lionel-Messi-10/deep-dive); this app is an independent implementation.

## Run locally

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds the site. `npm run deploy` publishes `dist` to the `gh-pages` branch and writes the `games.loudstreets.com` custom domain. Pushes to `main` also build and publish through GitHub Actions.

## Shared hosting and presenter boards

GitHub Pages serves the static frontend. Shared game links, play counts, guesses, and presenter resets use Supabase; they cannot be persisted by GitHub Pages alone.

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL editor.
2. In the repository's **Settings → Secrets and variables → Actions**, add repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` using the project's URL and public anon key. These are public frontend values; never use a service-role key.
3. Pushes to `main` build with those variables and publish the site. For a local deploy, set them in the shell before `npm run deploy`.
4. Configure a DNS `CNAME` record for `games.loudstreets.com` pointing to `thom-nguyen.github.io`, then enable GitHub Pages for the `gh-pages` branch and set the custom domain to `games.loudstreets.com`.

Each hosted game gets a SHA-256 URL code and a presenter link at `/krillion/<code>/presenter`. The presenter board is readable by anyone with the game link; reset access is tied to a high-entropy owner token stored in the creating browser. The database stores only its SHA-256 hash. Game data expires 30 days after creation; the SQL cleanup schedule removes expired games and their associated run records. Players enter a username before starting. Starts are counted immediately, and completed rounds include the score and every guess in the presenter board. Reset permanently deletes all run records for that game.

The creator can export a standalone HTML game or a JSON game pack without configuring Supabase. Imports accept Krillion JSON packs.

## Data format

Game packs use `format: "krillion"` and `version: 1`. A question has accepted answers, optional aliases, and a category ID; that category determines the points awarded. Matching is case- and whitespace-insensitive.
