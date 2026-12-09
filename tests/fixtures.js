/**
 * Shared test setup: stubs for everything the app fetches from the network,
 * so the tests are fast, repeatable and never load OpenStreetMap's servers.
 *
 * Protected deployments: when VERCEL_BYPASS is set, the Vercel protection
 * bypass header is added to requests for the app's own address only, so
 * the value never reaches third parties such as the tile server.
 */
import { test as base, expect } from '@playwright/test';

const BYPASS = process.env.VERCEL_BYPASS
  ? { 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS }
  : null;

/** Hotel New York, Rotterdam: the test device position. */
export const DEVICE = { latitude: 51.9054, longitude: 4.4874, accuracy: 20 };

/** What /api/geo answers when the IP lookup works. */
export const IP_GEO = {
  available: true, source: 'ip', latitude: 52.3676, longitude: 4.9041,
  city: 'Amsterdam', region: 'NH', country: 'NL',
};

/**
 * What /api/places answers: two real monuments. The first is Hotel New York
 * itself, moved onto the device position so it sits exactly at the map centre.
 */
export const PLACES = [
  {
    kind: 'monument',
    id: '23281.00', number: 513872, name: 'v.m. Kant. Holland Amerika Lijn', type: 'Kantoorgebouw',
    address: 'Koninginnenhoofd 1', place: 'Rotterdam',
    url: 'https://monumentenregister.cultureelerfgoed.nl/monumenten/513872',
    latitude: DEVICE.latitude, longitude: DEVICE.longitude,
  },
  {
    kind: 'monument',
    id: '19826.00', number: 32847, name: null, type: 'Vergadering en vereniging',
    address: 'Veerkade 10', place: 'Rotterdam',
    url: 'https://monumentenregister.cultureelerfgoed.nl/monumenten/32847',
    latitude: 51.9079, longitude: 4.4806,
  },
];

/**
 * A public artwork as /api/places returns it (facts from Wikidata, CC0),
 * moved onto the device position so it sits at the map centre.
 */
export const ARTWORK = {
  kind: 'artwork',
  id: 'Q102080942', name: 'Obelisk', artists: 'Herman Makkink', year: 1991, type: 'kunstwerk',
  url: 'https://www.wikidata.org/wiki/Q102080942',
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * A mural as /api/places returns it (Wikidata, CC0): Melly Shum Hates Her Job
 * by Ken Lum, at the device position. Its group is `mural`.
 */
export const MURAL = {
  kind: 'artwork', source: 'wikidata',
  id: 'Q20888382', name: 'Melly Shum Hates Her Job', artists: 'Ken Lum', year: 1990, type: 'kunstwerk',
  url: 'https://www.wikidata.org/wiki/Q20888382', art: ['mural'],
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * A wall poem found through Wikimedia Commons, as /api/places returns it:
 * no title, so the card calls it after its poet; the position is taken from
 * the street, so it is approximate. At the device position.
 */
export const POEM = {
  kind: 'artwork', source: 'commons',
  id: 'maastunnel-jan-prins', name: null, artists: 'Jan Prins', year: null, type: 'muurgedicht',
  address: 'Maastunnel, toegangsgebouw Zuid', art: ['poetry'], approximate: true,
  url: 'https://commons.wikimedia.org/wiki/File:Gedicht_van_Jan_Prins_in_het_toegangsgebouw_Zuid_van_de_Maastunnel_(01).jpg',
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * Protected heritage in Brussels (urban.brussels, CC-BY 4.0) and Antwerp
 * (Onroerend Erfgoed, Free Open Data Licence Flanders) as /api/places returns
 * it, moved onto the device position. Real objects; the facts are unchanged.
 * Brussels is bilingual: `names` holds each language version in display
 * order, French first.
 */
export const BRUSSELS = {
  kind: 'monument', source: 'brussels',
  id: '171', number: null,
  name: 'Ancien atelier et habitation de Clas Grüner Sterner / Voormalig atelier en woning van Clas Grüner Sterner',
  names: [
    { lang: 'fr', name: 'Ancien atelier et habitation de Clas Grüner Sterner', address: 'Rue du Lac 6', place: '1050 Ixelles' },
    { lang: 'nl', name: 'Voormalig atelier en woning van Clas Grüner Sterner', address: 'Meerstraat 6', place: '1050 Elsene' },
  ],
  type: 'Monument', address: 'Rue du Lac 6 / Meerstraat 6', place: '1050 Ixelles / 1050 Elsene',
  status: 'protected', since: '2003-10-23', reference: '2071-0119', country: 'BE',
  url: 'https://doc.patrimoine.brussels/REGISTRE/AG/035_022.pdf',
  wikipedia: {
    fr: 'Atelier du maître-verrier Sterner',
    nl: 'Atelier van meester-glazenier Sterner',
    en: "Sterner's Studio",
  },
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * A rijksmonument with a Dutch Wikipedia article (found through Wikidata),
 * moved onto the device position.
 */
/**
 * An inventoried building in Brussels (app #30), as /api/places returns it:
 * in the legal inventory, not protected; names and addresses in French and
 * Dutch, each with its inventory page. Real entry, moved onto the device
 * position.
 */
export const BRUSSELS_INVENTORY = {
  kind: 'inventoried', source: 'brussels-inventory',
  id: '2', reference: '2', name: 'Immeuble de bureaux / Kantoorgebouw', type: null,
  address: 'Rue de la Madeleine 63 / Magdalenasteenweg 63',
  place: '1000 Bruxelles Pentagone / 1000 Brussel Vijfhoek',
  status: 'inventoried', since: '2024-08-19', country: 'BE',
  makers: 'Jean ROMBAUX (1958-1959), Philippe DUMONT (1958-1959)', year: 1958,
  url: 'https://monument.heritage.brussels/fr/Bruxelles_Pentagone/Place_de_l_Albertine/1/37946',
  names: [
    { lang: 'fr', name: 'Immeuble de bureaux', address: 'Rue de la Madeleine 63', place: '1000 Bruxelles Pentagone',
      url: 'https://monument.heritage.brussels/fr/Bruxelles_Pentagone/Place_de_l_Albertine/1/37946' },
    { lang: 'nl', name: 'Kantoorgebouw', address: 'Magdalenasteenweg 63', place: '1000 Brussel Vijfhoek',
      url: 'https://monument.heritage.brussels/nl/Brussel_Vijfhoek/Albertinaplein/1/37946' },
  ],
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/** An established, not protected, building in Antwerp (app #30). Real entry, moved. */
export const ANTWERP_INVENTORY = {
  kind: 'inventoried', source: 'antwerp-inventory',
  id: '100543', reference: '100543', name: 'Traditioneel diephuis', type: null,
  address: 'Hoofdkerkstraat 4', place: 'Antwerpen',
  status: 'inventoried', since: '2019-03-29', country: 'BE', names: null,
  url: 'https://inventaris.onroerenderfgoed.be/aanduidingsobjecten/100543',
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * Public art in Brussels (app #31), from Wikidata: the title in French and
 * Dutch, side by side. Real work (Madame Chapeau by Tom Frantzen), moved onto
 * the device position.
 */
export const BRUSSELS_ART = {
  kind: 'artwork', source: 'wikidata',
  id: 'Q101094732', name: 'statue de Madame Chapeau', artists: 'Tom Frantzen', year: 2000, type: 'sculpture',
  url: 'https://www.wikidata.org/wiki/Q101094732', art: ['sculpture'],
  names: [{ lang: 'fr', name: 'statue de Madame Chapeau' }, { lang: 'nl', name: 'standbeeld van Madame Chapeau' }],
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * A comic-strip wall from the City of Brussels (app #31): French and Dutch
 * titles, a link to its page on the route, credit CC0. Real work, moved onto
 * the device position.
 */
export const COMIC_WALL = {
  kind: 'artwork', source: 'brussels-city',
  id: 'bd-apres-midi-place-bockstael', name: 'Après-midi place Bockstael', artists: 'Elodie Shanta', year: 2021,
  type: 'fresque BD / stripmuur', url: 'https://www.parcoursbd.brussels/fresques/apres-midi-place-bockstael/', art: ['mural'],
  names: [{ lang: 'fr', name: 'Après-midi place Bockstael' }, { lang: 'nl', name: 's Namiddags aan het Bockstaelplein' }],
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/** A work on the City of Brussels' Street Art route (app #31): credit CC BY 4.0. */
export const STREET_ART = {
  kind: 'artwork', source: 'brussels-street-art',
  id: 'STA_000001', name: 'I just write my name', artists: 'L’Atlas', year: 2013, type: 'street art',
  url: 'https://parcoursstreetart.brussels/oeuvres/latlas-place-sainte-catherine-44-1000-bruxelles/', art: ['mural'],
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

export const WITTE_HUIS = {
  kind: 'monument', source: 'rce',
  id: '56779.00', number: 334003, name: 'Witte Huis', type: 'Handel en kantoor',
  address: 'Geldersekade 1', place: 'Rotterdam',
  url: 'https://monumentenregister.cultureelerfgoed.nl/monumenten/334003',
  wikipedia: { nl: 'Witte Huis (Rotterdam)', en: 'Witte Huis' },
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

export const ANTWERP = {
  kind: 'monument', source: 'flanders',
  id: '5765', number: null, name: 'Huis Guiette', names: null,
  type: 'Monument', address: 'Populierenlaan 32', place: 'Antwerpen',
  status: 'protected', since: '1978-04-24', reference: '5765', country: 'BE',
  url: 'https://inventaris.onroerenderfgoed.be/aanduidingsobjecten/5765',
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * Classified heritage in Wallonia (SPW, Agence wallonne du Patrimoine,
 * CC-BY 4.0), as /api/places returns it: no address, the official
 * description as its name, the municipality from its code. With articles in
 * Dutch and French, so the card can show French first.
 */
export const WALLONIA = {
  kind: 'monument', source: 'wallonia',
  id: '62003-CLT-0009-01', number: null, name: 'Fort de Loncin,rue des Héros, 17', names: null,
  type: 'Monument classé', address: null, place: 'Ans',
  status: 'protected', since: '2004-06-11', reference: '62003-CLT-0009-01', country: 'BE',
  url: 'https://territoire.wallonie.be/fr/liendoc/BC_PAT/62003-CLT-0009-01',
  wikipedia: { nl: 'Fort van Loncin', fr: 'Fort de Loncin' },
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * Protected heritage in Luxembourg, from Wikidata (CC0), as /api/places
 * returns it: Luxembourgish and French side by side, Luxembourgish first; no
 * address; the protection in the official terms; linked to its Wikidata item.
 */
export const LUXEMBOURG = {
  kind: 'monument', source: 'wikidata-lu',
  id: 'Q13103031', number: null,
  name: 'Hinzerter Kräiz / Monument national de la résistance et de la déportation',
  names: [
    { lang: 'lb', name: 'Hinzerter Kräiz', address: null, place: 'Lëtzebuerg' },
    { lang: 'fr', name: 'Monument national de la résistance et de la déportation', address: null, place: 'Luxembourg' },
  ],
  type: 'Patrimoine culturel national', address: null, place: 'Lëtzebuerg / Luxembourg',
  status: 'protected', since: '2011-11-18', reference: 'Q13103031', country: 'LU',
  url: 'https://www.wikidata.org/wiki/Q13103031',
  // Articles in more languages than the card shows: Luxembourgish and French, not Dutch.
  wikipedia: { lb: 'Hinzerter Kräiz', fr: 'Croix de Hinzert', nl: 'Hinzerter Kreuz' },
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/** A Dutch municipal monument, from Wikidata (app issue #55): Feyenoord's stadium. */
export const MUNICIPAL = {
  kind: 'monument', source: 'wikidata-gm',
  id: 'Q330298', number: null,
  name: 'Stadion Feĳenoord', names: null,
  type: 'Gemeentelijk monument', address: 'Van Zandvlietplein 1', place: 'Rotterdam',
  status: 'protected', since: '1991-10-29', reference: 'Q330298', country: 'NL',
  url: 'https://www.wikidata.org/wiki/Q330298',
  wikipedia: { nl: 'Stadion Feijenoord', en: 'De Kuip' },
  latitude: DEVICE.latitude, longitude: DEVICE.longitude,
};

/**
 * What /api/monument-counts answers: one cell at the device position, so it
 * sits at the map centre, and one a little to the north-east.
 */
export const CELLS = [
  { latitude: DEVICE.latitude, longitude: DEVICE.longitude, count: 1234 },
  { latitude: 51.95, longitude: 4.55, count: 7 },
];

// Any valid PNG will do as a map tile: a single white pixel.
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64',
);

export const test = base.extend({
  /** Browser requests to the app itself carry the bypass header, if any. */
  context: async ({ context, baseURL }, use) => {
    if (BYPASS) {
      const origin = new URL(baseURL).origin;
      await context.route((url) => url.origin === origin, (route) =>
        route.fallback({ headers: { ...route.request().headers(), ...BYPASS } }));
    }
    await use(context);
  },

  /** API requests (the `request` fixture) carry the bypass header, if any. */
  request: async ({ playwright, baseURL }, use) => {
    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: BYPASS ?? {} });
    await use(api);
    await api.dispose();
  },

  /**
   * Installs the network stubs on the browser context, so requests made by the
   * service worker are stubbed too. Call before page.goto():
   *
   *   const net = await stubNetwork({ geo: IP_GEO });
   *
   * `geo` is the /api/geo answer (default: no IP location).
   * `places` is the /api/places answer (default: PLACES).
   * `tooMany: true` makes /api/places answer that the visible area holds more
   * places than it shows, as in a dense city centre.
   * `cells` is the /api/monument-counts answer (default: CELLS).
   * `areas` is the counts per area (app #188), served as both
   * /area-counts.json and /area-counts-neighbourhoods.json: { levels: { country:
   * [...], ... } }. Without it they are not found, and the map shows the grid
   * counts instead, as a layer without areas does; tests that read the view
   * from the count requests rely on that.
   * Like the server, /api/places keeps only the kinds in `kinds=`, the monuments in
   * `monuments=` (national or municipal) and the
   * groups of public art in `art=` when given.
   * `search` is the /api/search answer's results and `makers` its makers
   * (default: none of either); the texts asked for are in `searchRequests`.
   * Returns `placesRequests`, the parsed centre (lat/lon), visible box and
   * kinds (null for all) of every /api/places call, and `countsRequests`, the
   * parsed box, zoom and kinds of every count request.
   */
  stubNetwork: async ({ context }, use) => {
    await use(async ({ geo = { available: false, source: 'ip' }, places = PLACES, cells = CELLS, tooMany = false, search = [], makers = [], areas = null } = {}) => {
      const placesRequests = [];
      const countsRequests = [];
      const searchRequests = [];

      await context.route('**/api/search?*', (route) => {
        searchRequests.push(new URL(route.request().url()).searchParams.get('q'));
        return route.fulfill({ json: { results: search, makers } });
      });

      await context.route('https://tile.openstreetmap.org/**', (route) =>
        route.fulfill({ contentType: 'image/png', body: TILE }));

      await context.route('**/api/geo', (route) => route.fulfill({ json: geo }));

      await context.route(/\/area-counts(-neighbourhoods)?\.json$/, (route) =>
        (areas ? route.fulfill({ json: areas }) : route.fulfill({ status: 404, body: 'Not found' })));

      await context.route('**/api/places?*', (route) => {
        const url = new URL(route.request().url());
        const read = (k) => (url.searchParams.has(k) ? Number(url.searchParams.get(k)) : null);
        placesRequests.push({
          lat: read('lat'), lon: read('lon'),
          west: read('west'), south: read('south'), east: read('east'), north: read('north'),
          kinds: url.searchParams.get('kinds'), art: url.searchParams.get('art'), monuments: url.searchParams.get('monuments'),
        });
        const kinds = url.searchParams.get('kinds')?.split(',');
        const art = url.searchParams.get('art')?.split(',');
        const monuments = url.searchParams.get('monuments');
        const shown = places.filter((p) => (!kinds || kinds.includes(p.kind))
          && (!art || p.kind !== 'artwork' || (p.art ?? ['other']).some((t) => art.includes(t)))
          && (!monuments || p.kind !== 'monument' || (p.source === 'wikidata-gm') === (monuments === 'municipal')));
        return route.fulfill({ json: tooMany ? { places: [], tooMany: true } : { places: shown } });
      });

      await context.route('**/api/monument-counts?*', (route) => {
        const url = new URL(route.request().url());
        const read = (k) => Number(url.searchParams.get(k));
        countsRequests.push({
          west: read('west'), south: read('south'), east: read('east'), north: read('north'), zoom: read('zoom'),
          kinds: url.searchParams.get('kinds'), art: url.searchParams.get('art'),
        });
        return route.fulfill({ json: { cells } });
      });

      return { placesRequests, countsRequests, searchRequests };
    });
  },
});

// holds() and pause() hold the only timed waits in the tests, so the lint
// rule against fixed waits is switched off on those two lines only.

/**
 * Watches that something stays true for `ms`: for what must NOT happen, such
 * as an extra request, a card or a label. It checks every 100 ms, so a brief
 * change is caught too, not only the state at the end.
 */
export async function holds(page, ms, check) {
  const end = Date.now() + ms;
  await check();
  while (Date.now() < end) {
    await page.waitForTimeout(100); // eslint-disable-line playwright/no-wait-for-timeout, sonarjs/no-fixed-wait-in-tests -- an absence can only be watched for a while
    await check();
  }
}

/**
 * A pause that is part of what the test does, not a wait for a state the
 * test can see: a user's rhythm between wheel steps, or time for the map to
 * draw what it has received (the app gives no signal for that). Say why at
 * each use.
 */
export async function pause(page, ms) {
  await page.waitForTimeout(ms); // eslint-disable-line playwright/no-wait-for-timeout, sonarjs/no-fixed-wait-in-tests -- the pause is part of the test
}

/**
 * Waits until the map has stopped and drawn everything, showing `markers`
 * markers. The app sets data-settled-markers on the map once it is idle and
 * removes it while the map moves or redraws (app #118). A tap finds only what
 * is drawn, so this replaces a fixed pause before a tap.
 */
export async function waitForSettled(page, markers) {
  await expect(page.locator(`[data-settled-markers="${markers}"]`)).toHaveCount(1, { timeout: 15_000 });
}

/** The map has finished loading when its controls appear. */
export async function waitForMap(page) {
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible({ timeout: 60_000 });
}

export { expect };
