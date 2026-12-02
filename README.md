# PawPath

PawPath is the demo web app for **Fjord Paws**, a small dog-walking business in Oslo. Ingrid Haugen runs it. Six walkers cover weekday walks for about eighty owners. Owners can book a weekday walk, cancel it, and see what they owe. Walkers see today and check walks in and out. Ingrid’s week schedule assigns the walkers.

There is no backend. Demo data is seeded into `localStorage` in the browser. Nothing is sent to a server.

## Run locally

You need Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open [http://localhost:5173/pawpath/](http://localhost:5173/pawpath/). The `/pawpath/` path is the Vite `base`, the same path GitHub Pages will use.

Use the grey **Owner · Walker · Admin** switch at the top. There is no login. **Reset demo data** in that strip rebuilds the seed for today.

**Owner.** Pick someone from **Viewing as**, then **Book**, **My walks**, or **This month**. A slot that has already ended today is hidden. One that has started can no longer be booked.

**Walker.** The same **Viewing as** list is the six walkers. Jonas Berg is the useful demo on a weekday: his morning walk is marked **Changed** until you tap the card, midday is **In progress** (check out needs a photo), and the afternoon walk is **Walked ✓**. Tap a dog’s chip to read that owner’s note. **Week** lists the rest of this week. On a Saturday or Sunday, Today is empty and Week still shows the weekday walks.

**Admin.** The schedule is a week grid: three slot rows (08–10, 11–13, 15–17) and Monday–Friday columns. Arrows move the week. A yellow block has no walker. **Assign ▾** lists the walkers; anyone already on another walk in that slot is greyed out, and choosing them shows why without saving. The pill in the header counts those blocks and can hide the assigned ones. When every walk has a walker it turns green.

```bash
npm run build
npm run preview
```

The preview is also served under `/pawpath/`.

## Tests

```bash
npm test
```

Vitest runs the pure rules in `src/rules.ts`, checks that the demo in `src/seed.ts` obeys them, checks storage, and renders the owner, walker, and admin screens with Testing Library and jsdom. `npm run build` typechecks and builds the Vite app.

## Prices and booking rules

**The first dog pays the list price. Each extra dog from the same owner on the same walk is 100 NOK less** (`EXTRA_DOG_DISCOUNT_NOK`). A booking’s `price` is that total, stored when the booking is created. Later changes to other bookings do not rewrite it.

| Walk | First dog | Each extra dog |
| --- | ---: | ---: |
| Group, 30 minutes | 199 | 99 |
| Group, 60 minutes | 299 | 199 |
| Solo, 60 minutes | 349 | — |

A solo walk is 60 minutes and exactly one dog, so that booking is 349 NOK and the extra-dog discount does not come up. A group walk with one dog is still the group rate. Examples:

- 60-minute group, 2 dogs on one booking: 299 + 199 = **498**
- 30-minute group, 2 dogs on one booking: 199 + 99 = **298**
- 60-minute group, 4 dogs on one booking: 299 + 3 × 199 = **896**
- Solo, one dog: **349**

If the owner already has a `booked` booking on that walk, a second booking has no full-price dog. Every dog on it is an extra dog. A `cancelled` or `late_cancel` row does not count, so a new booking made after those can pay full price for its first dog again.

If the booking that held the full-price dog is cancelled later, the other booking keeps the price it was given. Fjord Paws does not move the full price onto the remaining dogs. A free cancel of the 299 booking leaves the extra dog at 199 owed. A late cancel still owes the stored 299, plus the stored 199.

Change `PRICE_NOK` and `EXTRA_DOG_DISCOUNT_NOK` in `src/rules.ts`. Those are the only price settings. `src/rules.test.ts` records the current rates, and the seed is priced with `quoteBookingPrice`, so a price change has to keep the generated bookings in step.

Two of Astrid’s dogs on a 60-minute group walk are one booking at 498 NOK. Liv’s two dogs on a 30-minute group walk are 298 NOK.

Other rules, all in `src/rules.ts`:

- Walks run Monday to Friday, in the slots `8-10`, `11-13`, and `15-17`.
- A group walk holds at most 4 dogs. A solo walk holds exactly one.
- A dog with `soloOnly` can only join a solo walk. Any dog may take a solo walk.
- A dog is never booked on two walks in the same date and slot.
- A walker is never on two walks in the same slot on the same day. The screen says “This walker already has a walk in that time slot.”
- One owner can put several of their own dogs on one group walk. Every dog on a booking belongs to that owner.
- Cancelling **strictly before 20:00 Europe/Oslo on the calendar day before the walk** is free: status `cancelled`, and the amount owed is 0. The stored quote stays, so the history still shows what the walk would have cost. At 20:00 or later the status is `late_cancel` and the full quote is owed. Cancelling a booking that is already `cancelled` or `late_cancel` leaves it unchanged.
- Only `booked` rows take a seat and hold a dog’s slot. `cancelled` and `late_cancel` free both.
- The monthly amount owed is the sum of `booked` and `late_cancel` bookings whose **walk date** falls in that month. Free cancels are left out. 30 November stays in November. A stored price that is negative, NaN, or otherwise not a finite number of 0 or more counts as 0 owed, so one bad row cannot credit the owner or turn the month total into NaN.

The demo is generated from the clock in Europe/Oslo (`buildDemoData(now)` in `src/seed.ts`). The ten weekdays before today are finished walks: each still-owed booking stays `booked`, the check-in has a start and an end, and at least two of those check-ins include a photo and a note. The next five weekdays, the same days the booking screen offers, are still ahead. One of those group walks is full, some still have free seats, and one walk has no walker yet. A second walk in that same slot is already assigned, so the schedule can show a walker who is busy. A free cancel and a late cancel are included so the month total has both. On a weekday, Jonas has three walks today (newly assigned, in progress, and done) and Kari has another morning walk. Tests pass a fixed `now`, including a Saturday, a day in January 2027, and a time just after midnight in Oslo.

## Project layout

- `src/types.ts` — Admin, Owner, Dog, Walker, Walk, Booking, CheckIn
- `src/rules.ts` — pure booking and assignment rules
- `src/seed.ts` — demo data (`SEED_VERSION` 5)
- `src/storage.ts` — `localStorage` seed (`pawpath.demo.v1`), with the Oslo day it was built for
- `src/seen.ts` — what each walker last opened, also in `localStorage`
- `src/photo.ts` — compress a check-out photo in the browser
- `src/App.tsx` — role switcher, logo bar, and the three screens
- `src/booking.ts` — booking, cancel, and the month total, all through `src/rules.ts`
- `src/staff.ts` — assign a walker, check in, and check out
- `src/components/` — owner, walker, and admin screens

Walks store `walkerName` as a snapshot, so a later rename of the walker does not rewrite history. Check-out photos are JPEG data URLs, scaled so the long edge is about 800px and the file is about 200KB or less. A full `localStorage` shows “This phone is out of space, so that wasn't saved.” The walk still shows for this visit. `public/logo-mark.svg` is the stand-in header mark; replace that one file when the client logo arrives.

Each save is marked modified. Opening the app on a new Oslo day replaces the stored demo with a seed for that day, so Monday does not keep Sunday’s “today”. Raising `SEED_VERSION` in `src/seed.ts` does the same for an older copy. Every booking, cancel, assignment, and check-in re-reads storage first, and a `storage` event from another tab reloads this one.

## Deploy to GitHub Pages

Pushes to `main` run `.github/workflows/pages.yml`: install, `npm test`, `npm run build`, then `actions/configure-pages` (with `enablement: true`), `actions/upload-pages-artifact`, and `actions/deploy-pages`. Pull requests run the tests and the build only.

Vite’s `base` is `/pawpath/`. After a successful deploy the site is:

[https://iroottsar.github.io/pawpath/](https://iroottsar.github.io/pawpath/)

### One-time GitHub settings

1. **The repository has to be public** for GitHub Pages on a free plan. A private repo does not get a Pages site on the free plan.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.** The workflow asks `actions/configure-pages` to enable Pages itself (`enablement: true`, source “GitHub Actions”). The default `GITHUB_TOKEN` is not allowed to create a Pages site. To let the workflow do that step, add a repository secret named `PAGES_TOKEN`: a classic PAT with the `repo` scope, or a fine-grained token with Administration write and Pages write. Without that secret, set the source to GitHub Actions yourself once. The configure step is allowed to fail so a missing token does not discard the build.
3. Merge to `main` (or run the **Pages** workflow by hand on `main`). The first deploy can take a minute. If GitHub creates a `github-pages` environment and asks you to approve it, approve that run.

Actions are on by default. The workflow does not run a deploy from a pull request.
