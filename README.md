# PawPath

PawPath is the demo web app for **Fjord Paws**, a small dog-walking business in Oslo. Ingrid Haugen runs it. Six walkers cover weekday walks for about eighty owners. This repository is the phone-first shell and the booking rules. The real screens are not built yet.

There is no backend. Demo data is seeded into `localStorage` in the browser. Nothing is sent to a server.

## Run locally

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:5173/pawpath/](http://localhost:5173/pawpath/). The `/pawpath/` path is the Vite `base`, the same path GitHub Pages will use.

The home screen is a placeholder. Use **Owner**, **Walker**, or **Admin** to switch role. There is no login.

```bash
npm run build
npm run preview
```

The preview is also served under `/pawpath/`.

## Tests

```bash
npm test
```

Vitest runs the pure rules in `src/rules.ts`, checks that the demo week in `src/seed.ts` obeys them, and checks that the seed is written to storage. `npm run build` typechecks and builds the Vite app.

## Prices and booking rules

**Price is per dog.** A booking’s `price` is the unit price times how many of that owner’s dogs are on it. The quote is stored on the booking and is not rewritten later.

| Walk | NOK per dog |
| --- | ---: |
| Group, 30 minutes | 199 |
| Group, 60 minutes | 299 |
| Solo, 60 minutes | 349 |

Change the numbers in `PRICE_NOK` in `src/rules.ts`. That object is the only price list. `src/rules.test.ts` records the current rates, and `src/seed.test.ts` records what the demo week owes, so those tests are updated in the same change. A group walk with one dog still costs the group rate. A solo walk is 60 minutes and exactly one dog, so that booking is 349 NOK. There is no 30-minute solo walk.

Two of Astrid’s dogs on a 60-minute group walk are one booking at 299 × 2 = 598 NOK.

Other rules, all in `src/rules.ts`:

- Walks run Monday to Friday, in the slots `8-10`, `11-13`, and `15-17`.
- A group walk holds at most 4 dogs. A solo walk holds exactly one.
- A dog with `soloOnly` can only join a solo walk. Any dog may take a solo walk.
- A dog is never booked on two walks in the same date and slot.
- One owner can put several of their own dogs on one group walk. Every dog on a booking belongs to that owner.
- Cancelling **strictly before 20:00 Europe/Oslo on the calendar day before the walk** is free: status `cancelled`, and the amount owed is 0. The stored quote stays, so the history still shows what the walk would have cost. At 20:00 or later the status is `late_cancel` and the full quote is owed.
- Only `booked` rows take a seat and hold a dog’s slot. `cancelled` and `late_cancel` free both.
- The monthly amount owed is the sum of `booked` and `late_cancel` bookings whose **walk date** falls in that month. Free cancels are left out. 30 November stays in November.

The demo week is Monday 30 November 2026 through Friday 4 December 2026: Ingrid, 6 walkers, 8 owners, 12 dogs (Freya and Storm are solo-only), and a week of bookings that follow these rules. Erik’s Thursday walk is a free cancel. Liv’s Friday walk is a late cancel.

## Project layout

- `src/types.ts` — Admin, Owner, Dog, Walker, Walk, Booking, CheckIn
- `src/rules.ts` — pure booking rules
- `src/seed.ts` — demo data
- `src/storage.ts` — `localStorage` seed (`pawpath.demo.v1`)
- `src/App.tsx` — placeholder shell and role switcher

Walks store `walkerName` as a snapshot, so a later rename of the walker does not rewrite history. Check-in photos are compressed data URLs. The seed has no check-ins yet.

Raising `SEED_VERSION` in `src/seed.ts` makes the next page load replace an older copy in `localStorage`.

## Deploy to GitHub Pages

Pushes to `main` run `.github/workflows/pages.yml`: install, `npm test`, `npm run build`, then `actions/configure-pages` (with `enablement: true`), `actions/upload-pages-artifact`, and `actions/deploy-pages`. Pull requests run the tests and the build only.

Vite’s `base` is `/pawpath/`. After a successful deploy the site is:

[https://iroottsar.github.io/pawpath/](https://iroottsar.github.io/pawpath/)

### One-time GitHub settings

1. **The repository has to be public** for GitHub Pages on a free plan. A private repo does not get a Pages site on the free plan.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow asks `actions/configure-pages` to enable Pages itself (`enablement: true`, source “GitHub Actions”). The default `GITHUB_TOKEN` is not allowed to create a Pages site. To let the workflow do that step, add a repository secret named `PAGES_TOKEN`: a classic PAT with the `repo` scope, or a fine-grained token with Administration write and Pages write. Without that secret, set the source to GitHub Actions yourself once. The configure step is allowed to fail so a missing token does not discard the build.
3. Merge to `main` (or run the **Pages** workflow by hand on `main`). The first deploy can take a minute. If GitHub creates a `github-pages` environment and asks you to approve it, approve that run.

Actions are on by default. The workflow does not run a deploy from a pull request.
