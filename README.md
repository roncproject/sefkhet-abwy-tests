# SEFKHET-ABWY tests

End-to-end tests for [SEFKHET-ABWY](https://www.sefkhet-abwy.dev), a web app in
a private repo on this account. This is a map of the protected heritage around
you: the Dutch national monuments (rijksmonumenten) and other public art, also a
selection of objects in Antwerp, Brussels, Wallonia, Luxembourg and Flanders.

The tests drive a running copy of the app in Chromium and over HTTP, with
[Playwright](https://playwright.dev). They are black-box tests: they need only
the address where the app runs, not its source. Every call the map makes to
the monument database, the IP lookup and the map tiles is answered by a stub,
so the tests are fast, repeatable and never read real data.

They run against a local build or the acceptance environment. The live site
is refused.

## What is tested

| File | Tests |
|---|---|
| `tests/location.spec.js` | Opens on the device position · uses the IP position when location is refused · falls back to Rotterdam when there is none |
| `tests/coverage.spec.js` | A visitor outside the Benelux gets the covered area and a notice · a map of Cologne says what is covered and the button goes there · zooming out stops at the whole Benelux, and Zoom out says so · panning stops 10 km past the borders · the notice can be closed · no notice in the covered area or just across the border · on a phone: the lowest zoom and the notice's layout |
| `tests/map.spec.js` | The requests: map centre, visible area, counts where too many · counts below street level, a tap on a count zooms in, a hint when none are in view · the wheel, quick wheel steps, the zoom buttons, "Centre on my location" · the card of every source: rijksmonument, municipal monument, artwork, Brussels, Flanders, Wallonia, Luxembourg, wall poem, Wikipedia links · the OpenStreetMap credit and its "Report a map issue" link · recovery after a deploy |
| `tests/hover.spec.js` | A mouse resting on a marker shows a label, also with a card open · labels for Brussels (French and Dutch, equal), artworks, murals and Flanders · no labels on a touch screen |
| `tests/filter.spec.js` | Everything shown by default · hiding a kind asks only for the rest and closes its card · everything off: no requests and a hint · counts follow the filter · the six groups of public art |
| `tests/panels.spec.js` | The six pages in the menu, each at its own address · links between pages open in place · Close and Back return to the map, also after several links · an address with a `#section` · what Legal, Data and Contact must say |
| `tests/install.spec.js` | *Install the app*: the how-to without a prompt, also on an open page · the browser's prompt where there is one · gone once installed · the app's shortcuts |
| `tests/update.spec.js` | With Chrome's *Update on reload* the page does not loop · a new version shows a bar and waits · *Later* hides it · *Reload* switches · a reload keeps the view · another tab opens on the position |
| `tests/platform.spec.js` | The Content-Security-Policy · requests only to the app and the tile server · the published software licences · `/api/health`, its database check and HEAD · `/api/geo` with and without location headers · the input checks of `/api/places` and `/api/monument-counts` · the manifest, the service worker and the offline start |
| `tests/performance.spec.js` | The map opens, shows tiles and asks for data within generous time limits · after a drag it asks for the new view within 2 s |

Next to the tests, `perf/` measures the real servers (app #124): `npm run perf:api`
times `/api/places` and `/api/monument-counts` for five fixed areas, and
`npm run perf:lighthouse` runs Lighthouse on the map and About. Both need `BASE_URL`
(and `VERCEL_BYPASS`), refuse the live site and report; only failed calls fail.

121 tests in all (`npx playwright test --list`). The [test plan](docs/test-plan.md)
describes them one by one, grouped by risk, with the levels, environments,
test data, flaky tests and known gaps.

## Running them

Node.js 24 (see `.nvmrc`).

```bash
npm ci
npx playwright install chromium
```

**Against a local build of the app**, which serves on port 4173 by default:

```bash
BASE_URL=http://localhost:4173 npm test
```

In PowerShell: `$env:BASE_URL = "http://localhost:4173"; npm test`

`BASE_URL` defaults to `http://localhost:4173`.

**One file or one test:**

```bash
npx playwright test tests/panels.spec.js
npx playwright test -g "Close returns to the map"
npx playwright test --ui          # pick and watch tests in a window
```

**Timing numbers.** The timing tests print what they measured, also in the CI
log of a green run:

```
Page load (ms): {"firstPaint":764,"mapReady":937,"firstTiles":759,"firstData":776}
After a drag (ms): 288
```

`firstPaint` is the largest contentful paint, `mapReady` the moment the map's
controls appear, `firstTiles` the arrival of the first tile, `firstData` the first
request for places or counts. The limits (5, 8, 8, 9 s and 2 s) are generous
for runners without a graphics card; the numbers show a trend long before a
limit is reached.

**Code checks:** `npm run lint` runs ESLint with Playwright's and SonarQube's rules
(`eslint.config.js`). On every pull request, a lint error fails the check.

**Security scans:** gitleaks (no key, token or bypass value in the code or its
history), actionlint and zizmor (the workflows) scan this repository every day from
the private app repository, so their results are private. That is after the fact: a
pull request here is not scanned before it is merged. So install
[gitleaks](https://github.com/gitleaks/gitleaks) and run
`gitleaks git --pre-commit --staged` before every commit (or add it as a pre-commit
hook).

**AI review:** CodeRabbit reviews pull requests here (`.coderabbit.yaml`). Comment
`@coderabbitai review` on a pull request to start a review.

**Against a protected deployment**, also set `VERCEL_BYPASS` to the
deployment's protection bypass value. It is sent only to the app's own address.

## Continuous integration

The test code and setup are public; the results are not (app #137).

- **Here**, a pull request only checks that the test code passes lint and that the
  tests load. This repository holds no secrets and runs nothing against the app.
- **The private app repository** runs these tests against a fresh build on every
  pull request, against the acceptance environment every Monday and on demand (then
  also the API timing and Lighthouse), and the security scans of this repository
  every day. Only the owner can read those results.
  No reports or traces are uploaded.
