# Personal Fitness Planner

A private training-plan app that runs entirely on your own phone or computer. Tell it about yourself, your health, your goal and the kit you own, and it builds a week-by-week plan. No account, no server, no AI, and nothing leaves the device.

- One person per install. Each family member opens the link on their own device.
- Works offline after the first visit, and can be added to the home screen.
- Optional passcode encrypts everything on the device.
- Backups are a single file you keep yourself.

Version 2.0.0. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design, [DEPLOYMENT.md](DEPLOYMENT.md) to publish it and [USER-GUIDE.md](USER-GUIDE.md) for people using it.

## Quick start

Needs Node.js 22 or later.

```bash
npm install
npm run dev          # http://localhost:5173
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server (no CSP, no service worker) |
| `npm run build` | Type-check, then build static files to `dist/` with CSP and service worker |
| `npm run preview` | Serve `dist/` at http://localhost:4173 |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit and component tests (Vitest) |
| `npm run test:coverage` | Same, with coverage thresholds |
| `npm run test:e2e` | Playwright against the built app (run `npx playwright install` once) |
| `npm run check` | Everything CI runs |

## Configuration

None. There are no environment variables, API keys or secrets, so there is no `.env` or `.env.example`.

## Data stored (IndexedDB, on the device only)

| Store | Holds |
|---|---|
| `meta` | Passcode settings (salt, verifier), lock-out counter, last backup date |
| `profile` | Birth year, height, weight, fitness and activity level, time available, units |
| `health` | Screening answers, conditions, injuries, clinician clearance, consent |
| `goals` | Up to 5 active goals |
| `equipment` | Up to 50 items, from the built-in list or your own |
| `plans` | Generated plans (up to 200) |
| `feedback` | Logged sessions |

With a passcode set, every record except `meta` is AES-256-GCM encrypted.

## Routes (screens)

`#/` Today · `#/about-you` · `#/health` · `#/goals` · `#/kit` · `#/plans` · `#/plans/:id` · `#/settings`

There are no API routes.

## Project layout

```
src/app        screens, shell, styles
src/domain     validation schemas, safety rules, exercise library, planner
src/storage    IndexedDB, encryption, repository, backups
tests          unit, component, e2e
```

## Security in brief

- All input validated with strict Zod schemas at the boundary, and again when read back from storage or a backup.
- No `dangerouslySetInnerHTML`; build-time Content Security Policy with no inline scripts and `connect-src 'self'`.
- PBKDF2 (600k iterations) + AES-256-GCM, key never stored, auto-lock after 10 minutes, growing lock-out after 5 wrong passcodes.
- Backups are size-capped, strictly validated, cross-checked and summarised before they replace anything.

## Not medical advice

The app gives general exercise ideas for adults. It is not a substitute for advice from a doctor or physiotherapist.
