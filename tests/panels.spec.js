/**
 * The menu pages (About, The map, Data, Sefkhet-Abwy, Legal, Contact):
 * menu, direct links, links between pages, Close and Back.
 */
import { test, expect } from './fixtures.js';

const panelHeading = (page, name) => page.getByRole('heading', { level: 1, name });

const PAGES = [
  ['/about', 'About'],
  ['/map-guide', 'The map'],
  ['/data', 'Data'],
  ['/sefkhet-abwy', 'Sefkhet-Abwy'],
  ['/legal', 'Legal'],
  ['/contact', 'Contact'],
];

test.beforeEach(async ({ stubNetwork }) => {
  await stubNetwork();
});

test('the menu lists the six pages in order', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  // The six pages, then "Install the app" (install.spec.js).
  const links = page.locator('.menu-list a');
  await expect(links).toHaveText([...PAGES.map(([, title]) => title), 'Install the app']);
  for (const [i, [path]] of PAGES.entries()) await expect(links.nth(i)).toHaveAttribute('href', path);
});

// About is a short introduction that points to the other pages (app issue #99).
test('a link from About opens another page in place, without reloading the map', async ({ page }) => {
  await page.goto('/about');
  await page.evaluate(() => { window.notReloaded = true; });
  await page.locator('.panel-body').getByRole('link', { name: 'Data' }).click();

  await expect(page).toHaveURL('/data');
  await expect(panelHeading(page, 'Data')).toBeVisible();
  expect(await page.evaluate(() => window.notReloaded)).toBe(true);

  // Close still leads straight back to the map, not to About.
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/');
  await expect(panelHeading(page, 'Data')).toBeHidden();
  await expect(panelHeading(page, 'About')).toBeHidden();
});

test('after several page links, Close returns to the map', async ({ page }) => {
  await page.goto('/about');
  await page.evaluate(() => { window.notReloaded = true; });
  await page.locator('.panel-body').getByRole('link', { name: 'Data' }).click();
  await expect(panelHeading(page, 'Data')).toBeVisible();
  await page.locator('.panel-body').getByRole('link', { name: 'Legal' }).first().click();
  await expect(page).toHaveURL('/legal');
  await expect(panelHeading(page, 'Legal')).toBeVisible();

  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.panel')).toHaveCount(0);
  expect(await page.evaluate(() => window.notReloaded)).toBe(true);
});

test('an address with a #section opens the page at that section', async ({ page }) => {
  await page.goto('/map-guide#install');
  await expect(panelHeading(page, 'The map')).toBeVisible();
  await expect(page).toHaveURL('/map-guide#install');
  await expect(page.locator('.panel #install')).toBeInViewport();
});

test('after moving between pages from the menu, Back returns to the map', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('.menu-list').getByRole('link', { name: 'About' }).click();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.locator('.menu-list').getByRole('link', { name: 'Legal' }).click();
  await expect(panelHeading(page, 'Legal')).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(panelHeading(page, 'Legal')).toBeHidden();
  await expect(panelHeading(page, 'About')).toBeHidden();
});

for (const [path, title] of PAGES) {
  test(`${path} opens the ${title} panel directly`, async ({ page }) => {
    await page.goto(path);
    await expect(panelHeading(page, title)).toBeVisible();
    await expect(page).toHaveTitle(`${title} | SEFKHET-ABWY`);
  });
}

test('the menu opens a panel and Back closes it', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('link', { name: 'Legal' }).click();

  await expect(page).toHaveURL('/legal');
  await expect(panelHeading(page, 'Legal')).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(panelHeading(page, 'Legal')).toBeHidden();
});

test('Close on a directly opened panel returns to the map', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('button', { name: 'Close' }).click();

  await expect(page).toHaveURL('/');
  await expect(panelHeading(page, 'About')).toBeHidden();
  await expect(page).toHaveTitle('SEFKHET-ABWY Map');
});

test('Legal credits every data source with its licence', async ({ page }) => {
  await page.goto('/legal');
  await expect(page.getByRole('heading', { level: 1, name: 'Legal' })).toBeVisible();
  const legal = page.locator('body');
  for (const [publisher, licence] of [
    ['OpenStreetMap contributors', 'Open Database License'],
    ['Rijksdienst voor het Cultureel Erfgoed', 'CC BY 4.0'],
    ['Wikidata', 'CC0'],
    ['urban.brussels', 'CC BY 4.0'],
    ['Onroerend Erfgoed', 'Free Open Data Licence Flanders v1.2'],
    ['Agence wallonne du Patrimoine', 'Patrimoine – Biens classés'],
    ['Wikimedia Commons', 'Only the facts are used'],
  ]) {
    await expect(legal.getByRole('link', { name: publisher }).first()).toBeVisible();
    await expect(legal).toContainText(licence);
  }
  // Rights holders and corrections have an address to write to.
  await expect(legal).toContainText('No other descriptions, no poems and no photos are copied');
  // Not presented as official, as the Flemish licence asks; the boundary used for Rotterdam's art is credited.
  await expect(legal).toContainText('It is not affiliated with, or endorsed by');
  // Kadaster twice: the boundary for Rotterdam's art, and the BAG's towns and villages (app #166).
  await expect(legal.getByRole('link', { name: 'Kadaster' })).toHaveCount(2);
  await expect(legal).toContainText('Basisregistratie Adressen en Gebouwen');
  // The map software and the list of licences.
  await expect(legal.getByRole('link', { name: 'MapLibre GL JS' })).toBeVisible();
  await expect(legal.getByRole('link', { name: 'this list' })).toHaveAttribute('href', '/licenses/third-party.txt');
  await expect(legal.getByRole('link', { name: 'hello@sefkhet-abwy.dev' })).toBeVisible();
});

// Site owners should see at once that nothing is scraped (app issue #19).
test('Data says where the data comes from and that nothing is copied', async ({ page }) => {
  await page.goto('/data');
  await expect(panelHeading(page, 'Data')).toBeVisible();
  const data = page.locator('.panel-body');
  for (const country of ['The Netherlands', 'Belgium', 'Luxembourg']) {
    await expect(data.getByRole('heading', { level: 2, name: country })).toBeVisible();
  }
  for (const source of ['Rijksdienst voor het', 'urban.brussels', 'Agentschap Onroerend Erfgoed', 'Agence wallonne du Patrimoine', 'Wikidata', 'Wikimedia Commons']) {
    await expect(data).toContainText(source);
  }
  await expect(data).toContainText('for Wallonia the official description');
  await expect(data).toContainText('Municipal monuments');
  await expect(data).toContainText('No other descriptions, no photos and no poems are copied, and nothing is taken from other websites');
  await expect(data.getByRole('link', { name: 'hello@sefkhet-abwy.dev' })).toBeVisible();
});

test('Contact gives an address for rights and corrections', async ({ page }) => {
  await page.goto('/contact');
  const entry = page.locator('.contact-list div').filter({ hasText: 'Rights and corrections' });
  await expect(entry.getByRole('link', { name: 'hello@sefkhet-abwy.dev' })).toHaveAttribute('href', 'mailto:hello@sefkhet-abwy.dev');
});
