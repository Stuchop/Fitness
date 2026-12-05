# ARCHITECTURE.md — Personal Fitness Planner (offline)

> Status: **v2.0.0 built.** Release candidate for review. Replaces the online, Claude-powered family design (v1.0.0-rc.1).
> Last updated: 2026-11-28

## 1. Overview

A personal training-plan app that runs entirely on one person's own device. Each family member installs their own copy. There's no server, no account, no sign-in and no AI: plans come from a built-in rules engine, and all data stays on the device.

- **Who:** individuals (adults, 18+), one person per install.
- **What:** profile, health check, goals, equipment (built-in list or own items) → multi-week training plan → per-session feedback.
- **Scope:** training only; no diet, supplement or medication advice.
- **Cost:** £0. No API, no database service, no running costs.

**Core principle:** the planner proposes, the safety rules decide. Every generated plan must pass `PlanOutputSchema` and `checkPlanAgainstRules` before it's saved or shown. A plan that fails is never displayed.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Client-only app** (static files), installable to the home screen, works offline after first open | No server means no secrets, no accounts and nothing to run |
| D2 | **One person per install**; no multi-profile hub | Matches individual use; nobody can browse another person's data |
| D3 | **Rules-based planner** replaces Claude | Fully offline, free, predictable, and testable exhaustively |
| D4 | **Data in the browser's IndexedDB** on that device; the person can ask the browser to keep it (persistent storage) | Private by default; nothing leaves the device |
| D5 | **Optional passcode.** When set, *every* record is encrypted, the app locks after 10 min idle, and wrong guesses trigger a growing lock-out. No recovery if forgotten | Protects shared devices; personal phones also rely on the device lock |
| D6 | **Backup = export to a JSON file**, optionally protected with its own passcode (on by default); **import** replaces everything after strict validation and a summary | Moving devices and recovering from cleared browser data, with no cloud |
| D7 | **Share a plan** by Print / Save as PDF. Print hides app controls, session logging and the health-derived "kept gentle" note | Lets people show a plan without exposing their health check |
| D8 | **Hosting:** any static host. Recommended **GitHub Pages** (workflow included) or **Vercel** static (headers in `vercel.json`). **Not itch.io** | itch.io shares browser storage between all its games, and iPad blocks storage inside its frames |
| D9 | Adults only; training only; same safety thresholds as v1 | Unchanged product guard rails |
| D10 | No analytics, telemetry, error-reporting service, web fonts or third-party requests | Offline and private; the CSP blocks all external connections |
| D11 | **HashRouter** and `base: './'` | Works from any sub-path (GitHub Pages project sites) with no server rewrites |

## 3. Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Build | Vite 7 + TypeScript (strict) | Outputs plain static files to `dist/` |
| UI | React 19 + React Router 7 | System font stacks; no external assets |
| Validation | Zod 4 | Forms, stored records (on read and write) and imported backups |
| Storage | IndexedDB via `idb` | DB `personal-fitness-planner`, version 1, one object store per record type |
| Encryption | Web Crypto: PBKDF2-SHA-256 (600,000 iterations) → AES-256-GCM | Non-extractable key, in memory only |
| Offline | `vite-plugin-pwa` (precache all assets, prompt to update) | No runtime caching; the app never fetches after install |
| Tests | Vitest, `fake-indexeddb`, Testing Library, Playwright | Section 9 |

Runtime dependencies: React, React DOM, React Router, Zod and `idb` only.

## 4. Folder structure (as built)

```
personal-fitness-planner/
├── index.html                     # no inline scripts; CSP meta injected at build
├── public/                        # icon.svg, icon-192/512 + maskable PNGs, robots.txt (disallow all)
├── src/
│   ├── main.tsx · vite-env.d.ts
│   ├── app/
│   │   ├── App.tsx                # HashRouter, storage gate, nav, routes
│   │   ├── store.tsx              # StoreProvider: open DB, lock state, 10-min idle auto-lock
│   │   ├── errors.ts              # safe user messages; logs name/message only
│   │   ├── labels.ts · ui.tsx · UpdatePrompt.tsx · styles.css (incl. print CSS)
│   │   └── screens/               # Home, AboutYou, HealthCheck, Goals, Kit, Plans, PlanView,
│   │                              # Settings, Unlock, NotFound
│   ├── domain/
│   │   ├── validation/            # Zod schemas: enums, common, profile, health, goals,
│   │   │                          # equipment, plans, records (stored shapes)
│   │   ├── safety-rules.ts        # readiness checks, constraints, eligibility, plan post-check
│   │   ├── exercises.ts           # ~65 exercises with cues, patterns, roles, contraindications
│   │   ├── catalog.ts             # 14 built-in equipment items
│   │   └── planner/               # rng, templates, select, dose, progression, generate
│   └── storage/
│       ├── backend.ts             # Backend interface + MemoryBackend (tests)
│       ├── idb-backend.ts         # IndexedDB backend, atomic batches, persistent storage
│       ├── crypto.ts              # key derivation, encrypt/decrypt with AAD
│       ├── vault.ts               # passcode, lock, lock-out, encrypt-on-write, atomic re-key
│       ├── repository.ts          # typed, validated access; limits; duplicates
│       ├── backup.ts              # export / read (validate) / restore
│       └── errors.ts              # StorageError codes
├── tests/
│   ├── fixtures/ · setup.ts
│   ├── unit/                      # validation, safety-rules, planner, storage, idb-backend
│   ├── component/                 # screens (Testing Library, in-memory backend)
│   └── e2e/                       # Playwright against the production build
├── .github/workflows/             # ci.yml, deploy.yml (GitHub Pages)
├── vite.config.ts · vitest.config.ts · playwright.config.ts · tsconfig.json · vercel.json
└── README.md · ARCHITECTURE.md · DEPLOYMENT.md · USER-GUIDE.md
```

**No API routes, environment variables or secrets.** There is no `.env.example` because the app has no configuration.

## 5. Data model (IndexedDB `personal-fitness-planner`, version 1)

Every record is validated with a strict Zod schema when written **and** when read. A record that fails decryption or validation is skipped, counted, and reported in Settings; it is never rendered.

| Store | Key | Contents | Limit |
|---|---|---|---|
| `meta` | `"meta"` | `schemaVersion`, `createdAt`, `locked` (passcode set), `kdf {salt, iterations}`, `verifier` (encrypted known value), `lastBackupAt`, `failedUnlocks`, `lockoutUntil` | 1 |
| `profile` | `"me"` | birth year, sex?, height, weight, fitness level, activity level, days/week, minutes/session, units | 1 |
| `health` | `"me"` | screening answers, conditions, injuries, clinician clearance, consent version + date | 1 |
| `goals` | uuid | type, target value/unit, target date, priority, status | 5 active |
| `equipment` | uuid | `source: catalog` (slug) **or** `custom` (name, category); quantity, location, load range | 50 |
| `plans` | uuid | goal id, title, weeks, content (`PlanOutputSchema`), status, `generatorVersion`, `seed`, `inputHash` | 200 |
| `feedback` | uuid | plan id, session ref (`wN-sM`), difficulty 1–5, pain + area | 5,000 |

**With a passcode**, every record except `meta` is stored as `{ enc: 1, iv, ct }` (AES-256-GCM, AAD = `"<store>:<key>"`, so records can't be swapped between keys or stores). Setting, changing or removing the passcode re-writes every record and `meta` in **one atomic transaction**.

**Lock-out:** 5 free attempts, then 30 s × 2ⁿ, capped at 15 minutes; persisted in `meta` so reloading doesn't reset it.

## 6. Plan generation (rules engine, `GENERATOR_VERSION 2.0.0`)

```
generatePlan(input)
  ├─ checkReadiness: profile + health + current consent; age ≥ 18; "medically supervised
  │   only" blocks; other screening "yes" needs clinician clearance; weight-loss limits
  │                                                     → { ok: false, code, message }
  ├─ deriveConstraints: max RPE, max sets, sessions/week, minutes, excluded areas, reduced intensity
  ├─ eligibleExercises: level, contraindicated areas, owned kit (custom items by category)
  ├─ template per goal → slots by movement pattern; similar-pattern fallbacks if a slot is empty
  ├─ select: seeded shuffle (FNV-1a of inputs + variant); rotate every 2 weeks; prefer owned kit
  ├─ dose by goal/style/level (capped), loads from the item's range by level
  ├─ progression: +1 rep or +10 % time per week; every 4th week easier (70 % volume, RPE −1)
  ├─ fit to session minutes (drop accessories, then sets)
  └─ PlanOutputSchema + checkPlanAgainstRules must both pass, or nothing is returned
```

Deterministic: same inputs → same plan. "Shuffle exercises" uses a random `variant` (1–1000), makes a new plan and archives the old one. All plan text comes from fixed phrases; no user text is ever placed in a plan.

## 7. Security and privacy

No server means no authentication, cross-user access, CSRF or SSRF. Remaining risks and controls:

1. **Someone else using the device.** Optional passcode (6–128 chars, NFKC-normalised); everything encrypted at rest; key non-extractable and in memory only; forgotten on lock, reload or 10 min idle; persistent lock-out after repeated failures. Locked reads and writes throw `LOCKED`.
2. **Malicious or corrupted backup file.** ≤ 2 MB checked before reading; `JSON.parse` (no eval); strict envelope and record schemas (unknown keys, including `__proto__`, rejected); format and version checked; IDs unique; plan → goal and feedback → plan references checked; summary shown; replace is one atomic write; a rejected file changes nothing.
3. **Script injection.** React escaping only; no `dangerouslySetInnerHTML`; custom names restricted to a safe character set. Build-time CSP:
   `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'` (+ `frame-ancestors 'none'` and other headers via `vercel.json`). The build fails if an inline script appears.
4. **Supply chain.** Five runtime dependencies, lockfile, `npm audit` in CI, and a CI step that fails if the build references external hosts.
5. **Losing data.** Persistent-storage request, a backup reminder after 30 days, confirmations before deleting a plan, and typed `DELETE` before deleting everything.

Not collected or sent anywhere: name, email, IP or usage data. Errors are logged to the browser console as name/message only, never record contents.

**Physical safety:** health screening, clinician-clearance gate, conservative effort and set caps, injury-aware exclusion, pain-report advice, and a safety notice on every plan.

## 8. Error handling

`StorageError` codes (each with a plain-English message): `VALIDATION_FAILED` (with per-field messages), `NOT_FOUND`, `DUPLICATE`, `LIMIT_REACHED`, `LOCKED`, `WRONG_PASSCODE`, `TOO_MANY_ATTEMPTS`, `PASSCODE_ALREADY_SET`, `NO_PASSCODE`, `DAMAGED_DATA`, `IMPORT_INVALID`, `IMPORT_NEEDS_PASSCODE`, `STORAGE_UNAVAILABLE`. Planner refusals are returned values (`ONBOARDING_INCOMPLETE`, `SAFETY_BLOCKED`, `GENERATION_FAILED`), not exceptions. No empty `catch` blocks.

## 9. Testing

| Project rule | Offline equivalent |
|---|---|
| Happy paths | Planner, storage, backup and every screen journey |
| Invalid input (400) | `VALIDATION_FAILED` / `IMPORT_INVALID` with field messages |
| Unauthorised (401) | `LOCKED`, `WRONG_PASSCODE`, `IMPORT_NEEDS_PASSCODE`; tampered or swapped ciphertext → `DAMAGED_DATA` |
| Forbidden (403) | `TOO_MANY_ATTEMPTS` lock-out; `LIMIT_REACHED` |

- **Unit:** validation (107), safety rules (19), planner incl. 2,000-run property tests (14), storage: vault, repository, backup (50), IndexedDB backend (2).
- **Component:** Kit, About you, Goals, Unlock/lock-out/idle lock, Settings.
- **E2E (Playwright, Chromium + iPhone WebKit):** full journey, no third-party requests, passcode lock, encrypted backup download, offline reload, CSP present.
- **CI:** type-check, `npm audit`, tests with coverage thresholds (domain 90 % lines, storage 90 % lines), build, external-URL scan, Playwright.

## 10. Hosting and updates

`npm run build` → publish `dist/`. GitHub Pages deploys automatically after CI passes on `main`. Each person opens the link once on their own device and adds it to the home screen. Updates download in the background and show "A new version is ready" with **Update now / Later**; they never apply mid-session. Future schema changes bump `DB_VERSION` and add an upgrade step; existing data is never dropped.

## 11. Known limits (accepted)

- Plans are rule-based, so less tailored than AI for unusual goals or kit.
- No sync between devices; use backup and restore to move.
- Clearing browser data deletes everything unless there's a backup.
- A forgotten passcode can't be recovered.
- Safari may clear website data after weeks without use unless the app is on the Home Screen.
- Imperial units affect how loads are shown; height and weight are entered in metric.
