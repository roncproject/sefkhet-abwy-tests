/**
 * API timing against acceptance (app #124, layer 3 of #111).
 *
 * The browser tests stub the network, so a slow API or database is never
 * measured there. This script calls the real /api/places and
 * /api/monument-counts for a few fixed areas, CALLS times each, one after the
 * other, and reports the first call (often a cold start), the median, the
 * 95th percentile and any failed calls.
 *
 *   BASE_URL=https://<acceptance> VERCEL_BYPASS=... node perf/api-timing.js
 *
 * It runs from the app's private repository after the acceptance tests, so
 * the numbers stay private. Never against live: live's response time is
 * watched by UptimeRobot. On GitHub the table also goes to the run's summary.
 *
 * It fails (after printing) only when calls failed, or when API_P95_LIMIT_MS
 * is set and an area's 95th percentile is above it. No limit is set yet: that
 * comes after a few weeks of numbers. API_CALLS changes the 20 calls.
 *
 * A call gives up after 15 s, and the whole run stops calling after 8
 * minutes (the workflow step allows 10), so the table, with what was
 * measured until then, is always printed.
 */
import { appendFileSync } from 'node:fs';
import { BASE_URL, BYPASS, positive } from './_target.js';

const CALLS = positive('API_CALLS', 20);
const LIMIT = positive('API_P95_LIMIT_MS', null);
const CALL_TIMEOUT = 15_000;
const DEADLINE = Date.now() + 8 * 60_000;
// The bypass header goes to the app's own address only: no redirects followed.
const headers = BYPASS ? { 'x-vercel-protection-bypass': BYPASS } : {};

/** What the map asks for: a street in a dense centre, a city, the whole Benelux. */
const AREAS = [
  { name: 'Amsterdam centre, places', path: '/api/places?west=4.88&south=52.367&east=4.91&north=52.378&lat=52.3725&lon=4.895' },
  { name: 'Brussels centre, places', path: '/api/places?west=4.345&south=50.842&east=4.36&north=50.85&lat=50.846&lon=4.3525' },
  { name: 'Amsterdam, counts (zoom 13)', path: '/api/monument-counts?west=4.75&south=52.3&east=5.05&north=52.43&zoom=13' },
  { name: 'Brussels, counts (zoom 12)', path: '/api/monument-counts?west=4.2&south=50.75&east=4.5&north=50.95&zoom=12' },
  { name: 'Benelux, counts (zoom 7)', path: '/api/monument-counts?west=2&south=49&east=7.5&north=54&zoom=7' },
];

/** The value at fraction `p` of the sorted times (nearest rank). */
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];

/** The time one call takes, in ms; throws when it fails. */
async function time(path) {
  const started = performance.now();
  const res = await fetch(new URL(path, BASE_URL), { headers, redirect: 'error', signal: AbortSignal.timeout(CALL_TIMEOUT) });
  await res.arrayBuffer();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return performance.now() - started;
}

const rows = [];
for (const { name, path } of AREAS) {
  const times = [];
  const errors = [];
  for (let i = 0; i < CALLS; i++) {
    if (Date.now() > DEADLINE) {
      errors.push('not run: time is up');
      continue;
    }
    try {
      times.push(await time(path));
    } catch (err) {
      errors.push(err.name === 'TimeoutError' ? 'timeout' : err.message);
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  rows.push({
    name,
    first: times[0],
    median: sorted.length ? percentile(sorted, 0.5) : undefined,
    p95: sorted.length ? percentile(sorted, 0.95) : undefined,
    errors,
  });
}

const ms = (v) => (v === undefined ? '–' : `${Math.round(v)} ms`);
const failed = (r) => (r.errors.length ? `${r.errors.length} (${[...new Set(r.errors)].join(', ')})` : '0');
const table = [
  '| Area | First | Median | 95th percentile | Failed |',
  '|---|--:|--:|--:|--:|',
  ...rows.map((r) => `| ${r.name} | ${ms(r.first)} | ${ms(r.median)} | ${ms(r.p95)} | ${failed(r)} |`),
].join('\n');
const heading = `API timing against acceptance, ${CALLS} calls per area`;
console.log(`${heading}\n\n${table}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${heading}\n\n${table}\n\n`);

const withErrors = rows.filter((r) => r.errors.length > 0);
if (withErrors.length > 0) {
  console.error(`Failed calls: ${withErrors.map((r) => r.name).join(', ')}`);
  process.exitCode = 1;
}
const slow = LIMIT === null ? [] : rows.filter((r) => r.p95 !== undefined && r.p95 > LIMIT);
if (slow.length > 0) {
  console.error(`95th percentile above ${LIMIT} ms: ${slow.map((r) => r.name).join(', ')}`);
  process.exitCode = 1;
}
