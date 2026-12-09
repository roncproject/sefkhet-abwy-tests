/**
 * Counts per area (app #188, a trial): with ?areas=table or ?areas=small in the
 * address, below street level the map shows one box per area (country,
 * province, municipality, town) instead of grid circles, from the app's own
 * /area-counts.json. Without it, the grid as before (map.spec.js).
 *
 * /area-counts.json is stubbed: one town and its municipality, both at the
 * device position, so their box sits at the map centre.
 */
import { test, expect, waitForMap, waitForSettled, DEVICE } from './fixtures.js';

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

// [id, name, lat, lon, highest authority, municipal, inventoried, art by groups]
const AREA = (id, name) => [id, name, DEVICE.latitude, DEVICE.longitude, 12, 3, 0, { sculpture: 2, 'memorial,sculpture': 1 }];
const AREAS = {
  levels: {
    country: [], province: [],
    municipality: [AREA('Q1', 'Teststad')],
    town: [AREA('Q2', 'Testdorp')],
  },
};

async function mapCentre(page) {
  const box = await page.getByRole('application', { name: /^Map centred on your location/ }).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** From street level out to zoom 13, the towns' level: three steps of places, then one more. */
async function zoomToTowns(page, placesRequests) {
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  for (let i = 0; i < 3; i++) {
    const seen = placesRequests.length;
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  }
  await page.getByRole('button', { name: 'Zoom out' }).click();
}

/** Opens the map with this address and zooms out to the towns' level. */
async function openAtTowns(page, stubNetwork, address) {
  const network = await stubNetwork();
  await page.route('**/area-counts.json', (route) => route.fulfill({ json: AREAS }));
  await page.goto(address);
  await waitForMap(page);
  await zoomToTowns(page, network.placesRequests);
  return network;
}

/** Rests the mouse on the box at the map centre until its label shows. */
async function restOnCentre(page) {
  const { x, y } = await mapCentre(page);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 150, y + 150);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  return label;
}

test('small boxes: one per town with its number, the table on hover; no grid counts asked (#188)', async ({ page, stubNetwork }) => {
  const { countsRequests, placesRequests } = await openAtTowns(page, stubNetwork, '/?areas=small');
  await waitForSettled(page, 1);
  expect(countsRequests).toEqual([]);

  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-name')).toHaveText(['Testdorp']);
  // 12 + 3 monuments and 3 works of art, each once.
  await expect(label.locator('.map-label-kind')).toHaveText('18 places · Click to zoom in');
  await expect(label.locator('.map-label-detail')).toHaveText(['Mon. 12 · 3', 'Sculpture 3', 'Memorials 1']);

  // A click goes one level of areas deeper: from a town, street level.
  const before = placesRequests.length;
  const { x, y } = await mapCentre(page);
  await page.mouse.click(x, y);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
});

test('table boxes: the table is on the map; the filter counts too (#188)', async ({ page, stubNetwork }) => {
  const { countsRequests } = await openAtTowns(page, stubNetwork, '/?areas=table');
  await waitForSettled(page, 1);
  expect(countsRequests).toEqual([]);
  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-kind')).toHaveText('18 places · Click to zoom in');
  // The table is drawn in the box itself, so the label does not repeat it.
  await expect(label.locator('.map-label-detail')).toHaveCount(0);

  // Monuments off: only the art is counted.
  await page.mouse.move(5, 5);
  await page.getByRole('button', { name: 'Monuments', exact: true }).click();
  await waitForSettled(page, 1);
  const again = await restOnCentre(page);
  await expect(again.locator('.map-label-kind')).toHaveText('3 places · Click to zoom in');
});

test('the look is kept for the tab, and ?areas=grid goes back to the circles (#188)', async ({ page, stubNetwork }) => {
  await openAtTowns(page, stubNetwork, '/?areas=small');
  await waitForSettled(page, 1);
  // A new visit in this tab without ?areas= keeps the boxes: no grid counts.
  const kept = await openAtTowns(page, stubNetwork, '/');
  await waitForSettled(page, 1);
  expect(kept.countsRequests).toEqual([]);

  const grid = await openAtTowns(page, stubNetwork, '/?areas=grid');
  await expect.poll(() => grid.countsRequests.at(-1)?.zoom).toBe(13);
});
