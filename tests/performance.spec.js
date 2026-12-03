/**
 * How fast the map opens and answers, measured in the browser with every
 * network call stubbed (app issue #111, layer 2). The stubs answer at once,
 * so these numbers are the app's own work: loading its scripts, starting the
 * map, drawing and asking for data. Slow servers are not part of it.
 *
 * The limits are generous on purpose: CI runners draw the map without a
 * graphics card, and a limit that is too tight would make a flaky test. They
 * catch a real slowdown, such as a change that makes the map wait seconds
 * before it asks for data. Each run prints its numbers, so a trend can be
 * followed in the CI log.
 */
import { test, expect, waitForMap, DEVICE } from './fixtures.js';

// Upper limits, in milliseconds from the start of the page load.
const LIMITS = {
  firstPaint: 5_000,      // largest contentful paint: the top bar and its text
  mapReady: 8_000,        // the map's controls are there
  firstTiles: 8_000,      // the first map tiles have arrived
  firstData: 9_000,       // the first request for places or counts
  afterPan: 2_000,        // from letting go of a drag to the request for the new view
};

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

/** When the first resource whose address contains `part` started or ended, or null. */
const resourceTime = (page, part, field) => page.evaluate(({ part, field }) => {
  const entry = performance.getEntriesByType('resource').find((e) => e.name.includes(part));
  return entry ? Math.round(entry[field]) : null;
}, { part, field });

test('the map opens, shows tiles and asks for data within the time limits', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  // Collect the largest contentful paint from the start of the load.
  await page.addInitScript(() => {
    window.lcp = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.lcp = Math.round(entry.startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });

  await page.goto('/');
  await waitForMap(page);
  const mapReady = Math.round(await page.evaluate(() => performance.now()));
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  await expect.poll(() => resourceTime(page, 'tile.openstreetmap.org', 'responseEnd')).not.toBeNull();

  const measured = {
    firstPaint: await page.evaluate(() => window.lcp),
    mapReady,
    firstTiles: await resourceTime(page, 'tile.openstreetmap.org', 'responseEnd'),
    firstData: await resourceTime(page, '/api/places', 'startTime'),
  };
  console.log('Page load (ms):', JSON.stringify(measured));

  expect(measured.firstPaint, 'largest contentful paint').toBeGreaterThan(0);
  for (const [name, ms] of Object.entries(measured)) {
    expect(ms, name).toBeLessThanOrEqual(LIMITS[name]);
  }
});

test('after a drag, the map asks for the new view within the time limit', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  const box = await page.getByRole('application', { name: 'Map centred on your location' }).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  // The release is timed in the page, at the pointerup itself.
  await page.evaluate(() => {
    window.addEventListener('pointerup', () => { window.releasedAt = performance.now(); }, { capture: true, once: true });
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y - 100, { steps: 5 });
  await page.mouse.up();
  const releasedAt = await page.evaluate(() => window.releasedAt);
  expect(releasedAt, 'the release was seen').toBeGreaterThan(0);

  // Wait for a request that started after the release. Counting requests is
  // not enough: a late one from the first load could start during the drag
  // (app #118: 9 of 10 runs on their own failed that way).
  const firstAfter = () => page.evaluate((after) => {
    const entries = performance.getEntriesByType('resource')
      .filter((e) => e.name.includes('/api/places') && e.startTime > after);
    return entries.length ? entries[0].startTime : null;
  }, releasedAt);
  await expect.poll(firstAfter, { message: 'a places request after the drag' }).not.toBeNull();
  const askedAt = await firstAfter();

  const afterPan = Math.round(askedAt - releasedAt);
  console.log('After a drag (ms):', afterPan);
  expect(afterPan, 'afterPan').toBeLessThanOrEqual(LIMITS.afterPan);
});
