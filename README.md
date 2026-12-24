# AeroFlow

Focus sessions that feel like a flight around the world. Name a task, choose a destination and a seat, take
off, and work while the real Earth passes your window.

**[Download for Windows, macOS and Linux](https://github.com/Chakradebest/aeroflow/releases/latest)**

![The view over the wing from seat 27A, above the Alps](docs/images/seat.webp)

| | |
|---|---|
| ![Home, with the Earth as it is lit right now](docs/images/home.webp) | ![The flat map, straight above the aircraft](docs/images/flat.webp) |
| ![An Airbus A350-1000 on its way into Nice](docs/images/outside.webp) | ![The captain's seat of an Airbus A380](docs/images/cockpit.webp) |
| ![First Class suites on the upper deck of an A380](docs/images/first-class.webp) | ![Real aircraft over Europe on the live radar](docs/images/radar.webp) |

## What it does

**Focus.** Countdown, open-ended, Pomodoro or your own blocks, now or at a planned time. The timer stays exact
while the window is minimized, frozen or closed to the tray, and recovers after a crash.

**Flights.** 4,009 real airports, 13 airlines with the aircraft they really fly, a boarding pass, and a choice
between your own session length and the time the real flight takes.

**The outside.** Real terrain, 3D buildings and aerial photos below you, seen by a dozen cameras, or a flat map from
straight above. In five colors, from vivid to mono.

**The aircraft.** 34 types in the colors of 13 airlines, checked against the makers' own drawings. They take off and
land on real runways, with their gear down and their nose where it belongs, between clouds that cast shadows.

**The inside.** 97 cabins with seat maps. Every seat has its own view, with the wing where it belongs. Walk
through the cabin, or take the captain's seat in one of 14 real flight decks.

**Liquid glass.** 31 themes, 24 app icons, and controls that flow, stretch and sound like water.

**Sound.** 12 aircraft cabins and 10 kinds of weather and noise, with a mixer and your own mixes.

**Live radar.** Real aircraft in the air right now, from [adsb.lol](https://www.adsb.lol).

**Your FlightLog.** Search, calendar, statistics, export, and optional achievements.

The aircraft and flight decks are made from open models of the [FlightGear](https://www.flightgear.org) community,
whose [authors and license](public/licenses/AIRCRAFT.md) come with them. Seats and walls of the cabins are
approximate, and every sound is generated: there are no airline logos and no recordings that claim to be a certain
aircraft. [ASSETS.md](ASSETS.md) says what is exact and what isn't.

## Privacy

Your data stays on your computer. There is no account and no analytics. AeroFlow only goes online when you
turn on **Online maps**; [docs/PROVIDERS.md](docs/PROVIDERS.md) says who is asked for what.

## The first start

AeroFlow isn't signed with a paid certificate, so your system asks once.

- **Windows:** choose *More info*, then *Run anyway*
- **macOS:** open it once, then choose *Open Anyway* in System Settings, Privacy & Security
- **AppImage:** make the file executable

A dedicated graphics card is recommended for the views in flight. On slower computers, choose *Low* under
Settings, Earth. The timer never depends on graphics.

## Build it yourself

You need [Node 24](https://nodejs.org), [Rust](https://rustup.rs) and the
[system libraries that Tauri asks for](https://tauri.app/start/prerequisites/).

```
npm install
npm run app
```

`npm run app:build` makes the installers for your system in `target/release/bundle`.

| Command | Checks |
|---|---|
| `cargo test` | Timer, planned departures, settings and storage |
| `npm test` | Routes, cabins, radar, sounds, statistics, contrast |
| `npm run assets` | Models, and whether every file has an origin and a license |
| `npm run app:debug`, then `npm run smoke` | The real app, on Windows: 21 scenarios, including crashes |

GitHub builds the installers for all three systems, installs each one and starts it before a release.

## Shortcuts

`Space` pauses or resumes a flight. `Ctrl+1` to `Ctrl+9` open screens, `Ctrl+,` opens Settings, `Ctrl+B` shows
names in the sidebar, `F11` is full screen. In the cabin: arrow keys or `W A S D` to walk, drag to look around.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and
[docs/DEVELOPING.md](docs/DEVELOPING.md), which also says how to work without filling your disk. What was checked,
and what wasn't, is in [docs/PROGRESS.md](docs/PROGRESS.md).

## License

The code is [MIT](LICENSE): short, well known, and compatible with everything AeroFlow builds on. Assets and
map services keep their own licenses. The aircraft and flight decks are under the
[GNU General Public License](public/licenses/AIRCRAFT.md). One of them, the satellite imagery by EOX, does **not** allow commercial
use. AeroFlow is not affiliated with any airline or aircraft manufacturer, its flights are not real bookings,
and its radar is not for navigation or safety.
