# Test plan — SEFKHET-ABWY

| | |
|---|---|
| **Applies to** | The SEFKHET-ABWY map app, as deployed at [www.sefkhet-abwy.dev](https://www.sefkhet-abwy.dev), as of December 2026 |
| **Related** | [README](../README.md) · [`playwright.config.js`](../playwright.config.js) · [`tests/`](../tests) |

This document describes how the app is tested: what is covered, where the
tests run, which data they use, how flaky tests are handled, and what is not
covered yet. The app's source is private; these tests are public because they
need only the address of a running copy.

## 1. Scope

**In scope**

- **Location and coverage:** device and IP position, the fallback, the covered
  area (the Netherlands, Belgium and Luxembourg), the map's bounds and the
  coverage notice.
- **The map:** monuments and public art in the visible area, counts when zoomed
  out, the zoom and centre controls, the mouse wheel, the OpenStreetMap credit.
- **Cards and labels:** the card of every source (Dutch rijksmonumenten and
  municipal monuments, Brussels, Flanders, Wallonia, Luxembourg, public art, wall
  poems), the languages side by side, the links and credits; hover labels.
- **The filter:** monuments, inventoried buildings, public art and its six groups.
- **The pages:** About, The map, Data, Sefkhet-Abwy, Legal and Contact, by menu,
  by address (also with a `#section`), by links between them; Back and Close.
- **Install and updates:** the *Install the app* entry, the manifest and its
  shortcuts, the offline start, the update bar and the kept view.
- **The server functions:** `/api/health` (also the database check and HEAD),
  `/api/geo`, `/api/places` and `/api/monument-counts`, with their input checks.
- **The platform:** the Content-Security-Policy, no requests to other parties,
  the published software licences, recovery after a deploy.
- **Speed:** the app's own loading and reaction times, with the network stubbed.

Outside this repository, the app repository checks the size of the built code,
known vulnerabilities in its packages, and, every week, a backup of the
acceptance database (§2).

**Out of scope for now** (see §9)

- The contents of the database and the imports that fill it.
- Browsers other than Chromium, and real mobile devices.
- Visual appearance, accessibility audits and load.

## 2. Test levels

| Level | Tool | Where | Runs | Notes |
|---|---|---|---|---|
| Browser end-to-end | Playwright, Chromium | `tests/*.spec.js` | Local, app CI, acceptance | Drives the running app; network calls are stubbed (§4) |
| API | Playwright request context | `tests/platform.spec.js` | Local, app CI, acceptance | Plain HTTP calls to `/api/*` |
| Security headers | Playwright | `tests/platform.spec.js` | Local, app CI, acceptance | The page must carry a CSP, and the app must run under it without violations |
| Timing | Playwright, browser timings | `tests/performance.spec.js` | Local, app CI, acceptance | Generous limits; the numbers are printed in the log (README) |
| API timing | `npm run perf:api` (`perf/api-timing.js`) | App repository, `acceptance.yml` | Every Monday, and on demand, after the tests | The real `/api/places` and `/api/monument-counts` for five fixed areas, 20 calls each: first call, median, 95th percentile and failed calls in the run's summary. Failed calls fail the step; no time limit yet: `API_P95_LIMIT_MS` once a few weeks of numbers are in (app #124) |
| Lighthouse | `npm run perf:lighthouse` (`perf/lighthouse.js`) | App repository, `acceptance.yml` | Every Monday, and on demand, after the tests | The map and About on a phone profile: performance, accessibility and best-practices scores, LCP, TBT and CLS, as a trend. The bypass reaches Lighthouse as Vercel's cookie for acceptance, never as a header; the map tiles are blocked and the run fails if another host is reached; the report is never saved (app #124) |
| Size budget | `npm run size` | App repository, `e2e.yml` | Every app pull request | The built JavaScript and CSS must stay under a set size |
| Backup check | `npm run backup`, `npm run restore -- --verify` | App repository, `backup-check.yml` | Every Monday, and on demand | Backs up the acceptance database on the runner, reads every file back and compares the counts. Read-only |
| Dependency audit | `npm audit` | App repository, `audit.yml` | Every push and pull request, and every Monday | Runtime packages fail at any severity; build tools at high and critical |
| Static checks | ESLint (Playwright and SonarJS rules), knip | Both repositories | Every pull request | A lint error fails the check |
| Security scans | gitleaks, actionlint, zizmor | App repository: `security.yml` for itself, `security-tests.yml` for this repository | App: every pull request and push to `main`. This repository: every day, after the fact | No secrets in the code or its history; the workflows valid and safe (app #79). The results stay private (app #137). Run gitleaks locally before a commit here |
| Unit | — | — | — | None yet (§9) |

The expectation is that **all** checks are green before a change is merged.

## 3. Environments

| Environment | Address | Data | Used for |
|---|---|---|---|
| **Local** | `http://localhost:4173` (`npm run build`, then `npx vite preview --port 4173` in the app) | Stubs in the browser; the server functions run locally (see below) | Development |
| **App CI** | `localhost` on a GitHub runner | Stubs; no database | Every pull request in the app repository |
| **Acceptance** | A protected Vercel preview of the app's `acceptance` branch | Stubs in the browser; its own database for the server functions and manual checks | Before a change goes live. The app repository runs the suite against it every Monday and on demand (`acceptance.yml` there), so the results stay private (app #137) |
| **Production** | `www.sefkhet-abwy.dev` | Live | **Never tested.** `playwright.config.js` refuses the live address |

- **Results are private, the tests public** (app #137). This repository's own
  workflow runs only on pull requests, and only checks that the test code passes
  lint and that the tests load (`--list`); its log shows nothing about the app.
  Every run against the app (app CI, acceptance) and the security scans of this
  repository run from the private app repository, where only the owner can read
  the results.
- **Pull requests here** must pass that check, called `acceptance` for the
  ruleset, before they can be merged. The tests of a pull request run in full in
  the app's CI, when the app has a branch with the same name, or by hand from the
  app's *Acceptance tests* workflow with this branch.
- **The app's CI** uses this repository's branch with the same name as the app
  branch, if there is one, otherwise `main` (§8).
- **Locally**, the server functions read the app folder's `.env.local`. The
  browser tests stub every call, so only the database health check
  (`/api/health?check=database`) reaches whatever database that file names.
- The local preview sends the same security headers as production, read from
  the app's Vercel configuration, so the CSP is tested everywhere. It also
  answers HEAD as Vercel does: only where a function exports it.

The acceptance address and its protection bypass value are secrets of the
private app repository; this repository holds no secrets. The bypass value is
only sent to the app's own address, never to third parties. With it set, no
traces are recorded, and no report is uploaded.

## 4. Test data

Every test stubs the network calls it depends on (`tests/fixtures.js`), so
results do not depend on the database, the visitor's IP address or outside
servers:

| Stub | Answers | Content |
|---|---|---|
| Device position | The browser's geolocation | Hotel New York, Rotterdam (51.9054 N, 4.4874 E), accuracy 20 m |
| `/api/geo` | IP position | None by default; Amsterdam, Chicago, Cologne and others in the location and coverage tests |
| `/api/places` | Places in the visible box, only the kinds in `kinds=` and groups in `art=` when given | Real objects, each moved onto the device position for the card tests: two Rotterdam rijksmonumenten, the Witte Huis (with its Wikipedia articles), De Kuip (a municipal monument), a Rotterdam artwork, a mural (Melly Shum), a wall poem (Wikimedia Commons), and monuments in Brussels, Antwerp, Wallonia and Luxembourg |
| `/api/monument-counts` | Counts per grid cell | Two cells, the first at the device position; none in the coverage tests |
| `/api/wiki-summary` | The first lines of a Wikipedia article (app #144) | The Witte Huis article's title, one sentence and its addresses; or a 502, in the preview tests only |
| OpenStreetMap tiles | Map tiles | A one-pixel PNG |

## 5. Test inventory

The tests, grouped by what could go wrong. Every test is listed once.
`npx playwright test --list` gives the count (145 tests in December 2026).

**Location and coverage**

| Test | File | Proves |
|---|---|---|
| Opens on the device position | `location` | A granted position centres the map |
| Uses the IP position when /api/geo has one | `location` | The fallback order: device, then IP |
| Falls back to Rotterdam when there is no position at all | `location` | The app still opens with no position |
| A visitor in the US gets the whole Benelux and a notice, without a way elsewhere | `coverage` | A position outside the bounds opens the covered area, not an empty map |
| A map of Cologne says what is covered, and the button goes there | `coverage` | A view of the margin without data is explained, with the way back |
| Zooming out stops at the whole Benelux, and the button says so | `coverage` | The lowest zoom shows the Benelux, and Zoom out reports its end (`aria-disabled`) |
| Panning stops 10 km past the borders | `coverage` | The map stays within its bounds |
| The notice can be closed and stays closed in this session | `coverage` | The notice does not keep coming back |
| No notice in the covered area, for a visitor from elsewhere | `coverage` | It goes by the map area, not the visitor's country |
| No notice just across the border | `coverage` | A view that still shows covered area is left alone |
| On a phone: zooming out stops at the whole Benelux too | `coverage` | The lowest zoom follows the screen size |
| On a phone: the notice fits and leaves the filter free | `coverage` | The layout on a narrow screen |

**The map**

| Test | File | Proves |
|---|---|---|
| Asks for nearby monuments at the map centre, latitude and longitude in order | `map` | The request carries the right coordinates, not swapped |
| Asks for the places in the visible area, not a fixed circle | `map` | The request carries the visible box |
| Where the visible area holds too many places, shows counts at street level | `map` | A dense area shows counts instead of a cut-off set |
| Below street level, asks for counts in the visible area instead of monuments | `map` | The zoomed-out mode |
| Tapping a count zooms in on it | `map` | Counts lead to the individual objects |
| Says to zoom in when no counts are in view | `map` | The hint appears only when nothing is shown |
| A failed load of the places is tried again by itself | `map` | One failed request does not leave the map empty (app #161) |
| When the places keep failing, the map says so and Try again loads them | `map` | After three tries a notice with Try again; no stale markers from elsewhere (app #161) |
| A refusal such as the rate limit is not tried again | `map` | Retries do not add to a rate limit (app #161) |
| The mouse wheel zooms one whole level per step | `map` | Tiles stay sharp, with no correction after the zoom |
| Quick wheel steps ask for the final zoom level, not for each step | `map` | No wasted database queries while zooming |
| Zoom in and zoom out move the map | `map` | The controls work and each change reloads the places |
| "Centre on my location" returns to the device position after panning | `map` | The re-centre control |
| The map credits OpenStreetMap, linked to its copyright page | `map` | The attribution OpenStreetMap asks for |
| The map credit links to OpenStreetMap's page for reporting a map issue | `map` | The link OpenStreetMap's tile policy recommends |
| Recovers by reloading once when the map chunk is gone after a deploy | `map` | An old copy of the app recovers instead of showing an error |

**Cards: the right facts, languages, links and credits**

| Test | File | Proves |
|---|---|---|
| Clicking a monument opens its card with a link to the register | `map` | Hit testing, the card and its link; Escape closes it |
| Clicking a public artwork opens its card with artist, year and a Wikidata link | `map` | The artwork card |
| A Brussels artwork shows its title in French and Dutch side by side | `map` | Public art in Brussels (app #31): bilingual, equal, with `lang` |
| A Brussels comic-strip wall shows French and Dutch, links to the route and credits the City (CC0) | `map` | The City of Brussels sets (app #31): own link and credit, no Wikidata link |
| A work on the Brussels Street Art route links to its page and credits the City under CC BY 4.0 | `map` | The CC BY credit the licence asks for |
| Clicking a Brussels monument shows French and Dutch side by side and equal, with the decree | `map` | Bilingual Brussels, French first; protection and decree link |
| A monument with a Wikipedia article links to it, in Dutch | `map` | The Wikipedia link and its language order; none where no article is known |
| Clicking a Flemish monument opens its card with a link to the Flemish inventory | `map` | The Flemish card |
| A Walloon monument shows its description, municipality and official record, Wikipedia in French | `map` | The Walloon card, French article first |
| A Luxembourg monument shows Luxembourgish and French side by side, its protection and Wikidata | `map` | Luxembourgish first, the official term, the credit |
| A Dutch municipal monument shows its protection, address, Wikidata and Wikipedia | `map` | Municipal monuments (app #55) are shown and credited |
| An inventoried Brussels building shows French and Dutch, its architects, year and both inventory pages | `map` | Inventoried, not protected, buildings (app #30): bilingual, since when, both links, credited |
| An inventoried Antwerp building shows since when and links to the Flemish inventory | `map` | The Antwerp inventory card |
| A Rotterdam artwork links to its BKOR page after Wikidata | `map` | The BKOR link from Wikidata (app #150), in its place after Wikidata |
| An artwork with an address elsewhere has no BKOR link | `map` | Only addresses on bkor.nl become links |
| An artwork without a BKOR address has no BKOR link | `map` | No link without an address |
| Preview shows the first lines of the Wikipedia article over the map, with its credit | `map` | The preview (app #144) asks for the first article, shows it with CC BY-SA credit and links; Close returns focus to Preview |
| Escape closes only the preview; the card stays | `map` | Escape in the dialog does not close the card too |
| A preview that cannot be loaded says so and still links to the article | `map` | A failed summary leaves a way to the article, without a credit for text not shown |
| Each Wikipedia link has its own Preview: French and Dutch in Brussels | `map` | Bilingual cards get a Preview per article; the French and the Dutch one each ask for their own article |
| Each Wikipedia link and its Preview share one frame | `map` | Preview visibly belongs to its article (app #153); the official link stays outside |
| An artwork names its artist and whom it is about, linked to their articles | `map` | People from Wikidata (app #151): a link and Preview per person; a maker without an article is not repeated |
| A Walloon monument links its architect in French; a person without an article is plain text | `map` | The card's language order for people too; no link without an article |
| The map follows the device position as it moves | `map` | While travelling the map moves along with the position (app #149) |
| After a drag the map stops following; the location button starts it again | `map` | The visitor's own view is never pulled away; the button shows and restarts following |
| A map rebuilt after the connection returns does not start following again after a drag | `map` | The visitor's choice survives a rebuild |
| Opening a card stops following, so its marker stays in view | `map` | A card holds the map still |
| A wall poem from Wikimedia Commons: named after its poet, approximate, linked to the photo | `map` | A work without a title, an approximate position, the Commons credit |

**Filter and labels**

| Test | File | Proves |
|---|---|---|
| Shows every kind by default, without a filter in the requests | `filter` | Everything on at first |
| Hiding public art asks for monuments and inventoried buildings only, and closes an open artwork card | `filter` | The filter reaches the API; no card of a hidden kind stays open |
| Hiding inventoried buildings asks for the other kinds and closes an open inventory card | `filter` | The *Inventoried* button (app #30) |
| Everything can be turned off: no requests, an empty map and a hint; on again drops the filter | `filter` | Deselecting all is allowed and costs no lookups |
| The count circles follow the filter | `filter` | Counts and markers show the same kinds |
| The kinds of public art open under Public art and filter on their own | `filter` | The six groups, `art=`, and Public art half on, all on and all off |
| An open card closes when its kind of art is hidden | `filter` | No card of a hidden group stays open |
| Resting the mouse on a monument shows its name; moving off hides it | `hover` | The label after a short rest |
| With a card open, other markers still get a label, the open one does not | `hover` | Exploring continues while a card is open |
| A Brussels label shows the French and Dutch name, equal | `hover` | Both names, the same size and weight |
| The label of an inventoried building says so, in French and Dutch | `hover` | *Inventoried building · Brussels* |
| A Brussels artwork label shows its French and Dutch title | `hover` | Both titles, then the kind, artist and year |
| An artwork label shows its artist and year | `hover` | The label's second line per kind |
| A mural's label names its kind of art | `hover` | The group of public art on the label |
| A Flemish label names the municipality | `hover` | The place from the source, not a fixed city |
| On a touch screen: a tap opens the card and no hover label appears | `hover` | Hover is for mice only |

**Search for a place**

| Test | File | Proves |
|---|---|---|
| The search box finds Liège by its Dutch name and flies the map there | `search` | Other-language names find the official one (app #164); Enter picks; focus returns |
| Brussels shows French and Dutch, and a click on a result flies there | `search` | Bilingual Brussels in the list; pointer choice |
| Only a listed place can be chosen: Enter with no match does nothing | `search` | No free-text submit (the owner's security requirement) |
| What is typed goes only to our own search, and only from three letters | `search` | Privacy: places stay on the device; objects only to `/api/search` |
| Arrow keys move through the results; Escape closes and returns to the magnifier | `search` | Keyboard and screen-reader use (ARIA combobox) |
| Escape in the search box closes only the search, not the page behind it | `search` | One Escape, one thing closed |
| "Tintin" finds the Tintin wall; choosing it flies there and opens its card | `search` | Objects in the same box (app #164 step 2) |
| Quick typing asks once, after the last key; fewer than three letters never | `search` | Few requests: the pause and the minimum |
| Places are still found when the object search fails | `search` | One half failing leaves the other |
| A long list scrolls within the screen; the arrow keys keep the highlight in view | `search` | On a phone-sized screen the list stays within the screen and scrolls; the arrow keys bring the last result into view (touch scrolling itself is checked by hand) |
| A full list says more was found; a shorter one does not | `search` | No paging (the data cannot be pulled), so a full list asks for another word (app #175) |
| A maker is found by name; choosing them shows all their works | `search` | Makers in the same box (app #168); the map fits their works |
| Choosing a maker turns every kind on in the filter | `search` | A maker's works are never hidden by the filter (app #168) |
| A work found by its maker names the maker | `search` | Why a work matched: "mural by Hergé" (app #168) |
| Text with other characters is not searched for objects | `search` | Odd text never leaves the device |
| Choosing an object of a kind the filter hides shows that kind again | `search` | The chosen object's marker is there under its card |
| Objects arriving later do not move the highlighted place | `search` | Enter picks what was highlighted |
| A town that is not a municipality is found, with the municipality it is in | `search` | Towns and villages (app #166): Arnemuiden, place in Middelburg |
| Coordinates as typed give a point; choosing it flies there and shows its card | `search` | Search by coordinates (app #176): one result, street level, a card with the decimals; never sent to the server |
| Coordinates in degrees, minutes and seconds, with compass letters, are read too | `search` | Google Maps' format; letters decide which is which; Escape closes the point's card |
| A point outside the map, or not on Earth, says so and offers nothing | `search` | Latitude first; nothing to choose, nothing sent |
| /api/search refuses fewer than three letters, other characters, SQL characters, LIKE characters, more than 60 characters (5 tests) | `search` | The server's own checks, before any database |

**Pages and navigation**

| Test | File | Proves |
|---|---|---|
| The menu lists the six pages in order | `panels` | Each page with its address, then *Install the app* |
| A link from About opens another page in place, without reloading the map | `panels` | Links between pages behave like the menu |
| After several page links, Close returns to the map | `panels` | About → Data → Legal, then Close: the map, not a previous page, and no reload |
| An address with a #section opens the page at that section | `panels` | `/map-guide#install` opens The map at *Use it as an app* |
| After moving between pages from the menu, Back returns to the map | `panels` | Page-to-page moves replace the history entry |
| Every page opens directly at its address (6 tests) | `panels` | `/about`, `/map-guide`, `/data`, `/sefkhet-abwy`, `/legal`, `/contact` |
| The menu opens a panel and Back closes it | `panels` | Menu navigation and browser history |
| Close on a directly opened panel returns to the map | `panels` | Closing works without history |
| Legal credits every data source with its licence | `panels` | Each publisher and licence, the no-copying statement, the contact address |
| Data says where the data comes from and that nothing is copied | `panels` | Per country: open datasets only, facts only, municipal monuments |
| Contact gives an address for rights and corrections | `panels` | Rights holders and corrections have their own entry |

**Install and updates**

| Test | File | Proves |
|---|---|---|
| Without an install prompt, Install the app leads to the how-to on The map | `install` | Safari and Firefox users get the steps (app #126) |
| With The map already open, Install the app still scrolls to the how-to | `install` | A section link works on the page that is already open |
| Where the browser can install, Install the app shows its prompt | `install` | Chrome, Edge and Android install in one step |
| Once installed, the menu has no install entry | `install` | No install offer inside the installed app |
| The installed app's shortcuts open existing pages | `install` | The manifest's shortcuts follow the menu pages |
| Serves the manifest and registers the service worker | `platform` | The app is installable |
| Once installed, the app and its map open without a connection | `platform` | The offline promise |
| With Chrome's "Update on reload", the page does not reload by itself | `update` | The reload loop of 1 Dec 2026 cannot come back (app #119) |
| Later hides the bar, and the page stays as it is | `update` | A new version never interrupts the visitor |
| A new version shows a bar, waits, and reloads when the visitor asks | `update` | Updates are offered, not forced; *Reload* switches to the new version |
| A reload returns to the same view instead of the position | `update` | The view is kept in the tab across a reload |
| A new visit in another tab opens on the position, not on a kept view | `update` | The kept view stays in its own tab |

**Platform, privacy and server functions**

| Test | File | Proves |
|---|---|---|
| Pages carry a Content-Security-Policy that the app runs under without violations | `platform` | The policy is present and does not block the app |
| The map loads from the app and the tile server only | `platform` | No other party receives requests |
| The licences of the software used are published | `platform` | The BSD and MIT notices are met |
| /api/health answers UP | `platform` | The server functions run |
| /api/health?check=database reports the database, never cached | `platform` | UP or DOWN with a matching 200 or 503, uncached, no error details |
| /api/health?check=database answers HEAD as it answers GET | `platform` | An uptime monitor's HEAD is not refused |
| /api/health?check=database answers UP on a deployment | `platform` | Acceptance reaches its database. *Skipped on a local build* (§6) |
| /api/geo answers without an IP position when location headers are missing | `platform` | No position is invented. *Skipped on Vercel* (§6) |
| /api/geo uses the Vercel headers when reached directly | `platform` | Header parsing. *Skipped on Vercel* (§6) |
| /api/geo prefers the Cloudflare headers behind the proxy | `platform` | Behind Cloudflare, the visitor's own position wins |
| /api/monument-counts refuses a missing or oversized box without a lookup | `platform` | Input checks run before any database lookup |
| /api/places refuses an incomplete or oversized box without a lookup | `platform` | Input checks run before any database lookup |
| /api/places and /api/monument-counts refuse an unknown kind or kind of art without a lookup | `platform` | The filter is checked before any lookup |
| The Wikipedia preview refuses an unknown language and a title that is too long | `platform` | `/api/wiki-summary` only asks Wikipedia for a title in the app's languages |

**Speed**

| Test | File | Proves |
|---|---|---|
| The map opens, shows tiles and asks for data within the time limits | `performance` | Largest contentful paint under 5 s; map ready and first tiles under 8 s; first data request under 9 s (app #111) |
| After a drag, the map asks for the new view within the time limit | `performance` | The request goes out within 2 s of letting go |

## 6. Entry, exit and known deviations

- **Before merging** to the app's `main`: app CI green (lint, end-to-end with the
  size budget, audit), and the review done.
- **Before merging** here: the `acceptance` check green (lint, and the tests
  load), and the tests passing in the app's CI or locally.
- **Before release**, for larger changes: the change on the `acceptance` branch,
  the acceptance run green, and a manual check of the acceptance address.
- **Known skips:** the two `/api/geo` tests that set `x-vercel-ip-*` headers skip
  on a Vercel deployment, where Vercel sets those headers itself from the
  caller's real address. The database-UP test skips on a local build, which in
  CI has no database. Each run therefore shows one or two skipped tests.
- **Retries:** one retry in CI. A test that needs it is a flaky test and is
  fixed, not tolerated (§7).

## 7. Flaky tests

A flaky test passes on its retry, so the run stays green and the problem hides.
Check the log for `flaky` from time to time, not only red runs.

| Test | What went wrong | Fix |
|---|---|---|
| Panning stops 10 km past the borders (tests #26) | A drag stopped a zoom still under way; clicks during a zoom animation were lost | One zoom level at a time, each confirmed by the next request |
| Quick wheel steps ask for the final level (tests #26) | `page.mouse.wheel` took up to 1.5 s per step on a busy runner, longer than the app's 120 ms wait | The test drives the page's clock (`page.clock`) |
| Later hides the bar; Reload switches (app #128) | The app announced the same waiting version twice; the simulation raced between two script addresses | The app announces each version once, and Reload waits for the switch |
| After a drag, the map asks for the new view (app #118) | A late request from the first load, started during the drag, counted as the new one; the time was measured too late. It failed 9 of 10 runs on its own, and showed impossible times (20 ms) | The release is timed in the page at `pointerup`, and the test waits for a request that started after it |
| Zooming out stops at the whole Benelux (app #118) | The helper waited 2 s for a request after each click and stopped early on a busy runner (7 of 26 runs) | It clicks until Zoom out reports its end (`aria-disabled`) |

**The rule that follows:** no fixed pauses for timing. Wait for a signal the app
gives (a request, a state, an attribute), or drive the page's clock.

- `waitForSettled(page, n)` waits until the map has stopped and drawn `n`
  markers. The app sets `data-settled-markers` on the map once it has stopped,
  has no markers on the way and has drawn everything, and removes it from a move
  or a filter change until the new markers are drawn. Use it before a tap that must hit, or
  must miss, a marker.
- `holds(page, ms, check)` watches that something stays true for a while: for
  what must *not* happen.
- `pause(page, ms)` is left for one place where the pause is part of the test
  itself: two separate wheel gestures (`map.spec.js`). The reason is stated
  there.
- Only `holds()` and `pause()` contain a timed wait; `npm run lint` reports any
  other.

## 8. Process

- **App and tests change together.** When this repository has a branch with the
  same name as an app branch, the app's CI uses it, so a change to the app and
  its tests are reviewed together.
- **New behaviour gets a test** before it is merged. Each test states in its name
  what it proves.
- **Stubs follow the real API.** When a server function's answer changes, the
  stub in `tests/fixtures.js` changes in the same pair of pull requests.
- **The commercial copy** (Tjolo2) keeps the same file names, test names and
  helpers in its `e2e/` folder, so tests can be copied across unchanged.

## 9. Known gaps and next steps

| Gap | Risk | Next step |
|---|---|---|
| No unit tests | Small pure functions (input checks, zoom levels, count labels) are only tested through the browser | Vitest in the app repository for those functions |
| Database functions untested | A wrong SQL change is caught only by hand | Run the SQL functions against the acceptance database in CI |
| Imports untested | A change in a source's format could import bad data | Field-mapping tests with recorded source responses; the raw downloads per import (app #123) make those possible |
| Restore not exercised | The weekly check reads every backup file back, but no restore is written anywhere | A yearly restore into acceptance by hand, as on 1 Dec 2026 (40 s) |
| Chromium only | Safari and Firefox users could see problems first | Add WebKit and Firefox once headless WebGL is reliable enough |
| No real mobile devices | Touch and small screens are only covered by desktop Chromium | Manual checks on phones (app #62), later a device cloud |
| No accessibility audit | Contrast or labelling problems go unnoticed | `@axe-core/playwright` on the map and every panel (app #121) |
| Position symbol outside the bounds | Not checked that no symbol is drawn for a visitor outside the Benelux: it is drawn on the map's canvas | Extend the map's test attribute, or a screenshot comparison |
| No visual checks | Layout regressions go unnoticed | Screenshot comparison for the map and panels |
| Speed of the servers | API timing and Lighthouse only report, they fail on nothing yet | Set `API_P95_LIMIT_MS` and Lighthouse limits after a few weeks of numbers (app #124) |
| Install on a device that has the app | Firefox, Safari and browsers on iOS can't tell, so the entry still shows there | None possible; Chrome and Edge are covered (app #132) |
