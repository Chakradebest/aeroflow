/**
 * Where the pictures come from. Each source was checked on 24 December 2026: its terms allow
 * this use, and it needs no key. docs/PROVIDERS.md has the details and links.
 */
import { inside } from './tiles';

export interface Photos {
  id: string;
  label: string;
  /** Shown while its pictures are on screen. */
  credit: string;
  url: (z: number, x: number, y: number) => string;
  /** Finest level that it has. */
  finest: number;
  /** West, south, east, north. */
  bounds: [number, number, number, number];
  /** Only inside this outline, for sources that show something poor outside it. */
  outline?: [number, number][];
}

const link = (href: string, text: string) => `<a href="${href}" target="_blank">${text}</a>`;

/** The whole world, at 10 meters per pixel. */
export const SENTINEL: Photos = {
  id: 'sentinel',
  label: 'Sentinel-2 cloudless 2025',
  credit: `${link('https://cloudless.eox.at', 'EOxCloudless')} by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2025)`,
  url: (z, x, y) =>
    `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/GoogleMapsCompatible/${z}/${y}/${x}.jpg`,
  finest: 14,
  bounds: [-180, -85, 180, 85],
};

/** Below this level the photos from space are as good, the same everywhere, and all from one quick server. */
export const AERIAL_FROM = 14;

/** Photos from aircraft, sharp enough to see cars. Published as open data by these countries. */
export const AERIAL: Photos[] = [
  {
    id: 'nl',
    label: 'Netherlands',
    credit: `${link('https://www.pdok.nl', 'Luchtfoto: PDOK')}, CC BY 4.0`,
    url: (z, x, y) =>
      `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`,
    finest: 19,
    bounds: [3.3, 50.7, 7.3, 53.7],
  },
  {
    id: 'us',
    label: 'United States',
    credit: `Map services and data available from ${link('https://www.usgs.gov', 'U.S. Geological Survey')}, National Geospatial Program`,
    url: (z, x, y) =>
      `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`,
    finest: 16,
    bounds: [-125, 24.4, -66.8, 49.5],
  },
  {
    id: 'ch',
    label: 'Switzerland',
    credit: link('https://www.swisstopo.admin.ch', '© Data: swisstopo'),
    url: (z, x, y) =>
      `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`,
    finest: 19,
    bounds: [5.9, 45.8, 10.5, 47.8],
  },
  {
    id: 'at',
    label: 'Austria',
    credit: `Data source: ${link('https://basemap.at', 'basemap.at')}`,
    url: (z, x, y) =>
      `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`,
    finest: 19,
    bounds: [9.5, 46.3, 17.2, 49.1],
  },
  {
    id: 'es',
    label: 'Spain',
    credit: `${link('https://www.scne.es', 'PNOA: scne.es')}, CC BY 4.0`,
    url: (z, x, y) =>
      `https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`,
    finest: 19,
    bounds: [-9.4, 35.9, 4.4, 43.9],
    // Drawn roughly, just inside the borders with Portugal and France.
    outline: [
      [-9.4, 43.9], [-1.8, 43.4], [-1.3, 42.95], [0.7, 42.75], [1.5, 42.35], [3.3, 42.4],
      [4.4, 40.2], [4.4, 38.5], [0.5, 38.4], [-1.5, 36.6], [-5.6, 35.95], [-7.35, 37.1],
      [-7.4, 37.5], [-6.95, 38.2], [-7.2, 38.8], [-7.4, 39.5], [-6.85, 40.2], [-6.75, 41],
      [-6.3, 41.6], [-6.6, 41.95], [-8.1, 41.85], [-9.4, 41.95],
    ],
  },
  {
    id: 'fr',
    label: 'France',
    credit: `${link('https://www.data.gouv.fr/datasets/bd-ortho-r', 'IGN BD ORTHO')}, Licence Ouverte 2.0`,
    url: (z, x, y) =>
      `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`,
    finest: 19,
    bounds: [-5.2, 41.3, 9.6, 51.1],
  },
  {
    id: 'cz',
    label: 'Czech Republic',
    credit: `${link('https://geoportal.cuzk.cz', '© ČÚZK')}, CC BY 4.0`,
    url: (z, x, y) =>
      `https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/${z}/${y}/${x}`,
    finest: 19,
    bounds: [12.1, 48.55, 18.9, 51.06],
  },
  {
    id: 'jp',
    label: 'Japan',
    credit: link('https://maps.gsi.go.jp/development/ichiran.html', '国土地理院 (GSI Japan)'),
    url: (z, x, y) => `https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`,
    finest: 18,
    bounds: [122.9, 24, 146, 45.6],
  },
];

/** The best aerial source for a place, if there is one. */
export function aerialAt(lon: number, lat: number): Photos | undefined {
  return AERIAL.find(({ bounds: [west, south, east, north], outline }) => {
    const within = lon > west && lon < east && lat > south && lat < north;
    return within && (!outline || inside(outline, lon, lat));
  });
}

export const TERRAIN_CREDIT = link(
  'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
  'Terrain Tiles',
);
export const OSM_CREDIT = `${link('https://openfreemap.org', 'OpenFreeMap')} © ${link('https://www.openmaptiles.org/', 'OpenMapTiles')} Data from ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}`;
export const NASA_CREDIT = 'NASA Earth Observatory';
