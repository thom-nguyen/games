# Loudstreets Games

A React, TypeScript, Vite, and Chakra UI site for small, shareable games. Krillauren is the first game: create a timed descent where accepted answers add depth, retries keep the clock running, and players can explore all answers after surfacing. The interaction flow is inspired by [Deep Dive](https://github.com/Lionel-Messi-10/deep-dive); this app is an independent implementation.

## Run locally

```powershell
npm install
npm run dev
```

`npm run build` type-checks and builds the site. `npm run deploy` publishes `dist` to the `gh-pages` branch and writes the `games.loudstreets.com` custom domain. Pushes to `main` also build and publish through GitHub Actions.

## Local sharing and presenter boards

There is no backend or database. A new share link has the form `/krillauren/<6-character-code>#<game-data>`: the code is a shortened SHA-256 digest and the fragment carries the game itself. Copy the full link, including everything after `#`. Short codes are checked for collisions in the creator's browser, but without a server they cannot be globally reserved. Legacy `/krillion/` links with their original 64-character codes remain supported. Links expire in 30 days when opened in this app; this is a client-side expiry, not a tamper-proof access control. The game and its runs are stored in that browser's local storage.

Browser storage is private to each browser profile and does not sync. Players can export a completed score as a JSON receipt, then the presenter can import those receipts from the presenter board. Imported scores are editable/trust-based, not verified by a server. Reset clears only the local and imported runs visible in that browser.

The creator can also export a standalone HTML game or a Krillauren JSON pack. Those files can be moved manually between browsers; no shared live scoreboard is available without a server.

GitHub Pages serves the static frontend on `games.loudstreets.com`. A `404.html` fallback keeps direct game and presenter links working, and pushes to `main` deploy the site through GitHub Actions.

## Data format

Game packs continue to use the legacy `format: "krillion"` and `version: 1` identifiers so existing exports and links remain compatible. A question has accepted answers, optional aliases, and a category ID; that category determines the points awarded. Matching is case- and whitespace-insensitive.
