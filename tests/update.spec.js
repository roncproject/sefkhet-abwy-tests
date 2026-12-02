/**
 * New versions of the app and reloads (app issue #119).
 *
 * The app used to reload itself whenever a new service worker took over.
 * With Chrome DevTools' "Update on reload" ticked that happens on every load,
 * and the live site looped on 1 Dec 2026. Now a new version waits, a bar
 * asks the visitor, and a reload returns to the same view.
 */
import { test, expect, waitForMap, holds, DEVICE } from './fixtures.js';

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

/** Counts the main frame's navigations from now on. */
function countNavigations(page) {
  const counter = { n: 0 };
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) counter.n += 1; });
  return counter;
}

/** Waits until the page is controlled by the service worker. */
async function controlled(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
}

test.describe('with the service worker', () => {
  test.use({ serviceWorkers: 'allow' });

  /** Opens the app, then makes a new version appear, as after a deploy; returns the bar. */
  async function newVersion(page, stubNetwork) {
    await stubNetwork();
    await page.goto('/');
    await waitForMap(page);
    await controlled(page);
    // A new service worker for the same scope, as after a deploy. A test cannot
    // change the server's sw.js, and Playwright does not see the browser fetch
    // it, so the same file under another address stands in: to the browser it
    // is a new version, which installs and then waits.
    await page.evaluate(() => navigator.serviceWorker.register('/sw.js?version=2'));
    return page.getByRole('status').filter({ hasText: 'A new version is available' });
  }

  test('with Chrome\'s "Update on reload", the page does not reload by itself', async ({ page, context, stubNetwork }) => {
    await stubNetwork();
    await page.goto('/');
    await waitForMap(page);
    await controlled(page);

    // The same switch as DevTools → Application → Service workers → Update on reload.
    const cdp = await context.newCDPSession(page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: true });
    const navigations = countNavigations(page);
    await page.reload();
    await waitForMap(page);

    // Only the reload itself; before #119 the page went on reloading.
    await holds(page, 6_000, () => expect(navigations.n).toBe(1));
    await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: false });
  });

  test('Later hides the bar, and the page stays as it is', async ({ page, stubNetwork }) => {
    const navigations = countNavigations(page);
    const bar = await newVersion(page, stubNetwork);
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await bar.getByRole('button', { name: 'Later' }).click();
    await expect(bar).toBeHidden();
    expect(navigations.n).toBe(1);   // only the first load
  });

  test('a new version shows a bar, waits, and reloads when the visitor asks', async ({ page, stubNetwork }) => {
    const bar = await newVersion(page, stubNetwork);
    const navigations = countNavigations(page);
    await expect(bar).toBeVisible({ timeout: 15_000 });
    // Before #119 the page reloaded by itself here.
    await holds(page, 2_000, () => expect(navigations.n).toBe(0));

    await bar.getByRole('button', { name: 'Reload' }).click();
    await expect.poll(() => navigations.n, { timeout: 10_000 }).toBe(1);
    await waitForMap(page);
    // The new version was switched to: it no longer waits. (Which worker controls the
    // page afterwards depends on the stand-in's second address, so that isn't checked.)
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.scriptURL ?? ''))
      .not.toContain('version=2');
  });
});

test('a reload returns to the same view instead of the position', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  // Drag the map away from the device position.
  const box = await page.getByRole('application', { name: 'Map centred on your location' }).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  let seen = placesRequests.length;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 300, y - 200, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  const away = placesRequests.at(-1);
  expect(away.lon).not.toBeCloseTo(DEVICE.longitude, 3);

  seen = placesRequests.length;
  await page.reload();
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  const after = placesRequests[seen];
  expect(after.lon).toBeCloseTo(away.lon, 4);
  expect(after.lat).toBeCloseTo(away.lat, 4);
});

test('a new visit in another tab opens on the position, not on a kept view', async ({ page, context, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  const other = await context.newPage();
  const before = placesRequests.length;
  await other.goto('/');
  await waitForMap(other);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
  expect(placesRequests[before].lon).toBeCloseTo(DEVICE.longitude, 3);
});
