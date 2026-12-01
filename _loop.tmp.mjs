import { chromium } from '@playwright/test';
const URL_ = process.argv[2] ?? 'http://localhost:4173/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ permissions: ['geolocation'], geolocation: { latitude: 51.9054, longitude: 4.4874, accuracy: 20 } });
// Stub tiles and API like the tests do, so nothing external is hit.
await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 204 }));
const page = await ctx.newPage();
const t0 = Date.now(); const t = () => ((Date.now() - t0) / 1000).toFixed(1);
let navs = 0;
page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
await page.goto(URL_);
await page.waitForTimeout(4000);
console.log(t(), 'first load done, navigations', navs);
// DevTools' "Update on reload".
const cdp = await ctx.newCDPSession(page);
await cdp.send('ServiceWorker.enable');
await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: true });
const before = navs;
await page.reload();
for (let i = 0; i < 4; i++) { await page.waitForTimeout(5000); console.log(t(), 'navigations since the reload:', navs - before); }
await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: false });
const off = navs;
await page.waitForTimeout(8000);
console.log(t(), 'after switching it off, navigations in 8 s:', navs - off);
await browser.close();
