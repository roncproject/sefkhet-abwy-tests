/**
 * Where the perf scripts run: BASE_URL, acceptance or a local build, never
 * live. Live is refused by its own domain and by its Vercel production
 * address, which reaches the same functions and database without Cloudflare.
 */
const LIVE = /(^|\.)sefkhet-abwy\.dev$|^sefkhet-abwy\.vercel\.app$/i;

export const BASE_URL = process.env.BASE_URL;
if (!BASE_URL) throw new Error('Set BASE_URL to the acceptance address.');
if (LIVE.test(new URL(BASE_URL).hostname)) {
  throw new Error(`BASE_URL ${BASE_URL} is the live site. This script runs against acceptance only.`);
}

/** The Vercel protection bypass, if any; it may only ever go to BASE_URL. */
export const BYPASS = process.env.VERCEL_BYPASS || null;

/** A whole positive number from the environment, or `fallback` when unset. */
export function positive(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a whole number above 0, not "${raw}"`);
  return value;
}
