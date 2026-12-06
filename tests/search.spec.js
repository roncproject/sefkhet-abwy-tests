/**
 * The search box in the top bar (app #164, step 1): finding a town, province
 * or region in the built-in list and flying the map there.
 *
 * The list is the app's own public/places.json, so these tests use real
 * places. Where the map has gone shows in the next request for counts (zoom
 * 13 is below street level): the box it asks for holds the place. What is
 * typed must never leave the device.
 */
import { test, expect, waitForMap, DEVICE } from './fixtures.js';

const LIEGE = { latitude: 50.6397, longitude: 5.5706 };

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

async function openSearch(page) {
  await page.getByRole('button', { name: 'Search for a place' }).click();
  const box = page.getByRole('combobox', { name: 'Place' });
  await expect(box).toBeFocused();
  return box;
}

const holds = (request, at) => request.west < at.longitude && request.east > at.longitude
  && request.south < at.latitude && request.north > at.latitude;

test('the search box finds Liège by its Dutch name and flies the map there', async ({ page, stubNetwork }) => {
  const { countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Luik');
  // The official name is shown, the city before the province of the same name.
  const first = page.getByRole('option').first();
  await expect(first).toContainText('Liège');
  await expect(first).toContainText('municipality, Belgium');
  await expect(first).toHaveAttribute('aria-selected', 'true');

  await box.press('Enter');
  await expect(box).toBeHidden();
  await expect(page.getByRole('button', { name: 'Search for a place' })).toBeFocused();
  await expect.poll(() => countsRequests.some((r) => holds(r, LIEGE)), { timeout: 15_000 }).toBe(true);
});

test('Brussels shows French and Dutch, and a click on a result flies there', async ({ page, stubNetwork }) => {
  const { countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('brussel');
  const option = page.getByRole('option', { name: /^Bruxelles \/ Brussel/ }).first();
  await option.click();
  const centre = { latitude: 50.8467, longitude: 4.3517 };
  await expect.poll(() => countsRequests.some((r) => holds(r, centre)), { timeout: 15_000 }).toBe(true);
});

test('only a listed place can be chosen: Enter with no match does nothing', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const before = placesRequests.length + countsRequests.length;

  const box = await openSearch(page);
  await box.fill('Atlantis');
  await expect(page.getByText('No place of that name')).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(0);
  await box.press('Enter');
  await expect(box).toBeVisible();
  expect(placesRequests.length + countsRequests.length).toBe(before);
});

test('what is typed in the search box is never sent anywhere', async ({ page, stubNetwork }) => {
  await stubNetwork();
  const sent = [];
  page.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`.toLowerCase()));
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('zzqxjw');
  await expect(page.getByText('No place of that name')).toBeVisible();
  await box.fill('Maastricht');
  await expect(page.getByRole('option').first()).toContainText('Maastricht');
  expect(sent.filter((s) => s.includes('zzqxjw') || s.includes('maastricht'))).toEqual([]);
});

test('arrow keys move through the results; Escape closes and returns to the magnifier', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Limburg');
  const options = page.getByRole('option');
  await expect(options.nth(1)).toBeVisible();
  await box.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute('aria-activedescendant', await options.nth(1).getAttribute('id'));

  await box.press('Escape');
  await expect(box).toBeHidden();
  await expect(page.getByRole('button', { name: 'Search for a place' })).toBeFocused();
});

test('Escape in the search box closes only the search, not the page behind it', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/about');
  await waitForMap(page);
  const panel = page.getByRole('heading', { name: 'About', level: 1 });
  await expect(panel).toBeVisible();

  const box = await openSearch(page);
  await box.fill('Lu');
  await box.press('Escape');
  await expect(box).toBeHidden();
  await expect(panel).toBeVisible();
});
