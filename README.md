# AeroFlow

Focus sessions that feel like a flight around the world. A Windows desktop app: you name a task,
take off, and work while the real Earth turns behind the glass, lit as it is at this moment.

**Status:** early. Milestones 1 and 2 of 9 are done: the app, its design system, a reliable focus timer,
a FlightLog, and flights with an airline, a route and a boarding pass. Aircraft models, cabins, live
radar and sound are not built yet, and their screens say so. See [docs/PROGRESS.md](docs/PROGRESS.md).

## What works

- Countdown, custom, open-ended and Pomodoro sessions, with pause, resume, restart and early landing
- Flights between 4,009 real airports, with 13 airlines and the aircraft they really fly, drawn on the
  Earth as you work
- Explore Earth: real terrain, 3D buildings, sharp aerial photos of nine countries, and maps
- The view from the aircraft during your flight, and full screen
- A boarding pass, and a choice between your own session length and the time the real flight takes
- A timer that stays exact while the window is minimized, frozen or closed to the tray, and that
  recovers after a crash
- A 3D Earth with 8K land, sea, clouds and city lights, and day and night in the right place
- Daily and weekly goals, streaks and a FlightLog, all stored on your computer
- Seven themes, including your own colors, that keep text readable at any transparency

Your data stays on your computer. There is no account and no analytics. AeroFlow only goes online when
you turn on **Online maps**; [docs/PROVIDERS.md](docs/PROVIDERS.md) says who is asked for what.

## Run it

You need Windows 11, [Node 24](https://nodejs.org), [Rust](https://rustup.rs) and the Visual Studio
C++ build tools.

```powershell
npm install
npm run app
```

`npm run app:build` makes an installer in `target/release/bundle/nsis`.

## Test it

| Command | Checks |
|---|---|
| `cargo test` | Timer, statistics, settings and storage |
| `npm test` | Theme contrast, time display, glass and sun position |
| `npm run app:debug`, then `npm run smoke` | The real app: windows, timers, crashes, settings |
| `node tools/performance.mjs` | Frame rates on your computer |

## Shortcuts

`Space` pauses or resumes on Active flight. `Ctrl+1` to `Ctrl+9` open screens, `Ctrl+,` opens
Settings, `Ctrl+B` shows names in the sidebar and `F11` is fullscreen.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Pictures,
models and sounds have rules of their own: [ASSETS.md](ASSETS.md).

## License

The code is [MIT](LICENSE): short, well known, and compatible with everything AeroFlow builds on.
Assets keep their own licenses, listed in [ASSETS.md](ASSETS.md). AeroFlow is not affiliated with any
airline or aircraft manufacturer, and its flights are not real bookings.
