# Assets and their licenses

The MIT license covers AeroFlow's code. It does not cover the files below, unless the last column says so.

| File | Origin | License and credit |
|---|---|---|
| `public/earth/day.webp`, `water.webp` | [Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/), August 2004, 21600 × 10800. Scaled to 8192 × 4096 and sharpened; the water mask is derived from it | Free to use with credit: NASA Earth Observatory |
| `public/earth/tiles` | The same picture of Blue Marble, 16384 dots wide, cut into squares by `tools/earth_tiles.py` | Free to use with credit: NASA Earth Observatory |
| `public/earth/relief.webp` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), zoom 4, as heights in steps of 4 m, by the same tool | Open data, credits as for `height.png` |
| `public/earth/lights.webp` | [Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), 13500 × 6750. Scaled, and reduced to the lamps alone | Free to use with credit: NASA Earth Observatory |
| `public/icons/*.svg`, `src-tauri/icons/*` | Drawn by code in `tools/icons/draw.mjs`. The tile and four drawings (rocket, crayon texture, paper plane, compass) come from Sorty, a project of the same author | MIT |
| `public/earth/swatch.webp` | A detail of `day.webp` | Free to use with credit: NASA Earth Observatory |
| `public/earth/clouds.webp` | [8K Earth clouds](https://www.solarsystemscope.com/textures/), Solar System Scope. Converted to grayscale WebP | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `public/earth/height.png` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), zoom 4, turned into a relief map by `tools/earth_height.py` | Open data. Sources there include SRTM, GMTED2010 and ETOPO1; [credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| `src/data/airports.json` | [OurAirports](https://ourairports.com/data/), 23 December 2026. Only airports with scheduled flights and an IATA code | Public domain |
| `src/data/airlines.ts`, `aircraft.ts` | Facts from the Wikipedia pages that each entry names, read on 23 December 2026 | Facts only; no text was copied |
| `public/aircraft/*.glb`, `*.png`, `public/aircraft/paint/*.webp` | Open models of the FlightGear community, corrected by the makers' published drawings, and painted by AeroFlow. Openings that the open models have are closed by `tools/aircraft/close.py`, which also makes the A220's belly fairing: **approximate** there. **Accurate in shape**: half of the outline lies within about 10 cm of Boeing's and Airbus' drawings; `tools/aircraft/compare.py` measures it. No drawing was found for the ATR 72 | **GPL-2.0** (767: GPL-3.0), not MIT. Authors, sources and changes: [AIRCRAFT.md](public/licenses/AIRCRAFT.md) |
| `public/cabin/deck-*.glb`, `deck-*.webp` | Flight decks of the same projects, one per family, with light worked out in Blender and AeroFlow's own displays. The ATR's is that of an ATR 72-500, and the 767 shows the 757's | **GPL-2.0**, not MIT. See the same file |
| `public/licenses/GPL-*.txt` | The licenses of the two rows above | Free to copy unchanged |
| Colors of the airlines (`tools/aircraft/paint.py`) | Drawn by AeroFlow after photographs on Wikimedia Commons of aircraft of all 13 airlines. Names and emblems stand where the airlines have them, see the next line. Registrations are of aircraft that the airline flies or flew; where none was known for sure there is none | GPL-2.0 as part of the pictures |
| Names and emblems of the airlines (`tools/aircraft/logos/*.svg`) | Wikimedia Commons, files of the same names: KLM logo, Air France Logo, Delta logo, Air India 2023, Singapore Airlines Logo, Emirates Logo, American Airlines wordmark (2013), Lufthansa Logo 2018, Lufthansa Logo 2018 crane, Corendon Airlines Logo 2017, TUI Logo 2016, IndiGo Airlines logo. `drawn-*.svg` (the bird of Singapore Airlines, the symbol of American) and the Arabic name of Emirates are drawn by AeroFlow after photographs. **Trademarks of the airlines**, used only to show whose aircraft it is. AeroFlow has no connection to any of them | Public domain by copyright, as marked on Commons (too simple to be protected); trademark rights remain |
| `src/aircraft/gear.json`, landing gear and small parts | Places of the wheels measured in the makers' drawings by `tools/aircraft/gear.py`; those of the A220 and ATR in the open models. The parts themselves are built by code and simplified | Facts only; MIT |
| The other `public/cabin/*.glb`, `public/cabin/*-light.webp` | Made for AeroFlow by `tools/blender/cabin.py`. Cabin widths are published figures. The shapes of seats, walls and lockers are of no certain product: **approximate**. Light is path traced and baked | MIT |
| `src/cabin/plans.ts` | Seats, rows side by side and distances between rows as the airlines publish them; see below. Row numbers and galleys are AeroFlow's arrangement: **approximate** | Facts only |
| `src/cabin/hulls.ts` | Places of the doors, measured on the models above | Facts only |
| `src/cabin/look.ts` | Cabin colors that resemble the airlines'. No logos or patterns | MIT |
| All sounds | Calculated while the app runs, by `src/sound/synth.ts`. Nothing is recorded, so no aircraft sound is authentic | MIT |
| B612 Mono (from `@fontsource/b612-mono`) | [B612](https://github.com/polarsys/b612) | SIL Open Font License 1.1 |
| `src-tauri/icons` | Drawn for AeroFlow | MIT |

The app shows these credits in Settings.

### Where the cabins come from

Read on 24 December 2026. Where an airline is not named, or a class is missing, the number of seats is that of its
Wikipedia fleet table, and the distance between rows is a usual one.

| Airline | Published by |
|---|---|
| Delta | Its page of each type, such as [A350](https://www.delta.com/us/en/aircraft/airbus/a350) and [717](https://www.delta.com/us/en/aircraft/boeing/717): all seats, and the distances of all 17 types |
| KLM | [777-300ER](https://www.klm.nl/en/information/travel-class-extra-options/aircraft-types/boeing-777-300er), [787-9](https://www.klm.com/information/travel-class-extra-options/aircraft-types/boeing-787-9), [A330-200](https://www.klm.com/information/travel-class-extra-options/aircraft-types/airbus-a330-200), [737-800](https://www.klm.com/information/travel-class-extra-options/aircraft-types/boeing-737-800), [A321neo](https://www.klm.com/information/travel-class-extra-options/aircraft-types/airbus-a321neo) |
| Air France | [A350](https://corporate.airfrance.com/en/news/air-frances-new-standard-travel-coming-soon-airbus-a350), [A330](https://corporate.airfrance.com/en/press-releases/air-france-unveils-its-new-long-haul-travel-cabins-available-board-airbus-a330), [777-300ER](https://corporate.airfrance.com/en/news/air-frances-new-long-haul-cabins-take-skies-first-time) |
| Emirates | [A350 fact sheet](https://www.emirates.com/media-centre/download/1feb52f9-526e-4639-893b-a6ef7d4def48/emiratesa350factsheet_finaljan2026.pdf), [A380 and 777](https://www.emirates.com/media-centre/emirates-launches-full-premium-economy-experience/) |
| Air India | [A350-900](https://www.airindia.com/in/en/experience/airindia-fleet/airbus-a350-900.html), [A350-1000](https://www.airindia.com/in/en/newsroom/press-release/air-india-first-a350-1000-cabin-interiors.html), [787-9](https://www.airindia.com/in/en/experience/airindia-fleet/boeing-787-9.html), [777-300ER](https://www.airindia.com/in/en/experience/airindia-fleet/boeing-777-300er.html), [A320neo](https://www.airindia.com/in/en/newsroom/press-release/all-new-business-premium-economy-cabins.html) |
| Lufthansa | [Allegris fact sheet](https://www.lufthansagroup.com/media/themen/lufthansa-allegris/LHG_Allegris_Factsheet_220426_EN.pdf), [A380](https://www.lufthansa.com/us/en/388), [747-8](https://www.lufthansa.com/us/en/74h), [747-400](https://www.lufthansa.com/us/en/74e), [A340-300](https://www.lufthansa.com/us/en/343) |
| Singapore Airlines | [A380](https://www.singaporeair.com/en_UK/id/corporate/newsroom/press-release/2017/October-December/ne2117-171102/), [787-10](https://www.singaporeair.com/en_UK/gb/corporate/newsroom/press-release/2018/January-March/ne1218-180328/) |
| IndiGo | [Stretch on the A321neo](https://www.goindigo.in/press-releases/indigo-selects-recaro-r5-seats-for-a321neo-business-class-cabin.html) |
| TUI | [Premium on the 787](https://www.tui.co.uk/destinations/info/premium-seating) |

Delta's pages were read directly. The others turn programs away, so their figures were read as search results quote them.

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

Being on the internet is not a license, and neither is AeroFlow being open source. Airline names, emblems and
liveries are trademarks. They stand here only on the airlines' own aircraft, to show which airline is meant, never as a
sign of AeroFlow itself. Only add logos that are free of copyright or freely licensed, and name the source above. An
airline that objects can have its name and emblem taken out: `python tools/aircraft/paint.py` without its entries in
`NAMES`, `FINS` and `ENGINES`.
