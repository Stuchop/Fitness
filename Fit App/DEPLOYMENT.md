# DEPLOYMENT.md — Publishing the app

The app is a folder of static files. Any static host works. There's nothing to configure, no database and no secrets.

> **Don't use itch.io.** All itch.io games share one browser storage area, so other games could read or wipe this app's data, and iPad blocks storage inside itch.io's frames.

## Before you publish

```bash
npm ci
npm run check        # type-check, tests with coverage, build, Playwright
```

All of it must pass. CI runs the same steps on every push.

## Option A: GitHub Pages (recommended, free)

1. Create a **public** GitHub repository and push this project to `main`. The repo holds code only; nobody's data is ever in it.
2. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main`. The **CI** workflow runs; when it passes, **Deploy to GitHub Pages** publishes `dist/`.
4. The address is shown on the workflow run and in Settings → Pages, for example `https://<your-user>.github.io/<repo>/`.

The app uses relative paths and hash URLs, so it works from that sub-folder without changes.

**Limits on GitHub Pages:** it can't set response headers, so `frame-ancestors` (anti-framing) and the extra headers in `vercel.json` don't apply. The CSP still applies through the `<meta>` tag in the built page. For a family app this is acceptable; use Vercel if you want the headers too.

## Option B: Vercel (free Hobby plan)

1. Import the repository in Vercel. It detects Vite; `vercel.json` sets the build command and output folder.
2. No environment variables are needed.
3. Deploy. `vercel.json` adds `Content-Security-Policy` (with `frame-ancestors 'none'`), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and `X-Robots-Tag`, and stops `sw.js` being cached.

## Option C: anywhere else

Run `npm run build` and upload the contents of `dist/`. The host must serve over **HTTPS** (needed for the service worker and Web Crypto) and should serve `sw.js` without long caching.

## Sharing it with the family

Send the link. Each person opens it **on their own device**, then:

- **iPhone/iPad:** open in Safari → Share → **Add to Home Screen**. This also stops Safari clearing the data after weeks without use.
- **Android:** Chrome menu → **Install app** (or Add to Home screen).
- **Computer:** Chrome or Edge shows an install icon in the address bar.

Ask everyone to set a passcode if they share the device, and to save a backup now and then (the app reminds them after 30 days).

## Updates

Push to `main`. CI runs and, if it passes, the new version deploys. Each person's app downloads it in the background and shows **A new version is ready** with **Update now** or **Later**. Their data stays on their device.

If you ever change how data is stored, bump `DB_VERSION` in `src/storage/idb-backend.ts` and add an upgrade step. Never remove existing stores or fields without a migration.

## Rolling back

Re-run the deploy workflow from an earlier commit (**Actions → Deploy to GitHub Pages → Run workflow**) or redeploy an earlier build in Vercel. Data on people's devices isn't affected.

## Release checklist

- [ ] `npm run check` passes locally and in CI
- [ ] `npm audit --omit=dev` shows no high or critical issues
- [ ] Opened the deployed link on an iPhone and an Android phone, installed it, went offline, reloaded
- [ ] Made a plan, logged a session, set a passcode, locked and unlocked
- [ ] Saved a protected backup, restored it on another device
- [ ] Printed a plan and checked it shows no health details
