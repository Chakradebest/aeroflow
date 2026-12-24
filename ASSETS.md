# Assets and their licenses

The MIT license covers AeroFlow's code. It does not cover the files below.

| File | Origin | License and credit |
|---|---|---|
| `public/earth/day.webp`, `water.webp` | [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/), August 2004, 21600 × 10800. Scaled to 8192 × 4096 and sharpened; the water mask is derived from it | Free to use with credit: NASA Earth Observatory |
| `public/earth/lights.webp` | [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), 13500 × 6750. Scaled, and reduced to the lamps alone | Free to use with credit: NASA Earth Observatory |
| `public/earth/clouds.webp` | [8K Earth clouds](https://www.solarsystemscope.com/textures/), Solar System Scope. Converted to grayscale WebP | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/earth/height.png` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), zoom 4, turned into a relief map by `tools/earth_height.py` | Open data. Sources there include SRTM, GMTED2010 and ETOPO1; [credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| `src/data/airports.json` | [OurAirports](https://ourairports.com/data/), 23 December 2026. Only airports with scheduled flights and an IATA code | Public domain |
| `src/data/airlines.ts`, `aircraft.ts` | Facts from the Wikipedia pages that each entry names, read on 23 December 2026 | Facts only; no text was copied |
| `public/aircraft/*.glb`, `*.png` | Made for AeroFlow by `tools/blender/aircraft.py`, from published length, span, height and fuselage width. **Approximate**: the outlines and proportions follow the real type, but details don't | MIT |
| `src/aircraft/livery.ts` | Color schemes that resemble the airlines'. No logos, names or artwork | MIT |
| `public/cabin/*.glb` | Made for AeroFlow by `tools/blender/cabin.py` and `cockpit.py`. Cabin widths are published figures, the rest is estimated. Light is path traced and baked. **Approximate** for cabins, **generic** for the two cockpits | MIT |
| `src/cabin/plans.ts` | Seats per class from the Wikipedia fleet tables named in `airlines.ts`, read on 24 December 2026. Seats side by side are the usual number per type; row numbers, spacing, galleys and doors are AeroFlow's own arrangement: **approximate** | Facts only |
| `src/cabin/look.ts` | Cabin colors that resemble the airlines'. No logos or patterns | MIT |
| All sounds | Calculated while the app runs, by `src/sound/synth.ts`. Nothing is recorded, so no aircraft sound is authentic | MIT |
| B612 Mono (from `@fontsource/b612-mono`) | [B612](https://github.com/polarsys/b612) | SIL Open Font License 1.1 |
| `src-tauri/icons` | Drawn for AeroFlow | MIT |

The app shows the picture credits in Settings, under Earth.

To make the Earth pictures again, put the originals in `.earth-source` as `day.jpg`, `night.jpg` and
`clouds.jpg`, and run `python tools/earth_textures.py`. It needs Pillow and NumPy.

To update the airports, put `airports.csv` and `countries.csv` from OurAirports in `.airport-source`
and run `python tools/airports.py`.

## Adding an asset

Run `npm run assets` first. It checks that every file is described here, that models have a sensible size,
form and number of faces, and that every aircraft and cabin has the parts the app looks for.

An asset is accepted only when a pull request states all of these:

1. Where it comes from, with a link, and who made it
2. Its license, which must allow redistribution in a public repository
3. What was changed
4. For aircraft: manufacturer, family, variant, and whether the model is **verified**, **approximate** or **generic**
5. For cabins: airline, aircraft, and the published source of the seat layout
6. For sounds: what was recorded and where. "A350 cabin" needs an A350

Being on the internet is not a license, and neither is AeroFlow being open source. Airline names and
liveries are trademarks. Don't add logos or livery artwork without written permission or a clear legal
basis; describe that basis in the pull request.
