/**
 * Installing the app on the home screen (app issue #126): "Install the app"
 * in the menu shows the browser's own prompt where there is one, and leads to
 * the how-to on The map page where there isn't. Installed, it is gone; in a
 * browser tab too, where Chrome and Edge can tell (#132).
 */
import { test, expect } from './fixtures.js';

test.beforeEach(async ({ stubNetwork }) => {
  await stubNetwork();
});

async function openMenu(page) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  return page.locator('.menu-list');
}

test('without an install prompt, Install the app leads to the how-to on The map', async ({ page }) => {
  await page.goto('/');
  const menu = await openMenu(page);
  await menu.getByRole('link', { name: 'Install the app' }).click();

  await expect(page).toHaveURL('/map-guide#install');
  const howTo = page.getByRole('heading', { level: 2, name: 'Use it as an app' });
  await expect(howTo).toBeInViewport();
  await expect(page.locator('.panel-body')).toContainText('Add to Home Screen');
});

test('with The map already open, Install the app still scrolls to the how-to', async ({ page }) => {
  await page.goto('/map-guide');
  const howTo = page.getByRole('heading', { level: 2, name: 'Use it as an app' });
  await expect(howTo).not.toBeInViewport();
  const menu = await openMenu(page);
  await menu.getByRole('link', { name: 'Install the app' }).click();
  await expect(howTo).toBeInViewport();
});

test('where the browser can install, Install the app shows its prompt', async ({ page }) => {
  await page.goto('/');
  // What Chrome, Edge and Android fire when the app can be installed.
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.installPrompted = true; };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(event);
  });
  const menu = await openMenu(page);
  await menu.getByRole('link', { name: 'Install the app' }).click();

  await expect.poll(() => page.evaluate(() => window.installPrompted === true)).toBe(true);
  await expect(page).toHaveURL('/');   // no page opened
});

test('once installed, the menu has no install entry', async ({ page }) => {
  // The app runs from the home screen: display-mode standalone.
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => (query.includes('display-mode: standalone')
      ? { matches: true, media: query, addEventListener() {}, removeEventListener() {} }
      : original(query));
  });
  await page.goto('/');
  const menu = await openMenu(page);
  await expect(menu.getByRole('link', { name: 'About' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Install the app' })).toHaveCount(0);
});

/** Chrome and Edge in a browser tab: the app is installed on this device (#132). */
async function installedOnDevice(page) {
  await page.addInitScript(() => {
    navigator.getInstalledRelatedApps = async () => [
      { platform: 'webapp', url: `${location.origin}/manifest.webmanifest` },
    ];
  });
}

test('in a browser tab on a device with the app installed, the menu has no install entry', async ({ page }) => {
  await installedOnDevice(page);
  await page.goto('/');
  const menu = await openMenu(page);
  await expect(menu.getByRole('link', { name: 'About' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Install the app' })).toHaveCount(0);
});

test('an install prompt brings the entry back, also after it is dismissed', async ({ page }) => {
  await installedOnDevice(page);
  await page.goto('/');
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    event.prompt = async () => { window.installPrompted = true; };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(event);
  });
  let menu = await openMenu(page);
  await menu.getByRole('link', { name: 'Install the app' }).click();
  await expect.poll(() => page.evaluate(() => window.installPrompted === true)).toBe(true);

  // The click closed the menu. Dismissed: the app is still not installed, so the entry stays.
  await expect(menu).toBeHidden();
  menu = await openMenu(page);
  await expect(menu.getByRole('link', { name: 'Install the app' })).toBeVisible();
});

test('the manifest names the app as its own related app', async ({ request, baseURL }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.related_applications).toHaveLength(1);
  const [app] = manifest.related_applications;
  expect(app).toMatchObject({ platform: 'webapp', url: '/manifest.webmanifest' });
  // Desktop Chrome and Edge need the app's id as an absolute address: that
  // of the build being tested, or the check finds a different app.
  expect(app.id).toBe(`${new URL(baseURL).origin}/`);
  expect(manifest.prefer_related_applications).toBe(false);
});

test('the installed app\'s shortcuts open existing pages', async ({ page, request }) => {
  const { shortcuts } = await (await request.get('/manifest.webmanifest')).json();
  expect(shortcuts.map((s) => s.name)).toEqual(['The map', 'Data', 'About']);
  for (const { name, url } of shortcuts) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }
});
