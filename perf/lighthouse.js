/**
 * Lighthouse against acceptance (app #124, layer 4 of #111): the scores for
 * performance, accessibility and best practices, and the main timings, as a
 * trend in the log. No limits yet.
 *
 *   BASE_URL=https://<acceptance> VERCEL_BYPASS=... node perf/lighthouse.js
 *
 * It uses Playwright's Chromium, on a phone profile (Lighthouse's default,
 * with its simulated slow network). Two things keep it clean:
 * - The map tiles are blocked. Lighthouse sends extra headers with every
 *   request, so blocking every other host keeps the bypass value on the
 *   app's own address, and OpenStreetMap's tile policy asks for no automated
 *   tile loads. The CSP allows no other hosts, so nothing else is lost.
 * - The report is never written to disk: it holds the settings, the bypass
 *   header included. Only the numbers are printed.
 *
 * It runs from the app's private repository, so the numbers stay private.
 * Never against live.
 */
import { appendFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';

const BASE_URL = process.env.BASE_URL;
if (!BASE_URL) throw new Error('Set BASE_URL to the acceptance address.');
if (/(^|\.)sefkhet-abwy\.dev$/i.test(new URL(BASE_URL).hostname)) {
  throw new Error(`BASE_URL ${BASE_URL} is the live site. This script runs against acceptance only.`);
}
const extraHeaders = process.env.VERCEL_BYPASS ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS } : undefined;

const PAGES = [
  { name: 'Map', path: '/' },
  { name: 'About', path: '/about' },
];

const chrome = await launch({
  chromePath: chromium.executablePath(),
  chromeFlags: ['--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const rows = [];
try {
  for (const { name, path } of PAGES) {
    const result = await lighthouse(new URL(path, BASE_URL).href, {
      port: chrome.port,
      output: 'json',
      logLevel: 'error',
      onlyCategories: ['performance', 'accessibility', 'best-practices'],
      extraHeaders,
      blockedUrlPatterns: ['*openstreetmap.org*'],
    });
    const { categories, audits } = result.lhr;
    // Nothing may have reached another host (blocked requests have status -1).
    const own = new URL(BASE_URL).origin;
    const leaked = (audits['network-requests']?.details?.items ?? [])
      .filter((r) => /^https?:/.test(r.url) && new URL(r.url).origin !== own && r.statusCode !== -1);
    if (leaked.length > 0) throw new Error(`Requests reached another host: ${leaked.map((r) => new URL(r.url).host).join(', ')}`);
    const score = (id) => Math.round((categories[id]?.score ?? 0) * 100);
    const value = (id) => audits[id]?.displayValue ?? '–';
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
