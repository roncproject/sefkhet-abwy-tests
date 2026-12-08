/**
 * Hover labels: with a mouse, resting on a marker shows a small label with
 * its name; touch screens have no hover, so a tap goes straight to the card.
 *
 * The label is an HTML element over the map (the markers themselves are in a
 * WebGL canvas), marked aria-hidden as a visual aid, so it is found by class.
 */
import { test, expect, waitForMap, holds, DEVICE, PLACES, BRUSSELS, ANTWERP, ARTWORK, MURAL, BRUSSELS_INVENTORY, BRUSSELS_ART } from './fixtures.js';

test.use({ permissions: ['geolocation'], geolocation: DEVICE });

async function mapCentre(page) {
  const box = await page.getByRole('application', { name: /^Map centred on your location/ }).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function openMap(page, stubNetwork, places) {
  const { placesRequests } = await stubNetwork({ places });
  await page.goto('/');
  await waitForMap(page);
  await expect.poll(() => placesRequests.length).toBeGreaterThan(0);
  return mapCentre(page);
}

test('resting the mouse on a monument shows its name; moving off hides it', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, PLACES);
  const label = page.locator('.map-label');

  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label).toContainText(PLACES[0].name);
  await expect(label).toContainText(`Rijksmonument · ${PLACES[0].type}`);
  // More than the name (#155): where it is.
  await expect(label.locator('.map-label-detail')).toHaveText([`${PLACES[0].address}, ${PLACES[0].place}`]);
  await expect(label).toHaveAttribute('aria-hidden', 'true');

  await page.mouse.move(x + 120, y + 120);
  await expect(label).toBeHidden();

});

test('with a card open, other markers still get a label, the open one does not', async ({ page, stubNetwork }) => {
  // A second monument about 40 px east of the first, which sits at the centre.
  const neighbour = { ...PLACES[1], latitude: DEVICE.latitude, longitude: DEVICE.longitude + 0.00045 };
  const { x, y } = await openMap(page, stubNetwork, [PLACES[0], neighbour]);
  const label = page.locator('.map-label');
  const card = page.getByRole('region', { name: `Monument: ${PLACES[0].name}` });
  await expect(async () => {
    await page.mouse.click(x, y);
    await expect(card).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  // Resting on the open monument: its card already says it all.
  await page.mouse.move(x + 1, y + 1);
  await holds(page, 800, () => expect(label).toBeHidden());

  // Resting on its neighbour: a label, with the card still open.
  await expect(async () => {
    await page.mouse.move(x + 20, y + 60);
    await page.mouse.move(x + 42, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label).toContainText(neighbour.type);
  await expect(card).toBeVisible();
});

test('a Brussels label shows the French and Dutch name, equal', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, [BRUSSELS]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  const names = label.locator('.map-label-name');
  await expect(names).toHaveText([BRUSSELS.names[0].name, BRUSSELS.names[1].name]);
  await expect(label.locator('.map-label-kind')).toHaveText('Monument · Brussels');
  const [fr, nl] = await names.evaluateAll((els) => els.map((e) => {
    const s = getComputedStyle(e);
    return `${s.fontSize} ${s.fontWeight}`;
  }));
  expect(fr).toBe(nl);
});

test('the label of an inventoried building says so, in French and Dutch', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, [BRUSSELS_INVENTORY]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label.locator('.map-label-name')).toHaveText(BRUSSELS_INVENTORY.names.map((v) => v.name));
  await expect(label.locator('.map-label-kind')).toHaveText('Inventoried building · Brussels');
  // Each language's address, French first, as the source gives them (#155).
  await expect(label.locator('.map-label-detail').nth(0)).toHaveText('Rue de la Madeleine 63, 1000 Bruxelles Pentagone');
  await expect(label.locator('.map-label-detail').nth(1)).toHaveText('Magdalenasteenweg 63, 1000 Brussel Vijfhoek');
  await expect(label.locator('.map-label-detail').nth(2)).toHaveText('in the inventory since 2024');
});

test('a Brussels artwork label shows its French and Dutch title', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, [BRUSSELS_ART]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label.locator('.map-label-name')).toHaveText(BRUSSELS_ART.names.map((v) => v.name));
  await expect(label.locator('.map-label-kind')).toHaveText('Sculpture · Tom Frantzen, 2000');
});

test('an artwork label shows its artist and year', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, [ARTWORK]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label).toContainText(ARTWORK.name);
  await expect(label).toContainText(`Artwork · ${ARTWORK.artists}, ${ARTWORK.year}`);
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });

  test('a tap opens the card and no hover label appears', async ({ page, stubNetwork }) => {
    const { x, y } = await openMap(page, stubNetwork, PLACES);
    const card = page.getByRole('region', { name: /^Monument:/ });
    await expect(async () => {
      await page.touchscreen.tap(x, y);
      await expect(card).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await holds(page, 500, () => expect(page.locator('.map-label')).toHaveCount(0));
  });
});

test('a mural\'s label names its kind of art', async ({ page, stubNetwork }) => {
  const { x, y } = await openMap(page, stubNetwork, [MURAL]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label).toContainText(MURAL.name);
  await expect(label).toContainText(`Mural · ${MURAL.artists}, ${MURAL.year}`);
});

test('a Flemish label names the municipality', async ({ page, stubNetwork }) => {
  const ghent = { ...ANTWERP, place: 'Gent' };
  const { x, y } = await openMap(page, stubNetwork, [ghent]);
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  await expect(label.locator('.map-label-name')).toHaveText(ghent.name);
  await expect(label.locator('.map-label-kind')).toHaveText('Monument · Gent');
});

/** Rests the mouse on the marker at the map centre until its label shows. */
async function restOn(page, { x, y }) {
  const label = page.locator('.map-label');
  await expect(async () => {
    await page.mouse.move(x + 60, y + 60);
    await page.mouse.move(x, y);
    await expect(label).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
  return label;
}

test("a monument's label also says where it is, since when it is protected and what its card holds (#155)", async ({ page, stubNetwork }) => {
  const place = { ...ANTWERP, wikipedia: { nl: 'Huis Guiette' } };
  const label = await restOn(page, await openMap(page, stubNetwork, [place]));
  await expect(label.locator('.map-label-kind')).toHaveText('Monument · Antwerpen');
  // The place is in the kind line already, so only the address; no links in the box.
  await expect(label.locator('.map-label-detail')).toHaveText(['Populierenlaan 32', 'protected since 1978', 'On the card: Wikipedia']);
  await expect(label.locator('a')).toHaveCount(0);
});

test("an artwork's label names who it shows and what its card holds (#155)", async ({ page, stubNetwork }) => {
  const statue = {
    ...ARTWORK, bkor: 'https://www.bkor.nl/beeld/erasmus/',
    people: [{ q: 'Q5689', role: 'about', name: 'Desiderius Erasmus', wikipedia: { nl: 'Desiderius Erasmus' } }],
  };
  const label = await restOn(page, await openMap(page, stubNetwork, [statue]));
  await expect(label.locator('.map-label-detail')).toHaveText(['About: Desiderius Erasmus', 'On the card: Wikipedia, BKOR']);
});

test('a tall label near the top of the map opens below the marker, its name in view (#155)', async ({ page, stubNetwork }) => {
  // A low window: the marker at the centre is too close to the top for this label to fit above.
  await page.setViewportSize({ width: 800, height: 240 });
  const place = { ...ANTWERP, wikipedia: { nl: 'Huis Guiette' } };
  const label = await restOn(page, await openMap(page, stubNetwork, [place]));
  const map = await page.getByRole('application', { name: /^Map centred on your location/ }).boundingBox();
  const box = await label.boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(map.y);
  await expect(label).toHaveClass(/map-label-below/);
});
