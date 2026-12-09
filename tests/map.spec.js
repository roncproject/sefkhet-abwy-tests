/**
 * The map itself: the nearby-monuments lookup, the monument card and the map
 * controls.
 *
 * Map symbols are drawn in a WebGL canvas and cannot be inspected in the DOM,
 * so these tests observe the /api/places requests the map makes each time it
 * settles. The request carries the map centre, which makes it the place to
 * catch swapped latitude and longitude. The first stubbed monument sits at the
 * device position, which is the centre of the map, so a click there hits it.
 */
import { test, expect, waitForMap, holds, pause, DEVICE, PLACES, ARTWORK, BRUSSELS, ANTWERP, WALLONIA, LUXEMBOURG, MUNICIPAL, WITTE_HUIS, POEM, BRUSSELS_INVENTORY, ANTWERP_INVENTORY, BRUSSELS_ART, COMIC_WALL, STREET_ART } from './fixtures.js';

async function mapCentre(page) {
  const box = await page.getByRole('application', { name: 'Map centred on your location' }).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

test('asks for nearby monuments at the map centre, latitude and longitude in order', async ({ page, stubNetwork }) => {
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });

  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);

  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const { lat, lon } = placesRequests[0];
  expect(lat).toBeCloseTo(DEVICE.latitude, 4);
  expect(lon).toBeCloseTo(DEVICE.longitude, 4);

  expect(errors.filter((e) => e.includes('nearby monuments'))).toEqual([]);
});

test('asks for the places in the visible area, not a fixed circle', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  // The box is the visible map: around the centre, and at zoom 17 a few
  // hundred metres across (a 2 km circle would be several km).
  const { west, south, east, north } = placesRequests[0];
  expect(west).toBeLessThan(DEVICE.longitude);
  expect(east).toBeGreaterThan(DEVICE.longitude);
  expect(south).toBeLessThan(DEVICE.latitude);
  expect(north).toBeGreaterThan(DEVICE.latitude);
  expect(east - west).toBeLessThan(0.05);
  expect(north - south).toBeLessThan(0.05);
});

test('where the visible area holds too many places, shows counts at street level', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork({ tooMany: true });
  await page.goto('/');
  await waitForMap(page);

  // Zoom 17 is street level, but the places answer says "too many", so the
  // map asks for counts of the same area, at the same zoom.
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  await expect.poll(() => countsRequests.at(-1)?.zoom).toBe(17);
  const { west, east } = countsRequests.at(-1);
  expect(west).toBeLessThan(DEVICE.longitude);
  expect(east).toBeGreaterThan(DEVICE.longitude);
  // Counts are drawn, so the "zoom in" hint stays away.
  await expect(page.getByText('Zoom in to see monuments')).toBeHidden();
});

test('recovers by reloading once when the map chunk is gone after a deploy', async ({ page, stubNetwork }) => {
  await stubNetwork();
  // A copy of the app kept from before a deploy asks for a chunk that is gone.
  // The chunk stays gone for as long as that page is open; the page loaded by
  // the reload gets it.
  let pageLoads = 0;
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) pageLoads += 1;
  });
  let failed = 0;
  await page.route(/\/assets\/mapEngine-[^/]+\.js$/, (route) => {
    if (pageLoads > 1) return route.fallback();
    failed += 1;
    return route.fulfill({ status: 404, body: 'Not found' });
  });

  await page.goto('/');
  await waitForMap(page);
  expect(failed).toBeGreaterThan(0);
  expect(pageLoads).toBe(2);
});

test('clicking a monument opens its card with a link to the register', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  const [monument] = PLACES;
  const { x, y } = await mapCentre(page);
  // The symbols draw a moment after the response arrives; retry the click until one is hit.
  const card = page.getByRole('region', { name: `Monument: ${monument.name}` });
  await expect(async () => {
    await page.mouse.click(x, y);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  await expect(card).toContainText(`${monument.type} · ${monument.address}`);
  await expect(card).toContainText(monument.place);
  const link = card.getByRole('link', { name: `Rijksmonument ${monument.number}` });
  await expect(link).toHaveAttribute('href', monument.url);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(card).toContainText('Source: Rijksdienst voor het Cultureel Erfgoed (CC BY 4.0)');
  // No Wikipedia article is known for this monument: no link.
  await expect(card.getByRole('link', { name: /Wikipedia/ })).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('clicking a public artwork opens its card with artist, year and a Wikidata link', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork({ places: [ARTWORK] });
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  const { x, y } = await mapCentre(page);
  const card = page.getByRole('region', { name: `Artwork: ${ARTWORK.name}` });
  await expect(async () => {
    await page.mouse.click(x, y);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  await expect(card).toContainText(`${ARTWORK.artists} · ${ARTWORK.year}`);
  await expect(card).toContainText(ARTWORK.type);
  const link = card.getByRole('link', { name: `Wikidata ${ARTWORK.id}` });
  await expect(link).toHaveAttribute('href', ARTWORK.url);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(card).toContainText('Source: Wikidata (CC0)');
});

/** Opens the card of the single stubbed place at the map centre. */
async function openCard(page, stubNetwork, place, name) {
  const { placesRequests } = await stubNetwork({ places: [place] });
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const { x, y } = await mapCentre(page);
  const card = page.getByRole('region', { name });
  await expect(async () => {
    await page.mouse.click(x, y);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return card;
}

// A Rotterdam artwork whose page at BKOR (CBK Rotterdam) Wikidata records
// gets a second link (app #150); the address is the Obelisk's real one.
test('a Rotterdam artwork links to its BKOR page after Wikidata', async ({ page, stubNetwork }) => {
  const withBkor = { ...ARTWORK, bkor: 'https://www.bkor.nl/beelden/obelisk/' };
  const card = await openCard(page, stubNetwork, withBkor, `Artwork: ${ARTWORK.name}`);
  const links = card.getByRole('link');
  await expect(links.nth(0)).toHaveText(`Wikidata ${ARTWORK.id} ↗`);
  await expect(links.nth(1)).toHaveText('BKOR ↗');
  await expect(links.nth(1)).toHaveAttribute('href', withBkor.bkor);
  await expect(links.nth(1)).toHaveAttribute('target', '_blank');
});

test('an artwork with an address elsewhere has no BKOR link', async ({ page, stubNetwork }) => {
  const elsewhere = { ...ARTWORK, bkor: 'https://example.com/beelden/obelisk/' };
  const card = await openCard(page, stubNetwork, elsewhere, `Artwork: ${ARTWORK.name}`);
  // The Wikidata link is the card's only link: no BKOR link under any label.
  await expect(card.getByRole('link')).toHaveCount(1);
  await expect(card.getByRole('link')).toHaveText(`Wikidata ${ARTWORK.id} ↗`);
});

test('an artwork without a BKOR address has no BKOR link', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, ARTWORK, `Artwork: ${ARTWORK.name}`);
  await expect(card.getByRole('link')).toHaveCount(1);
  await expect(card.getByRole('link')).toHaveText(`Wikidata ${ARTWORK.id} ↗`);
});

// Public art in Brussels (app #31): the title in French and Dutch, side by side.
test('a Brussels artwork shows its title in French and Dutch side by side', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, BRUSSELS_ART, `Artwork: ${BRUSSELS_ART.name}`);
  const [fr, nl] = BRUSSELS_ART.names;
  await expect(card.getByRole('heading')).toHaveText([fr.name, nl.name]);
  await expect(card.locator('h2:lang(fr)')).toHaveText(fr.name);
  await expect(card.locator('h2:lang(nl)')).toHaveText(nl.name);
  await expect(card).toContainText(`${BRUSSELS_ART.artists} · ${BRUSSELS_ART.year}`);
  await expect(card.getByRole('link', { name: `Wikidata ${BRUSSELS_ART.id}` })).toHaveAttribute('href', BRUSSELS_ART.url);
});

// The City of Brussels' own public art (app #31, step 2): its route pages and credit.
test('a Brussels comic-strip wall shows French and Dutch, links to the route and credits the City (CC0)', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, COMIC_WALL, `Artwork: ${COMIC_WALL.name}`);
  const [fr, nl] = COMIC_WALL.names;
  await expect(card.locator('h2:lang(fr)')).toHaveText(fr.name);
  await expect(card.locator('h2:lang(nl)')).toHaveText(nl.name);
  await expect(card).toContainText(`${COMIC_WALL.artists} · ${COMIC_WALL.year}`);
  await expect(card.getByRole('link', { name: 'Parcours BD' })).toHaveAttribute('href', COMIC_WALL.url);
  await expect(card).toContainText('Ville de Bruxelles / Stad Brussel (CC0)');
  await expect(card.getByRole('link', { name: /Wikidata/ })).toHaveCount(0);
});

test('a work on the Brussels Street Art route links to its page and credits the City under CC BY 4.0', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, STREET_ART, `Artwork: ${STREET_ART.name}`);
  await expect(card.getByRole('heading')).toHaveText(STREET_ART.name);
  await expect(card.getByRole('link', { name: 'Parcours Street Art' })).toHaveAttribute('href', STREET_ART.url);
  await expect(card).toContainText('Ville de Bruxelles / Stad Brussel, Parcours Street Art (CC BY 4.0)');
});

test('clicking a Brussels monument shows French and Dutch side by side and equal, with the decree', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, BRUSSELS, `Monument: ${BRUSSELS.name}`);
  const [fr, nl] = BRUSSELS.names;

  // Brussels is bilingual: both versions in full, with the same style, French on the left.
  const frName = card.getByRole('heading', { name: fr.name });
  const nlName = card.getByRole('heading', { name: nl.name });
  for (const v of [fr, nl]) {
    const version = card.locator(`[lang="${v.lang}"]`);
    await expect(version).toContainText(v.name);
    await expect(version).toContainText(v.address);
    await expect(version).toContainText(v.place);
  }
  const style = (el) => el.evaluate((e) => {
    const s = getComputedStyle(e);
    return `${s.fontFamily} ${s.fontSize} ${s.fontWeight} ${s.fontStyle}`;
  });
  expect(await style(frName)).toBe(await style(nlName));
  expect((await frName.boundingBox()).x).toBeLessThan((await nlName.boundingBox()).x);

  await expect(card).toContainText('Monument · protected since 2003');
  const link = card.getByRole('link', { name: 'Protection decree (PDF)' });
  await expect(link).toHaveAttribute('href', BRUSSELS.url);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(card).toContainText('Source: urban.brussels (CC BY 4.0)');

  // Its Wikipedia articles, French and Dutch side by side like the names.
  const articles = card.getByRole('link', { name: /^Wikipedia/ });
  await expect(articles).toHaveText(['Wikipedia FR ↗', 'Wikipedia NL ↗']);
  await expect(articles.nth(0)).toHaveAttribute('href', 'https://fr.wikipedia.org/wiki/Atelier_du_ma%C3%AEtre-verrier_Sterner');
  await expect(articles.nth(1)).toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Atelier_van_meester-glazenier_Sterner');
});

test('a monument with a Wikipedia article links to it, in Dutch', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, WITTE_HUIS, `Monument: ${WITTE_HUIS.name}`);
  const article = card.getByRole('link', { name: /^Wikipedia/ });
  await expect(article).toHaveText('Wikipedia NL ↗');
  await expect(article).toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Witte_Huis_(Rotterdam)');
  await expect(article).toHaveAttribute('target', '_blank');
  await expect(card.getByRole('link', { name: `Rijksmonument ${WITTE_HUIS.number}` })).toBeVisible();
});

// The first Wikipedia link has a Preview: the article's first lines in a
// dialog, fetched through the app's own /api/wiki-summary (app issue #144).
const SUMMARY = {
  lang: 'nl',
  title: 'Witte Huis (Rotterdam)',
  extract: 'Het Witte Huis is een kantoorgebouw in Rotterdam.',
  url: 'https://nl.wikipedia.org/wiki/Witte_Huis_(Rotterdam)',
  history: 'https://nl.wikipedia.org/wiki/Witte_Huis_(Rotterdam)?action=history',
};

/** Answers /api/wiki-summary with `answer` (or `status`); returns the requests' lang and title. */
async function stubSummary(page, { answer = SUMMARY, status = 200 } = {}) {
  const asked = [];
  await page.context().route('**/api/wiki-summary?*', (route) => {
    const url = new URL(route.request().url());
    asked.push({ lang: url.searchParams.get('lang'), title: url.searchParams.get('title') });
    return route.fulfill({ status, json: status === 200 ? answer : { error: 'Wikipedia did not answer' } });
  });
  return asked;
}

test('Preview shows the first lines of the Wikipedia article over the map, with its credit', async ({ page, stubNetwork }) => {
  const asked = await stubSummary(page);
  const card = await openCard(page, stubNetwork, WITTE_HUIS, `Monument: ${WITTE_HUIS.name}`);
  const button = card.getByRole('button', { name: 'Preview the Wikipedia NL article' });
  await button.click();

  const dialog = page.getByRole('dialog', { name: SUMMARY.title });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(SUMMARY.extract);
  // Every request is for the first article (React's development mode asks twice).
  expect(asked.length).toBeGreaterThan(0);
  for (const one of asked) expect(one).toEqual({ lang: 'nl', title: WITTE_HUIS.wikipedia.nl });
  const read = dialog.getByRole('link', { name: 'Read on Wikipedia ↗' });
  await expect(read).toHaveAttribute('href', SUMMARY.url);
  await expect(read).toHaveAttribute('target', '_blank');
  await expect(dialog).toContainText('From Wikipedia, by its authors, CC BY-SA 4.0');
  await expect(dialog.getByRole('link', { name: 'its authors' })).toHaveAttribute('href', SUMMARY.history);
  await expect(dialog.getByRole('link', { name: 'CC BY-SA 4.0' }))
    .toHaveAttribute('href', 'https://creativecommons.org/licenses/by-sa/4.0/');

  // A click inside the dialog, beside the text, leaves it open.
  const box = await dialog.boundingBox();
  await page.mouse.click(box.x + box.width - 10, box.y + box.height - 10);
  await expect(dialog).toBeVisible();

  // Close returns to the card, with the focus back on Preview.
  await dialog.getByRole('button', { name: 'Close preview' }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toBeVisible();
  await expect(button).toBeFocused();
});

test('each Wikipedia link and its Preview share one frame (#153)', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, BRUSSELS, `Monument: ${BRUSSELS.name}`);
  for (const lang of ['FR', 'NL']) {
    const frame = card.locator('.wiki-box').filter({ has: page.getByRole('link', { name: `Wikipedia ${lang} ↗` }) });
    await expect(frame).toHaveCount(1);
    // Its own article only, with its own Preview, inside a visible line.
    await expect(frame.getByRole('link')).toHaveCount(1);
    await expect(frame.getByRole('button')).toHaveCount(1);
    await expect(frame.getByRole('button', { name: `Preview the Wikipedia ${lang} article` })).toBeVisible();
    await expect(frame).toHaveCSS('border-top-style', 'solid');
    await expect(frame).toHaveCSS('border-top-width', '1px');
  }
  // The official link stays on its own line, outside the frames.
  await expect(card.getByRole('link', { name: 'Protection decree (PDF)' })).toBeVisible();
  await expect(card.locator('.wiki-box').getByRole('link', { name: 'Protection decree (PDF)' })).toHaveCount(0);
});

test('Escape closes only the preview; the card stays', async ({ page, stubNetwork }) => {
  await stubSummary(page);
  const card = await openCard(page, stubNetwork, WITTE_HUIS, `Monument: ${WITTE_HUIS.name}`);
  await card.getByRole('button', { name: 'Preview the Wikipedia NL article' }).click();
  const dialog = page.getByRole('dialog', { name: SUMMARY.title });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(card).toBeVisible();
  // A second Escape closes the card, as before.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('a preview that cannot be loaded says so and still links to the article', async ({ page, stubNetwork }) => {
  await stubSummary(page, { status: 502 });
  const card = await openCard(page, stubNetwork, WITTE_HUIS, `Monument: ${WITTE_HUIS.name}`);
  await card.getByRole('button', { name: 'Preview the Wikipedia NL article' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('The preview could not be loaded.');
  await expect(dialog.getByRole('link', { name: 'Read on Wikipedia ↗' }))
    .toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Witte_Huis_(Rotterdam)');
  await expect(dialog).not.toContainText('CC BY-SA');
});

test('each Wikipedia link has its own Preview: French and Dutch in Brussels', async ({ page, stubNetwork }) => {
  const asked = await stubSummary(page);
  const card = await openCard(page, stubNetwork, BRUSSELS, `Monument: ${BRUSSELS.name}`);
  await expect(card.getByRole('button', { name: /^Preview/ })).toHaveCount(2);
  // Each asks for its own article.
  for (const lang of ['fr', 'nl']) {
    await card.getByRole('button', { name: `Preview the Wikipedia ${lang.toUpperCase()} article` }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => asked.at(-1)).toEqual({ lang, title: BRUSSELS.wikipedia[lang] });
    await dialog.getByRole('button', { name: 'Close preview' }).click();
    await expect(dialog).toBeHidden();
  }
});

// The people Wikidata says a place was made by or is about (app #151).
const ZADKINE = { q: 'Q312747', role: 'creator', names: { nl: 'Ossip Zadkine', fr: 'Ossip Zadkine' },
  wikipedia: { nl: 'Ossip Zadkine', fr: 'Ossip Zadkine' } };
const FORTUYN = { q: 'Q213848', role: 'about', names: { nl: 'Pim Fortuyn', en: 'Pim Fortuyn' }, wikipedia: { nl: 'Pim Fortuyn' } };
const NO_ARTICLE = { q: 'Q99999999', role: 'creator', names: { nl: 'Jan Zonder Artikel' } };

test('an artwork names its artist and whom it is about, linked to their articles (#151)', async ({ page, stubNetwork }) => {
  const asked = await stubSummary(page);
  const card = await openCard(page, stubNetwork, { ...ARTWORK, people: [ZADKINE, NO_ARTICLE, FORTUYN] }, `Artwork: ${ARTWORK.name}`);
  await expect(card.getByText('Artist:')).toBeVisible();
  await expect(card.getByRole('link', { name: 'Ossip Zadkine ↗' }))
    .toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Ossip_Zadkine');
  await expect(card.getByRole('link', { name: 'Pim Fortuyn ↗' }))
    .toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Pim_Fortuyn');
  await expect(card).toContainText('About: Pim Fortuyn');
  // A maker without an article is not repeated: the card names its makers already.
  await expect(card).not.toContainText('Jan Zonder Artikel');

  await card.getByRole('button', { name: 'Preview the Wikipedia article about Pim Fortuyn' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(() => asked.at(-1)).toEqual({ lang: 'nl', title: 'Pim Fortuyn' });
});

test('a Walloon monument links its architect in French; a person without an article is plain text (#151)', async ({ page, stubNetwork }) => {
  const horta = { q: 'Q312739', role: 'architect', names: { nl: 'Victor Horta', fr: 'Victor Horta' },
    wikipedia: { nl: 'Victor Horta', fr: 'Victor Horta' } };
  const about = { q: 'Q99999998', role: 'about', names: { fr: 'Jeanne Sans Article' } };
  const card = await openCard(page, stubNetwork, { ...WALLONIA, people: [horta, about] }, `Monument: ${WALLONIA.name}`);
  await expect(card).toContainText('Architect: Victor Horta');
  await expect(card.getByRole('link', { name: 'Victor Horta ↗' }))
    .toHaveAttribute('href', 'https://fr.wikipedia.org/wiki/Victor_Horta');
  await expect(card).toContainText('About: Jeanne Sans Article');
  await expect(card.getByRole('link', { name: /Jeanne Sans Article/ })).toHaveCount(0);
});

test('clicking a Flemish monument opens its card with a link to the Flemish inventory', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, ANTWERP, `Monument: ${ANTWERP.name}`);
  await expect(card).toContainText('Monument · protected since 1978');
  await expect(card).toContainText(`${ANTWERP.address}`);
  const link = card.getByRole('link', { name: `Onroerend Erfgoed ${ANTWERP.reference}` });
  await expect(link).toHaveAttribute('href', ANTWERP.url);
  await expect(card).toContainText('Source: Onroerend Erfgoed (Free Open Data Licence Flanders)');
});

test('a Walloon monument shows its description, municipality and official record, Wikipedia in French', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, WALLONIA, `Monument: ${WALLONIA.name}`);
  await expect(card.getByRole('heading')).toHaveText(WALLONIA.name);
  await expect(card).toContainText(WALLONIA.place);
  await expect(card).toContainText('Monument classé · protected since 2004');
  const record = card.getByRole('link', { name: 'Official record' });
  await expect(record).toHaveAttribute('href', WALLONIA.url);
  await expect(card.getByRole('link', { name: /^Wikipedia/ })).toHaveText('Wikipedia FR ↗');
  await expect(card).toContainText('Source: SPW – Agence wallonne du Patrimoine (CC BY 4.0)');
});

test('a Luxembourg monument shows Luxembourgish and French side by side, its protection and Wikidata', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, LUXEMBOURG, `Monument: ${LUXEMBOURG.name}`);
  const [lb, fr] = LUXEMBOURG.names;
  await expect(card.getByRole('heading')).toHaveText([lb.name, fr.name]);
  await expect(card.locator('[lang="lb"]')).toContainText(lb.place);
  await expect(card.locator('[lang="fr"]')).toContainText(fr.place);
  await expect(card).toContainText('Patrimoine culturel national · protected since 2011');
  await expect(card.getByRole('link', { name: /^Wikipedia/ })).toHaveText(['Wikipedia LB ↗', 'Wikipedia FR ↗']);
  const link = card.getByRole('link', { name: `Wikidata ${LUXEMBOURG.reference}` });
  await expect(link).toHaveAttribute('href', LUXEMBOURG.url);
  await expect(card).toContainText('Source: Wikidata (CC0)');
});

// Inventoried, not protected, buildings (app #30): the card says since when,
// with the architects and year, and links to the inventory, in Brussels in
// French and Dutch side by side.
test('an inventoried Brussels building shows French and Dutch, its architects, year and both inventory pages', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, BRUSSELS_INVENTORY, `Inventoried building: ${BRUSSELS_INVENTORY.name}`);
  const [fr, nl] = BRUSSELS_INVENTORY.names;
  await expect(card.getByRole('heading')).toHaveText([fr.name, nl.name]);
  await expect(card.locator('[lang="fr"]')).toContainText(fr.address);
  await expect(card.locator('[lang="nl"]')).toContainText(nl.address);
  await expect(card).toContainText(`${BRUSSELS_INVENTORY.makers} · built 1958`);
  await expect(card).toContainText('in the inventory since 2024');
  const links = card.getByRole('link');
  await expect(links).toHaveText(['Inventory (French) ↗', 'Inventory (Dutch) ↗']);
  await expect(links.nth(0)).toHaveAttribute('href', fr.url);
  await expect(links.nth(1)).toHaveAttribute('href', nl.url);
  await expect(card).toContainText('Source: urban.brussels, Inventaire du patrimoine architectural (CC BY 4.0)');
});

test('an inventoried Antwerp building shows since when and links to the Flemish inventory', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, ANTWERP_INVENTORY, `Inventoried building: ${ANTWERP_INVENTORY.name}`);
  await expect(card.getByRole('heading')).toHaveText(ANTWERP_INVENTORY.name);
  await expect(card).toContainText(ANTWERP_INVENTORY.address);
  await expect(card).toContainText('in the inventory since 2019');
  const link = card.getByRole('link', { name: `Onroerend Erfgoed ${ANTWERP_INVENTORY.reference}` });
  await expect(link).toHaveAttribute('href', ANTWERP_INVENTORY.url);
  await expect(card).toContainText('Source: Onroerend Erfgoed (Free Open Data Licence Flanders)');
});

// Municipal monuments come from Wikidata (app issue #55); the card says what protects them.
test('a Dutch municipal monument shows its protection, address, Wikidata and Wikipedia', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, MUNICIPAL, `Monument: ${MUNICIPAL.name}`);
  await expect(card.getByRole('heading')).toHaveText(MUNICIPAL.name);
  await expect(card).toContainText(MUNICIPAL.address);
  await expect(card).toContainText(MUNICIPAL.place);
  await expect(card).toContainText('Gemeentelijk monument · protected since 1991');
  await expect(card.getByRole('link', { name: `Wikidata ${MUNICIPAL.reference}` })).toHaveAttribute('href', MUNICIPAL.url);
  // Dutch first, as elsewhere in the Netherlands.
  const wikipedia = card.getByRole('link', { name: /^Wikipedia/ });
  await expect(wikipedia).toHaveText(['Wikipedia NL ↗']);
  await expect(wikipedia).toHaveAttribute('href', 'https://nl.wikipedia.org/wiki/Stadion_Feijenoord');
  await expect(card).toContainText('Source: Wikidata (CC0)');
});

/** The device fix (accuracy 20 m) opens at zoom 17; five steps out is zoom 12, below street level (places from 13). */
async function zoomOutBelowStreetLevel(page, { placesRequests, countsRequests }) {
  // Street level: each step asks for the larger area once the zoom has settled.
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  for (let i = 0; i < 4; i++) {
    const seen = placesRequests.length;
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  }
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => countsRequests.at(-1)?.zoom).toBe(12);
}

test('below street level, asks for counts in the visible area instead of monuments', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  expect(countsRequests).toEqual([]);

  await zoomOutBelowStreetLevel(page, { placesRequests, countsRequests });
  await expect.poll(() => countsRequests.at(-1)?.zoom).toBe(12);
  const { west, south, east, north } = countsRequests.at(-1);
  expect(west).toBeLessThan(DEVICE.longitude);
  expect(east).toBeGreaterThan(DEVICE.longitude);
  expect(south).toBeLessThan(DEVICE.latitude);
  expect(north).toBeGreaterThan(DEVICE.latitude);

  const settled = placesRequests.length;
  await holds(page, 1_500, () => expect(placesRequests).toHaveLength(settled));
  // The counts show where monuments are, so the hint stays away.
  await expect(page.getByText('Zoom in to see monuments')).toBeHidden();

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(settled);
});

test('tapping a count zooms in on it', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await zoomOutBelowStreetLevel(page, { placesRequests, countsRequests });
  await expect.poll(() => countsRequests.at(-1)?.zoom).toBe(12);

  // The first count sits at the map centre. Two levels in is zoom 14, street
  // level, so the map asks for the individual monuments again.
  const before = placesRequests.length;
  const { x, y } = await mapCentre(page);
  await expect(async () => {
    await page.mouse.click(x, y);
    await expect.poll(() => placesRequests.length, { timeout: 1_500 }).toBeGreaterThan(before);
  }).toPass({ timeout: 15_000 });
  expect(placesRequests.at(-1).lat).toBeCloseTo(DEVICE.latitude, 3);
});

test('says to zoom in when no counts are in view', async ({ page, stubNetwork }) => {
  const { placesRequests, countsRequests } = await stubNetwork({ cells: [] });
  await page.goto('/');
  await waitForMap(page);
  const hint = page.getByText('Zoom in to see monuments');
  await expect(hint).toBeHidden();

  await zoomOutBelowStreetLevel(page, { placesRequests, countsRequests });
  await expect.poll(() => countsRequests.length).toBeGreaterThan(0);
  await expect(hint).toBeVisible();

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(hint).toBeHidden();
});

test('the mouse wheel zooms one whole level per step', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const width = () => { const r = placesRequests.at(-1); return r.east - r.west; };
  const start = width();
  const { x, y } = await mapCentre(page);
  await page.mouse.move(x, y);

  const seen = placesRequests.length;
  await page.mouse.wheel(0, 100);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  await expect.poll(() => width() / start).toBeCloseTo(2, 1);

  const after = placesRequests.length;
  await pause(page, 300);  // a new wheel gesture, not the tail of the last one
  await page.mouse.wheel(0, -100);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(after);
  await expect.poll(() => width() / start).toBeCloseTo(1, 1);
});

// The app waits 120 ms after the map settles before it asks (FETCH_DELAY_MS), so
// a next step within that time cancels the request. Real time made this flaky on
// busy runners (tests #26): the test drives the page's clock instead.
test('quick wheel steps ask for the final zoom level, not for each step', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.clock.install();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  // From here on, the page's time moves only when the test says so.
  await page.clock.pauseAt(Date.now() + 5_000);
  const width = () => { const r = placesRequests.at(-1); return r.east - r.west; };
  const start = width();
  const seen = placesRequests.length;
  const { x, y } = await mapCentre(page);
  const wheelStep = () => page.evaluate(({ x, y }) => {
    document.elementFromPoint(x, y).dispatchEvent(new WheelEvent('wheel', { deltaY: 100, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, { x, y });

  // The device fix opens at zoom 17; three steps out is 14, still street level.
  // One step settles after about 420 ms and is asked for at about 540 ms, so each
  // next step comes after the map has settled but before the request goes out.
  for (let i = 0; i < 3; i++) {
    await wheelStep();
    await page.clock.runFor(470);
  }
  await page.clock.runFor(1_000);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(seen);
  await holds(page, 500, () => expect(placesRequests.length - seen).toBe(1));
  expect(width() / start).toBeCloseTo(8, 0);
});

test('zoom in and zoom out move the map', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  // Every time the view settles after a change, the map asks for monuments again.
  let before = placesRequests.length;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);

  before = placesRequests.length;
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
});

test('"Centre on my location" returns to the device position after panning', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);

  // Drag the map away.
  const { x, y } = await mapCentre(page);
  let before = placesRequests.length;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 300, y - 200, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
  expect(placesRequests.at(-1).lon).not.toBeCloseTo(DEVICE.longitude, 3);

  before = placesRequests.length;
  await page.getByRole('button', { name: 'Centre on my location' }).click();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
  await expect.poll(() => placesRequests.at(-1).lon).toBeCloseTo(DEVICE.longitude, 4);
  expect(placesRequests.at(-1).lat).toBeCloseTo(DEVICE.latitude, 4);
});

// Following (app #149): while travelling, the map moves along with the
// device position until the visitor moves the map or opens a card. The fake
// position jumps about 300 m east, a few seconds of driving.
const MOVED = { ...DEVICE, longitude: DEVICE.longitude + 0.0045 };

test('the map follows the device position as it moves', async ({ page, context, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const button = page.getByRole('button', { name: 'Centre on my location' });
  await expect(button).toHaveAttribute('data-following', 'true');
  await expect(button).toHaveAccessibleName('Centre on my location (the map is following it)');

  await context.setGeolocation(MOVED);
  // The map moves at most every 4 s, then asks for the places at the new centre.
  await expect.poll(() => placesRequests.at(-1).lon, { timeout: 10_000 }).toBeCloseTo(MOVED.longitude, 4);
  expect(placesRequests.at(-1).lat).toBeCloseTo(MOVED.latitude, 4);
  await expect(button).toHaveAttribute('data-following', 'true');
});

test('after a drag the map stops following; the location button starts it again', async ({ page, context, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const button = page.getByRole('button', { name: 'Centre on my location' });

  const { x, y } = await mapCentre(page);
  const before = placesRequests.length;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y - 100, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
  await expect(button).not.toHaveAttribute('data-following');

  // The position moves on, the map stays where the visitor put it.
  const dragged = placesRequests.at(-1).lon;
  await context.setGeolocation(MOVED);
  await holds(page, 5_000, () => expect(placesRequests.at(-1).lon).toBe(dragged));

  await button.click();
  await expect(button).toHaveAttribute('data-following', 'true');
  await expect.poll(() => placesRequests.at(-1).lon).toBeCloseTo(MOVED.longitude, 4);
});

test('a map rebuilt after the connection returns does not start following again after a drag', async ({ page, context, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  const button = page.getByRole('button', { name: 'Centre on my location' });

  const { x, y } = await mapCentre(page);
  const beforeDrag = placesRequests.length;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y - 100, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(beforeDrag);
  await expect(button).not.toHaveAttribute('data-following');

  // Going online again rebuilds the map, which then asks for places again.
  const before = placesRequests.length;
  await context.setOffline(true);
  await context.setOffline(false);
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(before);
  await expect(button).not.toHaveAttribute('data-following');
  await expect(button).toHaveAccessibleName('Centre on my location');
});

test('opening a card stops following, so its marker stays in view', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, WITTE_HUIS, `Monument: ${WITTE_HUIS.name}`);
  await expect(card).toBeVisible();
  await expect(page.getByRole('button', { name: 'Centre on my location' })).not.toHaveAttribute('data-following');
});

test('a wall poem from Wikimedia Commons: named after its poet, approximate, linked to the photo', async ({ page, stubNetwork }) => {
  const card = await openCard(page, stubNetwork, POEM, 'Artwork: Wall poem by Jan Prins');
  await expect(card.getByRole('heading')).toHaveText('Wall poem by Jan Prins');
  await expect(card).toContainText(POEM.address);
  await expect(card).toContainText('Wall poem · muurgedicht');
  await expect(card).toContainText('Position approximate');
  const link = card.getByRole('link', { name: 'Wikimedia Commons' });
  await expect(link).toHaveAttribute('href', POEM.url);
  await expect(card).toContainText('Source: Wikimedia Commons (facts only)');
});

test('the map credits OpenStreetMap, linked to its copyright page', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  const credit = page.locator('.maplibregl-ctrl-attrib');
  await expect(credit).toContainText('© OpenStreetMap contributors');
  await expect(credit.getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
});

// OpenStreetMap's tile policy asks for a way to report mistakes in the map itself.
test('the map credit links to OpenStreetMap\'s page for reporting a map issue', async ({ page, stubNetwork }) => {
  await stubNetwork();
  await page.goto('/');
  await waitForMap(page);
  const report = page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: 'Report a map issue' });
  await expect(report).toHaveAttribute('href', 'https://www.openstreetmap.org/fixthemap');
  await expect(report).toHaveAttribute('target', '_blank');
});

test('a failed load of the places is tried again by itself (#161)', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  // The first request fails; the next go on to the stub.
  let failed = 0;
  await page.route('**/api/places?*', (route) => {
    if (failed > 0) return route.fallback();
    failed += 1;
    return route.fulfill({ status: 503, body: '' });
  });
  await page.goto('/');
  await waitForMap(page);

  await expect.poll(() => placesRequests.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(failed).toBe(1);
  await expect(page.getByText('The places here could not load')).toBeHidden();
});

test('when the places keep failing, the map says so and Try again loads them (#161)', async ({ page, stubNetwork }) => {
  const { placesRequests } = await stubNetwork();
  const failing = (route) => route.fulfill({ status: 503, body: '' });
  await page.route('**/api/places?*', failing);
  await page.goto('/');
  await waitForMap(page);

  // Three tries in about four seconds, then the notice.
  const notice = page.getByText('The places here could not load');
  await expect(notice).toBeVisible({ timeout: 15_000 });

  await page.unroute('**/api/places?*', failing);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  await expect(notice).toBeHidden();
});

test('a refusal such as the rate limit is not tried again (#161)', async ({ page, stubNetwork }) => {
  await stubNetwork();
  let refused = 0;
  await page.route('**/api/places?*', (route) => {
    refused += 1;
    return route.fulfill({ status: 429, body: '' });
  });
  await page.goto('/');
  await waitForMap(page);

  await expect(page.getByText('The places here could not load')).toBeVisible();
  const asked = refused;
  // The first retry would come after 1 s: watch for 2 s that none does.
  await holds(page, 2000, () => expect(refused).toBe(asked));
});
