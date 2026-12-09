/**
 * The search box in the top bar (app #164, step 1): finding a town, province
 * or region in the built-in list and flying the map there.
 *
 * Places: the list is the app's own public/places.json, so these tests use
 * real places. Where the map has gone shows in the next request for counts
 * (zoom 13 is below street level): the box it asks for holds the place.
 *
 * Objects (step 2) and makers (app #168): /api/search is stubbed for the box;
 * its own checks of the text are tested against the real endpoint with texts
 * it must refuse, which it does before it touches any database.
 */
import { test, expect, waitForMap, holds, pause, DEVICE, COMIC_WALL } from './fixtures.js';

const LIEGE = { latitude: 50.6397, longitude: 5.5706 };

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

async function openSearch(page) {
  await page.getByRole('button', { name: 'Search for a place or object' }).click();
  const box = page.getByRole('combobox', { name: 'Search' });
  await expect(box).toBeFocused();
  return box;
}

const inBox = (request, at) => request.west < at.longitude && request.east > at.longitude
  && request.south < at.latitude && request.north > at.latitude;

test('the search box finds Liège by its Dutch name and flies the map there', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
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
  await expect(page.getByRole('button', { name: 'Search for a place or object' })).toBeFocused();
  // The map asks for what is there: places at street level, counts further out.
  await expect.poll(() => [...placesRequests, ...countsRequests].some((r) => inBox(r, LIEGE)), { timeout: 15_000 }).toBe(true);
});

test('Brussels shows French and Dutch, and a click on a result flies there', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('brussel');
  const option = page.getByRole('option', { name: /^Bruxelles \/ Brussel/ }).first();
  await option.click();
  const centre = { latitude: 50.8467, longitude: 4.3517 };
  await expect.poll(() => [...placesRequests, ...countsRequests].some((r) => inBox(r, centre)), { timeout: 15_000 }).toBe(true);
});

test('only a listed place can be chosen: Enter with no match does nothing', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const before = placesRequests.length + countsRequests.length;

  const box = await openSearch(page);
  await box.fill('Atlantis');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(0);
  await box.press('Enter');
  await expect(box).toBeVisible();
  expect(placesRequests.length + countsRequests.length).toBe(before);
});

test('what is typed goes only to our own search, and only from three letters', async ({ page, stubNetwork }) => {
  const { searchRequests } = await stubNetwork();
  const sent = [];
  page.on('request', (r) => sent.push({ url: r.url().toLowerCase(), body: (r.postData() ?? '').toLowerCase() }));
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('zq');
  await expect(page.getByText('No place of that name')).toBeVisible();
  await box.fill('zzqxjw');
  await expect(page.getByText('Nothing found')).toBeVisible();
  // Only the three-letter text, and only to our own /api/search; never elsewhere.
  const leaked = sent.filter((r) => (r.url.includes('zzqxjw') || r.body.includes('zzqxjw') || r.url.includes('q=zq&') || r.url.endsWith('q=zq'))
    && !new URL(r.url).pathname.startsWith('/api/search'));
  expect(leaked).toEqual([]);
  expect(new Set(sent.filter((r) => r.url.includes('zzqxjw')).map((r) => new URL(r.url).origin))).toEqual(new Set([new URL(page.url()).origin]));
  expect(searchRequests).toEqual(['zzqxjw']);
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
  await expect(page.getByRole('button', { name: 'Search for a place or object' })).toBeFocused();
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

const TINTIN = { ...COMIC_WALL, id: 'bd-les-aventures-de-tintin', name: 'Les Aventures de Tintin', artists: 'Hergé',
  names: [{ lang: 'fr', name: 'Les Aventures de Tintin' }, { lang: 'nl', name: 'De avonturen van Kuifje' }],
  latitude: 50.84535, longitude: 4.35032 };

test('"Tintin" finds the Tintin wall; choosing it flies there and opens its card', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork({ search: [TINTIN], places: [TINTIN] });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Tintin');
  const option = page.getByRole('option', { name: /Les Aventures de Tintin \/ De avonturen van Kuifje/ });
  await expect(option).toContainText('mural');
  // Found by its name: the maker is not named.
  await expect(option).not.toContainText('by Hergé');
  await expect(page.getByRole('listbox').getByText('Objects', { exact: true })).toBeVisible();
  await box.press('Enter');

  await expect(page.getByRole('region', { name: `Artwork: ${TINTIN.name}` })).toBeVisible();
  await expect.poll(() => placesRequests.some((r) => r.west < TINTIN.longitude && r.east > TINTIN.longitude
    && r.south < TINTIN.latitude && r.north > TINTIN.latitude), { timeout: 15_000 }).toBe(true);
});

test('quick typing asks once, after the last key; fewer than three letters never', async ({ page, stubNetwork }) => {
  const { searchRequests } = await stubNetwork({ search: [TINTIN] });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.pressSequentially('Ti', { delay: 40 });
  // The pause before a lookup is 300 ms: watch well past it that none is made.
  await holds(page, 800, () => expect(searchRequests).toEqual([]));
  await box.pressSequentially('ntin', { delay: 40 });
  await expect(page.getByRole('option', { name: /Tintin/ })).toBeVisible();
  await pause(page, 500);   // time for any late request to show up
  expect(searchRequests).toEqual(['Tintin']);
});

test('places are still found when the object search fails', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.route('**/api/search?*', (route) => route.fulfill({ status: 502, json: { error: 'Search failed' } }));
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Luik');
  await expect(page.getByRole('option').first()).toContainText('Liège');
  await expect(page.getByText('Objects could not be searched')).toBeVisible();
});

test('text with other characters is not searched for objects', async ({ page, stubNetwork }) => {
  const { searchRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('<script>alert(1)</script>');
  await holds(page, 800, () => expect(searchRequests).toEqual([]));
});

// The server's own checks: these texts are refused before any database is asked.
for (const [what, q] of [
  ['fewer than three letters', 'ab'],
  ['other characters', '<script>'],
  ['SQL characters', "x' or 1=1 --"],
  ['LIKE characters', '%%%'],
  ['more than 60 characters', 'a'.repeat(61)],
]) {
  test(`/api/search refuses ${what}`, async ({ request }) => {
    const res = await request.get(`/api/search?q=${encodeURIComponent(q)}`);
    expect(res.status()).toBe(400);
    expect(await res.json()).toHaveProperty('error');
  });
}

test('choosing an object of a kind the filter hides shows that kind again', async ({ page, stubNetwork }) => {
  await stubNetwork({ search: [TINTIN], places: [TINTIN] });
  await page.goto('/');
  await waitForMap(page);
  const publicArt = page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'Public art', exact: true });
  await publicArt.click();
  await expect(publicArt).toHaveAttribute('aria-pressed', 'false');

  const box = await openSearch(page);
  await box.fill('Tintin');
  await page.getByRole('option', { name: /Tintin/ }).click();
  await expect(page.getByRole('region', { name: `Artwork: ${TINTIN.name}` })).toBeVisible();
  // Its group, murals, is on again (the other groups stay off: "mixed").
  await expect(publicArt).toHaveAttribute('aria-pressed', 'mixed');
});

test('objects arriving later do not move the highlighted place', async ({ page, stubNetwork }) => {
  await stubNetwork({ search: [TINTIN] });
  // The objects answer comes late, after the visitor has moved the highlight.
  let release;
  const late = new Promise((done) => { release = done; });
  await page.route('**/api/search?*', async (route) => { await late; await route.fallback(); });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Sint');
  const options = page.getByRole('option');
  await expect(options.nth(2)).toBeVisible();
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  const chosen = await options.nth(2).textContent();
  release();
  await expect(page.getByRole('option', { name: /Tintin/ })).toBeVisible();
  await expect(page.getByRole('option', { selected: true })).toHaveText(chosen);
});

// Two works in Rotterdam, about 2 km apart.
const METZ = { name: 'Loekie Metz', works: 2, box: { west: 4.4700, south: 51.9100, east: 4.4950, north: 51.9250 } };

test('a maker is found by name; choosing them shows all their works (#168)', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork({ makers: [METZ] });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('metz');
  const option = page.getByRole('option', { name: /^Loekie Metz/ });
  await expect(option).toContainText('2 works');
  await expect(page.getByRole('listbox').getByText('Makers', { exact: true })).toBeVisible();
  await option.click();
  await expect(box).toBeHidden();

  // The map asks for a box that holds both corners of the works' box.
  const holdsAll = (r) => r.west <= METZ.box.west && r.east >= METZ.box.east
    && r.south <= METZ.box.south && r.north >= METZ.box.north
    && r.east - r.west < 1;   // and not the whole country
  await expect.poll(() => [...placesRequests, ...countsRequests].some(holdsAll), { timeout: 15_000 }).toBe(true);
});

test('choosing a maker turns every kind on in the filter (#168)', async ({ page, stubNetwork }) => {
  await stubNetwork({ makers: [METZ] });
  await page.goto('/');
  await waitForMap(page);
  const publicArt = page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'Public art', exact: true });
  await publicArt.click();
  await expect(publicArt).toHaveAttribute('aria-pressed', 'false');

  const box = await openSearch(page);
  await box.fill('metz');
  await page.getByRole('option', { name: /^Loekie Metz/ }).click();
  await expect(publicArt).toHaveAttribute('aria-pressed', 'true');
});

test('a work found by its maker names the maker (#168)', async ({ page, stubNetwork }) => {
  await stubNetwork({ search: [TINTIN] });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('herge');
  await expect(page.getByRole('option', { name: /Les Aventures de Tintin/ })).toContainText('mural by Hergé');
  // One word in the name, the other in the maker's.
  await box.fill('tintin herge');
  await expect(page.getByRole('option', { name: /Les Aventures de Tintin/ })).toContainText('mural by Hergé');
});

test('a work found by the person it shows names that person (#168 step 2)', async ({ page, stubNetwork }) => {
  // As /api/search answers it: the people from Wikidata's links.people as `people`, every spelling stored.
  const statue = {
    kind: 'monument', source: 'rce', id: '524327', number: 524327, name: 'Standbeeld', place: 'Rotterdam',
    latitude: 51.9212, longitude: 4.4842,
    people: [{ q: 'Q5689', role: 'about', name: 'Desiderius Erasmus', names: { fr: 'Érasme' } }],
  };
  const { searchRequests } = await stubNetwork({ search: [statue] });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('erasme');
  await expect(page.getByRole('option', { name: /^Standbeeld/ })).toContainText('monument about Desiderius Erasmus, Rotterdam');
  expect(searchRequests).toContain('erasme');
  // One word in the name, the other in the person's: the person is still named.
  await box.fill('standbeeld desiderius');
  await expect(page.getByRole('option', { name: /^Standbeeld/ })).toContainText('monument about Desiderius Erasmus, Rotterdam');
  // Found by its own name, the line says nothing about the person.
  await box.fill('standbeeld');
  await expect(page.getByRole('option', { name: /^Standbeeld/ })).toContainText('monument, Rotterdam');
  await expect(page.getByRole('option', { name: /^Standbeeld/ })).not.toContainText('Erasmus');
});

test('a long list scrolls within the screen; the arrow keys keep the highlight in view', async ({ page, stubNetwork }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const many = Array.from({ length: 10 }, (_, i) => ({ ...TINTIN, id: `bd-${i}`, name: `Tintin ${i + 1}`, names: undefined }));
  await stubNetwork({ search: many });
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('tintin');
  const list = page.getByRole('listbox');
  await expect(page.getByRole('option', { name: /^Tintin 10/ })).toBeAttached();
  const { bottom } = await list.evaluate((el) => el.getBoundingClientRect());
  expect(bottom).toBeLessThanOrEqual(640);
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

  // Up from the first wraps to the last, which scrolls into view.
  await box.press('ArrowUp');
  const last = page.getByRole('option', { name: /^Tintin 10/ });
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeInViewport();
});

test('a full list says more was found; a shorter one does not', async ({ page, stubNetwork }) => {
  const objects = (n) => Array.from({ length: n }, (_, i) => ({ ...TINTIN, id: `bd-${i}`, name: `Tintin ${i + 1}`, names: undefined }));
  const answer = { search: objects(20) };
  await stubNetwork(answer);
  // The stub reads the answer when asked, so it can change between searches.
  await page.context().route('**/api/search?*', (route) => route.fulfill({ json: { results: answer.search, makers: [] } }));
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('tintin');
  await expect(page.getByRole('status')).toHaveText('More found — add a word to narrow it down');

  answer.search = objects(19);
  await box.fill('tintin wall');
  await expect(page.getByRole('option', { name: /^Tintin 19/ })).toBeVisible();
  await expect(page.getByText('More found')).toHaveCount(0);
});

test('a town that is not a municipality is found, with the municipality it is in (#166)', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Arnemuiden');
  const option = page.getByRole('option', { name: /^Arnemuiden/ });
  await expect(option).toContainText('place in Middelburg, Netherlands');
  await option.click();
  // Zoom 14 is street level: the map asks for the places around Arnemuiden.
  const arnemuiden = { latitude: 51.5132, longitude: 3.6906 };
  await expect.poll(() => placesRequests.some((r) => inBox(r, arnemuiden)), { timeout: 15_000 }).toBe(true);
});

test('a hamlet is found, with the municipality it is in (#166 step 2)', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Brigdamme');
  const option = page.getByRole('option', { name: /^Brigdamme/ });
  await expect(option).toContainText('hamlet in Middelburg, Netherlands');
  await option.click();
  // A hamlet is small: the map goes in closer than for a town, and asks for the places around it.
  const brigdamme = { latitude: 51.5158, longitude: 3.6056 };
  await expect.poll(() => placesRequests.some((r) => inBox(r, brigdamme) && r.east - r.west < 0.08), { timeout: 15_000 })
    .toBe(true);
});

test('two hamlets of one name in one municipality are told apart', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('Boschdorp');
  await expect(page.getByRole('option', { name: /^Boschdorp/ })).toHaveCount(2);
  await expect(page.getByRole('option', { name: /^Boschdorp/ }).filter({ hasText: 'hamlet near Zuiddorpe, in Terneuzen' }))
    .toHaveCount(1);
  await expect(page.getByRole('option', { name: /^Boschdorp/ }).filter({ hasText: 'hamlet near Koewacht, in Terneuzen' }))
    .toHaveCount(1);
});

// ── Coordinates (app #176): read on the device, never sent ──────────────────

const NEAR = 1e-4;   // the map's centre as it asks for places, rounded

test('coordinates as typed give a point; choosing it flies there and shows its card', async ({ page, stubNetwork }) => {
  const { placesRequests, searchRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  // Half typed, the latitude alone stays on the device too, however long the pause.
  await box.fill('51.9244');
  await expect(page.getByRole('status')).toHaveText('Coordinates: type both, latitude first (51.92444, 4.47779)');
  await holds(page, 800, () => expect(searchRequests).toEqual([]));
  // Degrees and minutes before their marks are typed: whole numbers apart.
  await box.fill('51 55');
  await expect(page.getByRole('status')).toHaveText('Coordinates: type both, latitude first (51.92444, 4.47779)');
  await holds(page, 800, () => expect(searchRequests).toEqual([]));

  await box.fill('51.92443649828698, 4.477787437525928');
  const option = page.getByRole('option', { name: /^51\.92444° N, 4\.47779° E/ });
  await expect(option).toContainText('a point on the map');
  await expect(page.getByRole('option')).toHaveCount(1);
  await box.press('Enter');

  const card = page.getByRole('region', { name: 'Point: 51.92444° N, 4.47779° E' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('51.924436, 4.477787');
  // Street level at the point: the map asks for the places around it.
  await expect.poll(() => placesRequests.some((r) => Math.abs(r.lat - 51.924436) < NEAR && Math.abs(r.lon - 4.477787) < NEAR),
    { timeout: 15_000 }).toBe(true);
  // Coordinates are never sent to our search.
  expect(searchRequests).toEqual([]);

  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toBeHidden();
});

test('coordinates in degrees, minutes and seconds, with compass letters, are read too', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  // As Google Maps writes them.
  await box.fill('51°55\'28.3"N 4°28\'40.1"E');
  await expect(page.getByRole('option', { name: /^51\.92453° N, 4\.47781° E/ })).toBeVisible();
  // Degrees without letters: the first is the latitude.
  await box.fill('51.9244°, 4.4778°');
  await expect(page.getByRole('option', { name: /^51\.92440° N, 4\.47780° E/ })).toBeVisible();
  // Longitude first is fine when the letters say which is which.
  await box.fill('4.4778 E 51.9244 N');
  await expect(page.getByRole('option', { name: /^51\.92440° N, 4\.47780° E/ })).toBeVisible();
  // Escape closes the point's card too.
  await box.press('Enter');
  const card = page.getByRole('region', { name: /^Point: 51\.92440° N/ });
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('a point outside the map, or not on Earth, says so and offers nothing', async ({ page, stubNetwork }) => {
  const { searchRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  const box = await openSearch(page);
  await box.fill('48.8566, 2.3522');   // Paris
  await expect(page.getByRole('status')).toContainText('That point lies outside the map (latitude first).');
  await expect(page.getByRole('option')).toHaveCount(0);

  await box.fill('95.1, 200.2');
  await expect(page.getByRole('status')).toContainText('Not a point on Earth');
  await expect(page.getByRole('option')).toHaveCount(0);
  await box.press('Enter');
  await expect(box).toBeVisible();
  expect(searchRequests).toEqual([]);
});
