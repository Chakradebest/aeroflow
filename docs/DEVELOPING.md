# Developing without filling your disk

Nothing has to stay on your computer between two pieces of work. GitHub keeps the code, builds the installers for
all three systems, and stores the data that the aircraft are made from. The app itself takes about 125 MB.

## Working on it

1. `git clone --depth 1 https://github.com/Chakradebest/aeroflow` (about 110 MB)
2. `npm ci`, then `npm run app` for a running app. The first build fills `target/` with several GB
3. `npm test`, `cargo test --workspace` and `npm run smoke` before anything is pushed
4. Push. GitHub checks every push
5. Delete the folder. Everything in it can be made again

## Letting GitHub build

- **A trial:** Actions, Build, Run workflow. It builds, installs and starts the app on Windows, macOS and Linux, and
  keeps the installers and pictures of each for a while
- **A release:** raise the version in `package.json`, `src-tauri/tauri.conf.json` and `Cargo.toml`, describe it in
  `CHANGELOG.md`, and push a tag such as `v1.2.0`. The release appears by itself, with checksums

## Changing the aircraft

The finished models and paint are in `public/aircraft`. To make them anew you need what they are made from:

- `python tools/aircraft/fetch.py` downloads the open FlightGear models at pinned versions, about 1.2 GB
- The release [build-data-1](https://github.com/Chakradebest/aeroflow/releases/tag/build-data-1) holds what the tools
  worked out from them. Unpack it in this folder. With it, `close.py`, `gear.py` and `paint.py` run at once, without
  `build.py`. It also has the originals of the Earth pictures and the airport tables
- Blender 5.0, and Python with NumPy, SciPy and Pillow

Before painting, run `python tools/aircraft/decals.py` once. It makes the names and emblems from `tools/aircraft/logos`
with Microsoft Edge, and takes a minute.

Two things are deliberately not on GitHub, because they aren't ours to share: the drawings of
[Boeing](https://www.boeing.com/commercial/airports/3_view) and
[Airbus](https://aircraft.airbus.com/en/customer-care/fleet-wide-care/airport-operations-and-aircraft-characteristics/autocad-3-view-aircraft-drawings),
which the makers offer for download, and the photographs that the liveries were compared with, which
`tools/aircraft/notes/photos.py` finds again on Wikimedia Commons. The measurements taken from the drawings are in
`fits.json`, `dimensions.json` and `gear.py`.
