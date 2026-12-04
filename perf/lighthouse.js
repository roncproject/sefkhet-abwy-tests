/**
 * Lighthouse against acceptance (app #124, layer 4 of #111): the scores for
 * performance, accessibility and best practices, and the main timings, as a
 * trend in the log. No limits yet.
 *
 *   BASE_URL=https://<acceptance> VERCEL_BYPASS=... node perf/lighthouse.js
 *
 * It uses Playwright's Chromium, on a phone profile (Lighthouse's default,
 * with its simulated slow network). The bypass value never leaves the app's
 * own address:
 * - It is not given to Lighthouse, which would send it to every host. One
 *   request to acceptance itself asks Vercel for its bypass cookie
 *   (x-vercel-set-bypass-cookie), and the browser sends a cookie only to the
 *   host that set it. Lighthouse keeps cookies between runs.
 * - The map tiles are blocked, as OpenStreetMap's tile policy asks for no
 *   automated tile loads, and the run fails if any request reached another
 *   host.
 * - No report is written: only the numbers are printed.
 *
 * It runs from the app's private repository, so the numbers stay private.
 * Never against live.
 */
import { appendFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { BASE_URL, BYPASS } from './_target.js';

const PAGES = [
  { name: 'Map', path: '/' },
  { name: 'About', path: '/about' },
];
const own = new URL(BASE_URL).origin;

/** Puts Vercel's bypass cookie for acceptance in the browser's profile. */
async function bypassCookie(port) {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  try {
    const context = browser.contexts()[0];
    await context.request.get(new URL('/api/health', BASE_URL).href, {
      headers: { 'x-vercel-protection-bypass': BYPASS, 'x-vercel-set-bypass-cookie': 'true' },
      maxRedirects: 0,   // the header goes to this address only
    });
    if ((await context.cookies(own)).length === 0) throw new Error('Vercel set no bypass cookie; check VERCEL_BYPASS.');
  } finally {
    await browser.close();   // only disconnects: Lighthouse uses the same browser
  }
}

/** Fails when a request reached another host (blocked ones have status -1). */
function checkHosts(audits) {
  const reached = (audits['network-requests']?.details?.items ?? [])
    .filter((r) => /^https?:/.test(r.url) && new URL(r.url).origin !== own && r.statusCode !== -1);
  if (reached.length > 0) throw new Error(`Requests reached another host: ${[...new Set(reached.map((r) => new URL(r.url).host))].join(', ')}`);
}

const chrome = await launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const rows = [];
try {
  if (BYPASS) await bypassCookie(chrome.port);
  for (const { name, path } of PAGES) {
    const { lhr } = await lighthouse(new URL(path, BASE_URL).href, {
      port: chrome.port,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices'],
      blockedUrlPatterns: ['*openstreetmap.org*'],
    });
    if (lhr.runtimeError) throw new Error(`Lighthouse could not load ${path}: ${lhr.runtimeError.message}`);
    checkHosts(lhr.audits);
    // A category that could not be computed has no score: '–', not 0.
    const score = (id) => (typeof lhr.categories[id]?.score === 'number' ? Math.round(lhr.categories[id].score * 100) : '–');
    const value = (id) => lhr.audits[id]?.displayValue ?? '–';
    rows.push({
      name,
      performance: score('performance'),
      accessibility: score('accessibility'),
      practices: score('best-practices'),
      lcp: value('largest-contentful-paint'),
      tbt: value('total-blocking-time'),
      cls: value('cumulative-layout-shift'),
    });
  }
} finally {
  chrome.kill();
}

const table = [
  '| Page | Performance | Accessibility | Best practices | LCP | TBT | CLS |',
  '|---|--:|--:|--:|--:|--:|--:|',
  ...rows.map((r) => `| ${r.name} | ${r.performance} | ${r.accessibility} | ${r.practices} | ${r.lcp} | ${r.tbt} | ${r.cls} |`),
].join('\n');
const heading = 'Lighthouse against acceptance (phone profile, map tiles blocked)';
console.log(`${heading}\n\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${heading}\n\n${table}\n\n`);
