# Loudstreets Games

A React, TypeScript, Vite, and Chakra UI site for small, shareable games. Krillion is the first game: build a timed quiz, set point values for accepted answers, play it, and present a live scoreboard. The game concept is inspired by [Deep Dive](https://github.com/Lionel-Messi-10/deep-dive); this app is an independent implementation.

## Run locally

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds the site. `npm run deploy` publishes `dist` to the `gh-pages` branch and writes the `games.loudstreets.com` custom domain. Pushes to `main` also build and publish through GitHub Actions.

## Local sharing and presenter boards

There is no backend or database. A share link has the form `/krillion/<sha256>#<game-data>`: the path contains a SHA-256 game code and the fragment carries the game itself. Copy the full link, including everything after `#`. Links expire in 30 days when opened in this app; this is a client-side expiry, not a tamper-proof access control. The game and its runs are stored in that browser's local storage.

Browser storage is private to each browser profile and does not sync. Players can export a completed score as a JSON receipt, then the presenter can import those receipts from the presenter board. Imported scores are editable/trust-based, not verified by a server. Reset clears only the local and imported runs visible in that browser.

The creator can also export a standalone HTML game or a Krillion JSON pack. Those files can be moved manually between browsers; no shared live scoreboard is available without a server.

GitHub Pages serves the static frontend on `games.loudstreets.com`. A `404.html` fallback keeps direct game and presenter links working, and pushes to `main` deploy the site through GitHub Actions.

## Data format

Game packs use `format: "krillion"` and `version: 1`. A question has accepted answers, optional aliases, and a category ID; that category determines the points awarded. Matching is case- and whitespace-insensitive.
