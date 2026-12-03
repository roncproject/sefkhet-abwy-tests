/**
 * The map stays within the Netherlands, Belgium and Luxembourg, plus 10 km.
 * A visitor elsewhere gets the whole Benelux and a notice; a map that still
 * shows an area without data (Cologne lies within the margin) says what the
 * app covers and offers the way back.
 */
import { test, expect, waitForMap } from './fixtures.js';

const at = (city, country, latitude, longitude) => ({
  available: true, source: 'ip', latitude, longitude, city, region: null, country,
});
const CHICAGO = at('Chicago', 'US', 41.8781, -87.6298);
const COLOGNE = at('Köln', 'DE', 50.9375, 6.9603);
const MUNICH = at('Munich', 'DE', 48.1351, 11.582);
const MAASTRICHT = at('Maastricht', 'DE', 50.8514, 5.691);
const VAALS_BORDER = at('Aachen', 'DE', 50.7753, 6.0839);

const notice = (page) => page.getByRole('region', { name: 'Coverage' });

// The Benelux as the app outlines it, and its bounds 10 km further out
// (the margin is measured at the bounds' northern edge: 0.15 degrees of longitude).
const AREA = { west: 2.35, south: 49.4, east: 7.3, north: 53.65 };
const BOUNDS_WEST = 2.2;

const lastCounts = (net) => net.countsRequests.at(-1);
const showsBenelux = (box) =>
  box && box.west <= AREA.west && box.east >= AREA.east && box.south <= AREA.south && box.north >= AREA.north;

/**
 * Zooms out until the Zoom out button says it can go no further (app #118:
 * aria-disabled at the lowest level). A click during a zoom can be lost on a
 * slow machine, so it clicks again until the button reports the end. Waiting
 * up to 2 s for a request after each click instead gave up too early on busy
 * runners: 7 of 26 CI runs in early December 2026 needed a retry (app #118).
 */
async function zoomOutFully(page) {
  const out = page.getByRole('button', { name: 'Zoom out' });
  await expect(async () => {
    if (await out.getAttribute('aria-disabled') !== 'true') await out.click();
    await expect(out).toHaveAttribute('aria-disabled', 'true', { timeout: 1_500 });
  }).toPass({ timeout: 45_000 });
}

test.use({ permissions: [] });

test('a visitor in the US gets the whole Benelux and a notice, without a way elsewhere', async ({ page, stubNetwork }) => {
  const net = await stubNetwork({ geo: CHICAGO });
  await page.goto('/');
  await waitForMap(page);

  await expect(notice(page)).toContainText('Your location is outside the covered area');
  await expect(notice(page)).toContainText('covers the Netherlands, Belgium and Luxembourg for now');
  await expect(notice(page).getByRole('button', { name: 'Show the map of the Benelux' })).toBeHidden();
  await expect.poll(() => showsBenelux(lastCounts(net)), { timeout: 15_000 }).toBe(true);
});

test('a map of Cologne says what is covered, and the button goes there', async ({ page, stubNetwork }) => {
  const net = await stubNetwork({ geo: COLOGNE, cells: [] });
  await page.goto('/');
  await waitForMap(page);

  await expect(notice(page)).toContainText('covers the Netherlands, Belgium and Luxembourg for now');
  await expect(notice(page)).not.toContainText('Your location');
  await notice(page).getByRole('button', { name: 'Show the map of the Benelux' }).click();

  await expect(notice(page)).toBeHidden({ timeout: 15_000 });
  await expect.poll(() => {
    const last = lastCounts(net);
    return last && last.west < 5.2 && last.east > 5.2 && last.south < 51.3 && last.north > 51.3;
  }, { timeout: 15_000 }).toBe(true);
});

test('zooming out stops at the whole Benelux, and the button says so', async ({ page, stubNetwork }) => {
  const net = await stubNetwork({ cells: [] });
  await page.goto('/');
  await waitForMap(page);
  const zoomIn = page.getByRole('button', { name: 'Zoom in' });
  const zoomOut = page.getByRole('button', { name: 'Zoom out' });
  await expect(zoomOut).not.toHaveAttribute('aria-disabled', 'true');

  await zoomOutFully(page);
  await expect.poll(() => showsBenelux(lastCounts(net)), { timeout: 15_000 }).toBe(true);
  const box = lastCounts(net);
  expect(box.east - box.west).toBeLessThan(20);

  // Only Zoom out is at its end; one step in and it can go out again.
  await expect(zoomIn).not.toHaveAttribute('aria-disabled', 'true');
  await zoomIn.click();
  await expect(zoomOut).not.toHaveAttribute('aria-disabled', 'true');
});

test('panning stops 10 km past the borders', async ({ page, stubNetwork }) => {
  const net = await stubNetwork({ cells: [] });
  await page.goto('/');
  await waitForMap(page);
  // Zoom out to level 9 and let the map settle there before dragging: a drag
  // stops a zoom that is still under way, which on a slow machine left the map
  // at level 10 (sefkhet-abwy-tests#26). Click again until a request says 9.
  await expect(async () => {
    if ((lastCounts(net)?.zoom ?? Infinity) > 9) await page.getByRole('button', { name: 'Zoom out' }).click();
    expect(lastCounts(net)?.zoom).toBeLessThanOrEqual(9);
  }).toPass({ timeout: 30_000, intervals: [1_000] });

  // Drag the map to the right, again and again: the view moves west, past
  // the coast and into England if nothing stops it.
  const { width, height } = page.viewportSize();
  for (let i = 0; i < 8; i++) {
    await page.mouse.move(width * 0.2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width * 0.8, height / 2, { steps: 8 });
    await page.mouse.up();
  }
  await expect.poll(() => {
    const last = lastCounts(net);
    return last && last.zoom <= 9 && last.west < AREA.west;
  }, { timeout: 15_000 }).toBe(true);
  // The count grid widens the box by up to one cell (0.18 degrees at zoom 9); nothing further west.
  expect(lastCounts(net).west).toBeGreaterThan(BOUNDS_WEST - 0.2);
});

test('the notice can be closed and stays closed in this session', async ({ page, stubNetwork }) => {
  await stubNetwork({ geo: MUNICH });
  await page.goto('/');
  await waitForMap(page);

  await notice(page).getByRole('button', { name: 'Close' }).click();
  await expect(notice(page)).toBeHidden();

  const net = page.waitForRequest('**/api/monument-counts?*');
  await page.reload();
  await waitForMap(page);
  await net;
  await expect(notice(page)).toBeHidden();
});

for (const [name, geo] of [['in the covered area, for a visitor from elsewhere', MAASTRICHT], ['just across the border', VAALS_BORDER]]) {
  test(`no notice ${name}`, async ({ page, stubNetwork }) => {
    const net = await stubNetwork({ geo, cells: [] });
    await page.goto('/');
    await waitForMap(page);

    await expect.poll(() => net.countsRequests.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect(notice(page)).toBeHidden();
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('zooming out stops at the whole Benelux on a phone too', async ({ page, stubNetwork }) => {
    const net = await stubNetwork({ cells: [] });
    await page.goto('/');
    await waitForMap(page);

    await zoomOutFully(page);
    await expect.poll(() => showsBenelux(lastCounts(net)), { timeout: 15_000 }).toBe(true);
  });

  test('the notice fits and leaves the filter free', async ({ page, stubNetwork }) => {
    await stubNetwork({ geo: CHICAGO });
    await page.goto('/');
    await waitForMap(page);

    const box = await notice(page).boundingBox();
    const filter = await page.locator('.kind-filter').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y).toBeGreaterThanOrEqual(filter.y + filter.height);
  });
});
