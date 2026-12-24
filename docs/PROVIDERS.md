# Outside services

Nothing here is contacted before **Online maps** is turned on. Then the services see your IP address and
which places you look at. The list was checked on 24 December 2026; terms can change.

## Without a key

| Service | Used for | Terms | Limits |
|---|---|---|---|
| [OpenFreeMap](https://openfreemap.org) | Building outlines and heights, roads, borders, names | Free, also in apps. Data: OpenStreetMap (ODbL) | None stated, no guarantee |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | Heights of the ground | Open data, [credits per country](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | None stated |
| [EOxCloudless](https://cloudless.eox.at) | The whole Earth from space, 10 m per pixel | CC BY-NC-SA 4.0: **not for commercial use** | None stated |
| [PDOK](https://www.pdok.nl) | Aerial photos, Netherlands | CC BY 4.0 | None stated |
| [USGS](https://www.usgs.gov) | Aerial photos, United States | Public domain | None stated |
| [swisstopo](https://www.geo.admin.ch/en/general-terms-of-use-fsdi) | Aerial photos, Switzerland | Free with credit, desktop apps included | Fair use |
| [basemap.at](https://basemap.at) | Aerial photos, Austria | CC BY 4.0 | None stated |
| [PNOA](https://pnoa.ign.es) | Aerial photos, Spain | CC BY 4.0 | None stated |
| [IGN BD ORTHO](https://www.data.gouv.fr/datasets/bd-ortho-r) | Aerial photos, France | Licence Ouverte 2.0 | None stated |
| [ČÚZK](https://geoportal.cuzk.cz) | Aerial photos, Czech Republic | CC BY 4.0 | None stated |
| [adsb.lol](https://www.adsb.lol/docs/open-data/api/) | Live radar: positions, and usual routes gathered by volunteers | ODbL 1.0 | 500 requests a day per IP address |
| [GSI](https://maps.gsi.go.jp/development/ichiran.html) | Aerial photos, Japan | Free with credit | None stated |

**If you sell a version of AeroFlow**, replace EOxCloudless or buy its license. Everything else allows it.

## With your own key

| Service | Used for | Cost | Restrictions |
|---|---|---|---|
| [Google Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/usage-and-billing) | Photo cities | 1,000 free sessions a month, then $6 per 1,000 | Needs a billing account. Not for new projects billed in the European Economic Area |
| [Cesium ion](https://cesium.com/platform/cesium-ion/pricing/) | The same photo cities | 1,000 a month free for personal use | Individual use only |

Each user brings a key of their own. It is kept by the operating system (Windows Credential Manager, or
the keychain), and only the Rust side uses it: see `src-tauri/src/keys.rs`. AeroFlow never ships a key.

## Live radar

One request covers 250 nautical miles and is repeated every 15 seconds, only while the radar is on screen.
At that pace 500 requests last about two hours. adsb.lol gives no guarantee of coverage: aircraft without
ADS-B, or out of reach of a volunteer's antenna, are missing. Fields that weren't reported are shown as
"Not reported". Positions between two answers are estimated from speed and heading for at most a minute.
The radar is not for navigation or safety.

Another source is one object that follows `RadarSource` in `src/radar/types.ts`. A source with invented
flights must set `demo: true`, so that the screen says so.

## Adding a source

Add it to `src/world/sources.ts` and its host to `connect-src` in `src-tauri/tauri.conf.json`. In the pull
request, link its terms and say what they allow. "It loads without a key" is not a license.
