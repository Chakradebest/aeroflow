# Architecture

```
crates/aeroflow-core   Timer, statistics, settings, storage. No window, no Tauri.
src-tauri              The desktop app: window, tray, notifications, commands.
src                    The interface: React and TypeScript.
  ipc.ts               The only place that talks to Rust.
  lib/                 Shared state and time arithmetic.
  theme/               Themes and the contrast rules.
  data/                Airports, airlines and aircraft, with their sources.
  flight/              Routes, stages and the flight being planned. No React.
  glass/               The lens, springs, the flowing drop (flow.tsx), bars (toolbar.tsx) and touch.
  earth/               The 3D Earth. Knows nothing about sessions or React.
  world/               The Earth up close, the aircraft in it, and the cameras.
  aircraft/            Models, airline colors, and the hangar of the library.
                       Made by tools/aircraft from open models: see its scripts, in this order: fetch, fit,
                       build, paint, icons; and fetch_cockpits, cockpit, deck_pictures.
  cabin/               Seat plans, layouts, and the view from inside.
  radar/               Live flights: one file per source, and what is done with them.
  sound/               The synthesizer and the mixer.
  screens/, shell/     What the user sees.
tools                  Real-app tests, performance, asset checks, and the generators in tools/blender.
```

## The timer

A session is a start time, a pause time and the total of earlier pauses. Elapsed time is a subtraction,
so it can't drift. Rust owns the session; the interface gets copies and does the same subtraction to
show it.

- `Desk::tick` runs twice a second on its own thread. It notices landings and breaks, whether or not
  the window is visible or responding.
- Every change is written to SQLite before it is confirmed. A running session also notes every 10
  seconds that the app is alive.
- After a restart, a session last seen less than 45 seconds ago goes on. An older one waits at the
  moment it was last seen, and the user decides whether the time away counts.
- If someone changes the computer's clock, the session moves along. The change is noticed by comparing
  the clock with one that can't be set.
- While the computer sleeps, time passes. A flight can land during sleep, and is logged with its real
  landing time.
- A session that runs past midnight belongs to the day on which it started.

## Flights

A flight is a story around the timer. The timer never depends on it.

- `Flight` in Rust is checked and stored with the session. It keeps the places' coordinates, so newer
  airport data can't change where an old flight went.
- `statusAt` in `flight/route.ts` turns "how far along" into a position, heading, altitude and stage.
  Altitude is simulated: about 200 km to climb and to descend.
- The time a flight takes in the app is the session's length. "Fly in real time" uses distance and
  cruise speed plus half an hour, rounded to five minutes.
- Flight numbers are made from the route, from 9000 up. They aren't real flight numbers.

### Airline data

Every fleet names its source and date. Aircraft on order and freighters are left out. Seats per class come from the
same tables, see `cabin/plans.ts`. Any airline may fly any route: AeroFlow doesn't know real route networks.

## Storage

One file, `aeroflow.db`, in the app's data folder. Schema changes are appended to `MIGRATIONS` in
`store.rs`. A file from a newer version, or a damaged one, is reported and never overwritten.

## The Earth

`earth.ts` draws with three.js. The shader works out how sunlight scatters along each line of sight,
with 12 samples; the air is drawn three times as deep as it really is. The sun's position comes from
the time (`sun.ts`). Drawing stops while the window is hidden, and when nothing moves.

The Earth starts above the user's time zone. AeroFlow never asks for a location.

## The Earth up close

`src/world` draws with CesiumJS, which is loaded only when it is needed. `earth.ts` rests meanwhile.

- **Background threads** (`worker.ts`, `jobs.ts`, `pool.ts`) fetch, decode and draw everything that lies on
  the globe. The thread that draws never waits for them. Without this, turning ran at 22 instead of 65
  frames per second.
- **One photo layer** picks the best source for each tile, because the globe pays for every layer.
- **Buildings** are extruded outlines from OpenStreetMap. Outlines, heights and roof photos are real.
  Windows, wall colors and pitched roofs on small houses are made up.
- **Air** (`air.ts`) is laid over the finished picture, so everything fades into the distance alike.
- **Cesium's debug checks** are stripped from the finished app, as in Cesium's own releases.
- A view that doesn't move isn't drawn again.
- **Keys** stay in Rust: the interface asks `http://google.localhost`, and `keys.rs` adds the key.

## Aircraft and cabins

Aircraft come from open models by the scripts in `tools/aircraft`, and cabins from `tools/blender`. Both can be
made again. Blender path traces the light of cabins and keeps it in pictures, `public/cabin/*-light.webp`.

- **Surfaces of aircraft** are worked out per pixel in `aircraft/skin.ts`, one shader for three.js and CesiumJS:
  metal, joints, waves in the sheets, fans, windows and grime. `tools/aircraft/spots.py` measured where engines,
  wing tips and lamps are. No pictures are needed for it, so it adds nothing to the size of the app.

- **Three layers of light.** Each point of a cabin stores how much light it gets from the lamps, from the
  windows and from the mood lighting, with all reflections. `cabin/materials.ts` mixes them, so the light can
  change at once. Direct sunlight is live, with shadows through the real window openings.
- **Layouts are calculated.** `cabin/layout.ts` fits the seats of a plan into the fuselage: rows, aisles,
  doors, galleys, and where one can walk. The tests check all 97 of them.
- **Two pictures, one eye.** three.js draws the cabin with see-through windows. The landscape behind it is
  drawn by CesiumJS in the same frame, from the same eye: `CabinView.lead` tells `World` where to look from.
  The aircraft outside leaves out its hull then, but keeps its wings.
- **Paint.** Liveries only change colors in the description of a model. Shapes and files are shared.

## Glass

The lens and most of its behavior come from Sorty (MIT, same author). `Glass` is a pane, and `Drop` something that
moves over labels. `Flow` marks one of several, `Toolbar` follows the pointer. How clear a pane is depends on what is
written on it (`holds`), and theme tests check every combination over black and white.

## Radar

A source implements `RadarSource`. Requests go through Rust, because adsb.lol doesn't let web pages ask.
What wasn't reported stays `undefined` up to the screen, which says so. `src-tauri/src/radar.rs` checks what
is sent, and nothing about the user is.

## Sound

`sound/synth.ts` calculates every loop in a background thread, always the same way, so tests can measure it.
`sound/mixer.ts` fades every change. The sound of a flight follows its climb and descent.

## Planned departures

They live in the data file, and the timer's thread in Rust starts them: a frozen or hidden window can't make
one late. After ten minutes without anyone to start it, a departure counts as missed.

## Three systems

Windows shows the interface with Chromium, macOS and Linux with WebKit. `lib/platform.ts` knows which.
WebKit can't bend what is behind an element, so liquid glass is frosted there, with the same contrast.
Keys are kept by Windows Credential Manager, the macOS keychain or the Secret Service.

## Decisions

| Decision | Why |
|---|---|
| Tauri 2, not 3 | Version 3 is still an alpha |
| three.js for the backdrop, CesiumJS later | The backdrop is one globe, always visible, and has to be light. CesiumJS streams terrain and cities, which Milestone 3 needs |
| Plain CSS with tokens | The glass needs hand-written CSS anyway, and there are few components |
| Dedicated graphics card on Windows | WebView2 would choose the integrated one, which draws a city at 15 frames per second instead of 60 to 100 |
| Large panes bend light once, small ones three times | Splitting colors on large panes cost most of the frame rate: 31 instead of 173 frames per second at the 60 fps setting |
