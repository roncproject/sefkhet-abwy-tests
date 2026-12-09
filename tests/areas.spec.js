/**
 * Counts per area (app #188): below street level the map shows one box per
 * area instead of grid circles, from the app's own /area-counts.json; at
 * street level, where the places do not fit, one per neighbourhood (from
 * /area-counts-neighbourhoods.json; also at zoom 13). Provinces have small boxes (name and
 * number); the other levels a short table in the box (Monument, Art, Other).
 * The full table, art per group, is in the hover label; on a touch screen, in
 * the box nearest the middle. Without the files, the grid circles stand in.
 *
 * The files are stubbed: one area per level, all at the device position, so
 * the box sits at the map centre.
 */
import { test, expect, waitForMap, waitForSettled, DEVICE } from './fixtures.js';

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

// [id, name, lat, lon, country, highest authority, municipal, inventoried, art by groups]
const AREA = (id, name) => [id, name, DEVICE.latitude, DEVICE.longitude, 'NL', 12, 3, 0, { sculpture: 2, 'memorial,sculpture': 1 }];
const AREAS = {
  levels: {
    country: [AREA('NL', 'Nederland')],
    province: [AREA('Q1', 'Testprovincie')],
    municipality: [AREA('Q2', 'Teststad')],
    district: [AREA('WK1', 'Testwijk')],
    neighbourhood: [AREA('BU1', 'Testbuurt')],
  },
};

async function mapCentre(page) {
  const box = await page.getByRole('application', { name: /^Map centred on your location/ }).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The map's zoom level, as the app keeps it for a reload. */
const zoomOf = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('map-view'))?.zoom);

/** Zooms out with the button, one level at a time, until the map is at this level. */
async function zoomOutTo(page, level) {
  await expect.poll(() => zoomOf(page)).toBeGreaterThan(0);
  while (await zoomOf(page) > level) {
    const was = await zoomOf(page);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(() => zoomOf(page)).toBeLessThan(was);
  }
}

/** Opens the map with the areas stubbed and zooms out to this level. */
async function openAt(page, stubNetwork, level, options = {}) {
  const network = await stubNetwork({ areas: AREAS, ...options });
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => network.placesRequests.length).toBeGreaterThan(0);
  if (level) await zoomOutTo(page, level);
  return network;
}

/** The rows of the hover label's table, as text per cell. */
const tableOf = (label) => label.locator('.map-label-table tr').evaluateAll((rows) =>
  rows.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent)));

// The full table of AREA: 12 national and 3 municipal monuments; 3 sculptures, 1 also a memorial.
const FULL = [['', 'National', 'Municipal'], ['Monument', '12', '3'], ['Sculpture', '3'], ['Memorials', '1']];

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

test('a province has a small box with its number; the full table shows on hover (#188)', async ({ page, stubNetwork }) => {
  const { countsRequests } = await openAt(page, stubNetwork, 9);
  await waitForSettled(page, 1);
  expect(countsRequests).toEqual([]);

  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-name')).toHaveText(['Testprovincie']);
  // 12 + 3 monuments and 3 works of art, each once.
  await expect(label.locator('.map-label-kind')).toHaveText('18 places · Click to zoom in');
  expect(await tableOf(label)).toEqual(FULL);
});

test('a municipality has its short table in the box and the full one on hover; a click goes to its districts; the filter counts too (#188)', async ({ page, stubNetwork }) => {
  await openAt(page, stubNetwork, 11);
  await waitForSettled(page, 1);
  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-name')).toHaveText(['Teststad']);
  await expect(label.locator('.map-label-kind')).toHaveText('18 places · Click to zoom in');
  // The box has the short table (drawn on the map); the label the full one.
  expect(await tableOf(label)).toEqual(FULL);

  // Monuments off: only the art is counted.
  await page.mouse.move(5, 5);
  await page.getByRole('button', { name: 'Monuments', exact: true }).click();
  await waitForSettled(page, 1);
  const fewer = await restOnCentre(page);
  await expect(fewer.locator('.map-label-kind')).toHaveText('3 places · Click to zoom in');
  expect(await tableOf(fewer)).toEqual([['Sculpture', '3'], ['Memorials', '1']]);

  // A click goes one level deeper: the districts.
  const { x, y } = await mapCentre(page);
  await page.mouse.click(x, y);
  await expect.poll(() => zoomOf(page)).toBe(12);
  await waitForSettled(page, 1);
  await page.mouse.move(5, 5);
  const district = await restOnCentre(page);
  await expect(district.locator('.map-label-name')).toHaveText(['Testwijk']);
});

test('at street level, where the places do not fit, neighbourhood boxes instead of circles (#188)', async ({ page, stubNetwork }) => {
  const { countsRequests } = await openAt(page, stubNetwork, null, { tooMany: true });
  await waitForSettled(page, 1);
  expect(countsRequests).toEqual([]);
  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-name')).toHaveText(['Testbuurt']);
});

test('without the areas, the grid circles stand in (#188)', async ({ page, stubNetwork }) => {
  const network = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => network.placesRequests.length).toBeGreaterThan(0);
  await zoomOutTo(page, 12);
  await expect.poll(() => network.countsRequests.at(-1)?.zoom).toBe(12);
});

test('a name in two languages stands on one line (#188)', async ({ page, stubNetwork }) => {
  const network = await stubNetwork({ areas: { levels: { ...AREAS.levels, province: [AREA('Q240', 'Bruxelles / Brussel')] } } });
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => network.placesRequests.length).toBeGreaterThan(0);
  await zoomOutTo(page, 9);
  await waitForSettled(page, 1);
  const label = await restOnCentre(page);
  await expect(label.locator('.map-label-name')).toHaveText(['Bruxelles / Brussel']);
});

test('zoom 13 shows the places themselves, zoom 12 the districts (#188)', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await openAt(page, stubNetwork, 13);
  const at13 = placesRequests.length;
  await expect.poll(() => zoomOf(page)).toBe(13);
  await expect.poll(() => placesRequests.length).toBeGreaterThanOrEqual(at13);
  expect(countsRequests).toEqual([]);

  await zoomOutTo(page, 12);
  await waitForSettled(page, 1);
  const district = await restOnCentre(page);
  await expect(district.locator('.map-label-name')).toHaveText(['Testwijk']);
});

test('the monuments split into national and municipal; the boxes count only what is shown (#188, #191)', async ({ page, stubNetwork }) => {
  await openAt(page, stubNetwork, 11);
  await waitForSettled(page, 1);
  await page.getByRole('button', { name: 'Kinds of monuments' }).click();
  await page.getByRole('group', { name: 'Kinds of monuments' }).getByRole('button', { name: 'Municipal' }).click();
  await waitForSettled(page, 1);
  const label = await restOnCentre(page);
  // 12 national monuments and 3 works of art; the 3 municipal ones hidden.
  await expect(label.locator('.map-label-kind')).toHaveText('15 places · Click to zoom in');
  expect(await tableOf(label)).toEqual([['', 'National'], ['Monument', '12'], ['Sculpture', '3'], ['Memorials', '1']]);
});
