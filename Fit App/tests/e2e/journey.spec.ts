// End-to-end against the production build (npm run build && npm run preview).
// Covers: first-run set-up, making a plan, logging a session, passcode lock,
// backup download, working with the network off, and that the page makes no
// requests to other sites.
import { expect, test, type Page } from '@playwright/test';

async function setUp(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /kit you own/ })).toBeVisible();

  await page.getByRole('link', { name: 'Tell us about you' }).click();
  await page.getByLabel('Year you were born').fill('1990');
  await page.getByLabel('I am 18 or over').check();
  await page.getByLabel('Height (cm)').fill('172');
  await page.getByLabel('Weight (kg)').fill('70');
  await page.getByRole('button', { name: 'Save' }).click();

  await page.getByRole('link', { name: 'Answer the health questions' }).click();
  await page.getByLabel('I agree to my health information').check();
  await page.getByRole('button', { name: 'Save health check' }).click();

  await page.getByRole('link', { name: /Add the kit/ }).click();
  await page.getByLabel('Item').selectOption({ label: 'Kettlebell' });
  await page.getByLabel('Lightest (kg, optional)').fill('8');
  await page.getByLabel('Heaviest (kg, optional)').fill('16');
  await page.getByRole('button', { name: 'Add to kit' }).click();
  await expect(page.getByText('Kettlebell', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Goals' }).click();
  await page.getByLabel('What do you want?').selectOption('BUILD_STRENGTH');
  await page.getByRole('button', { name: 'Add goal' }).click();
  await page.getByRole('button', { name: 'Make a plan' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1' })).toBeVisible();
}

test('set up, make a plan and log a session', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol.startsWith('http')) foreign.push(url.host);
  });

  await setUp(page);
  await expect(page.getByText(/Kettlebell/).first()).toBeVisible();

  await page.getByText('Log this session').first().click();
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Logged. Nice work.')).toBeVisible();

  expect(foreign).toEqual([]);
});

test('passcode locks the app and a wrong passcode is refused', async ({ page }) => {
  await setUp(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('New passcode', { exact: true }).fill('correct horse');
  await page.getByLabel('New passcode again').fill('correct horse');
  await page.getByRole('button', { name: 'Set passcode' }).click();
  await expect(page.getByText('Passcode set.')).toBeVisible();

  await page.getByRole('button', { name: 'Lock' }).click();
  await page.getByLabel('Passcode').fill('wrong horse');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toHaveText('That passcode is not right.');

  await page.reload();
  await page.getByLabel('Passcode').fill('correct horse');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('link', { name: 'Fitness planner' })).toBeVisible();
});

test('saves a protected backup file that does not contain readable health answers', async ({ page }) => {
  await setUp(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Passcode for this file').fill('backup phrase');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save backup' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^fitness-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const text = await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  expect(text).toContain('"encrypted": true');
  expect(text).not.toMatch(/screening|Kettlebell|BUILD_STRENGTH/);
});

test('works with the network off after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service worker offline mode is checked in Chromium');
  await setUp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // let the service worker take control
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('link', { name: 'Plans' }).click();
  await expect(page.getByRole('link', { name: /strength/i })).toBeVisible();
});

test('the built page carries a strict Content Security Policy', async ({ page }) => {
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain('unsafe-inline');
});
