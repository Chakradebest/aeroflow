# Progress

Updated 24 December 2026.

## Milestone 1: foundation

Checked automatically, in the real app:

- [x] Take off, pause, resume, restart, end early
- [x] Lands on time while minimized, while the interface is frozen, and while closed to the tray
- [x] Goes on after a crash, and asks after a long absence
- [x] Settings apply at once and survive a restart, even when closed right after a change
- [x] All 12 screens open by mouse, and fit from 760 × 560 to 2560 × 1400
- [x] Fullscreen and keyboard shortcuts
- [x] Day and night on the Earth follow the clock while the app stays open
- [x] A damaged data file is reported and left alone

Checked by unit tests: time arithmetic, clock changes, Pomodoro blocks, streaks, weeks, storage,
settings import, contrast in every theme, the lens, and the sun against almanac sunrise and
sunset times in four cities.

Built, but only to be checked by hand:

- [ ] What notifications look like in the installed app
- [ ] Export and import through the file dialogs
- [ ] The tray menu
- [ ] The window's position after a restart, and several monitors
- [ ] Screen readers and Windows contrast themes
- [ ] Performance on an RTX 3050 or 4050. Measured so far: integrated Intel graphics in an RTX 5080
      laptop, 1707 × 1019 at 150%, where every setting stayed above 200 frames per second

## Milestone 2: flight creation

Checked automatically, in the real app:

- [x] Plan a route by keyboard, get the boarding pass, board, fly and land
- [x] The route, airline and distance arrive in the FlightLog
- [x] The boarding pass fits in the smallest window

Checked by unit tests: airport search with accents and codes, great-circle distances and the date line,
flight stages, fleets that only name known aircraft and airports, swapping an aircraft that can't get
there, the barcode, and data from the first version.


## Milestone 3: the Earth up close

Checked automatically, in the real app:

- [x] No request leaves the computer before Online maps is turned on
- [x] Buildings and credits arrive, names can be hidden, full screen shows only the picture
- [x] A key reaches the service, but never the interface or the settings file

Measured over Manhattan on an RTX 5080 laptop at 1707 × 1019 and 150%: 71 to 98 frames per second
standing still, 65 while turning.

- [ ] Photo cities with a real Google or Cesium key. Tested against a stand-in only
- [ ] Speed on an RTX 3050 or 4050

## Milestones 4 and 5: live radar, aircraft and cameras

Checked automatically, in the real app:

- [x] The radar asks nothing before Online maps is on, labels the demonstration, shows missing facts as
      "Not reported", and keeps old positions when the service fails
- [x] The library shows every model, and the cameras in flight switch without errors
- [x] Real traffic over Europe was seen on 24 December 2026
- [x] The outlines of 31 types were laid over Boeing's and Airbus' own drawings with `tools/aircraft/compare.py`.
      Seen from above and from the side, half of each outline lies within 0 to 13 cm of the drawing, and nine
      tenths within half a meter for nearly all. The rest is mostly wing against flap and what a drawing leaves out
- [x] Noses, tails and colors of every type were looked at beside photographs of the real aircraft

- [ ] The ATR 72-600: no drawing of the maker was found. Its length and span agree with the published ones
- [ ] Differences between single aircraft of one airline, such as older liveries or other engines

- [ ] What happens at the daily limit of adsb.lol, with the real service. Tested against a stand-in only

## Milestones 6 and 7: cabins and sound

Checked automatically:

- [x] All 97 cabins have exactly the seats per class that the source gives, no two in the same place, and a way
      to walk from the first door to the last
- [x] In the real app: seats have their own view, the map works by keyboard, walking stops at seats and walls,
      the chosen seat is on the ticket
- [x] All 22 sounds are loud enough, never clip and close their loop; white, pink and brown noise have their
      proper slope
- [x] In the real app: sounds play, crossfade, fall silent on pause, and own mixes survive a restart

Measured on an RTX 5080 laptop: 120 frames per second in a window seat, in the cockpit and outside, over the Alps.

- [ ] Whether the sounds are pleasant for hours is for ears to judge. They were measured, not listened to
- [x] Seats per class agree with the airlines' own pages where those could be read. Rows are as far apart as the
      airline says for 58 of the 97 cabins, and a usual distance is taken for the rest, and fit between the real doors nearly everywhere without squeezing
- [x] 14 flight decks, one per family, were looked at from the captain's seat

- [ ] Row numbers, galleys, and the shapes of seats. The airlines' seat maps are pictures under copyright
- [ ] The flight deck of the ATR 72-600. The one shown is that of the 72-500, and the app says so

## Milestone 8: productivity

Checked automatically, in the real app:

- [x] A planned departure leaves by itself at its time; one that nobody was there for counts as missed and
      logs nothing
- [x] Search, calendar, statistics and achievements agree with the data file
- [x] The small window that stays on top shows the same flight, and can hold it
- [x] Every screen fits from 760 × 560 to 2560 × 1400

- [ ] The save dialogs of the FlightLog export. The table itself is tested

AeroFlow doesn't block other apps or websites, and doesn't claim to.

## Milestone 9: release

Done by GitHub on machines of its own, for every release:

- [x] Windows: the installer runs, and the installed app starts
- [x] macOS: the disk image opens, the app's ad hoc signature is valid, it holds both Apple silicon and Intel
      code, and it starts
- [x] Linux: the .deb installs, the app starts, six screens were looked at; the AppImage starts too

- [x] macOS draws the map, a cabin and an aircraft correctly. GitHub's Macs are virtual and show no 3D at all, not
      even in Safari, so copies of the drawn pictures were looked at instead

- [ ] macOS and Linux on real computers with real graphics cards, and everything beyond starting there:
      sound, keys, tray, notifications, the small window
- [ ] The .rpm. It is built, but not installed anywhere
- [ ] Several monitors, and screen readers

## Version 1.1.0

Checked automatically, in the real app:

- [x] The drop follows clicks and slides, and every theme can be read over black and white, light and dark
- [x] Half a pull tears half of the stub, a whole one boards; a surprise destination is shown nowhere
- [x] 13 touch and flight sounds: never loud, never starting sharply
- [x] Icon and theme outlive a restart
- [x] 119 frames per second in flight, 222 while turning over a city, 240 on Home, on an RTX 5080 laptop

- [ ] Whether the new sounds are pleasant
- [ ] Version 1.1.0 on macOS and Linux

## Known limits

- Sharp photos cover the Netherlands, United States, Switzerland, Austria, Spain, France, the Czech
  Republic and Japan. Elsewhere the ground comes from space, at 10 meters per pixel.
- In a short session the aircraft covers its route far faster than a real one, so the ground below can
  stay coarse. "Fly in real time" looks best.

- The fleets of Corendon and TUI are from August 2025, the newest that the source has.
- No range was found for the A321-100 and 737-900.
- Times on the boarding pass are in your own time zone.

- Clouds are one typical day, not today's weather.
- The 8K pictures take about 300 MB of graphics memory, by calculation. Low quality takes far less.
- In windows narrower than 992 px, or lower than 640 px, Home leaves out the day's figures.
- The installers aren't signed with a paid certificate, so Windows and macOS warn at the first start.
- On macOS and Linux, liquid glass looks frosted.

## Version 1.1.0

Checked automatically: 152 tests of the interface, 36 of the core, and 21 scenarios in the real app on Windows. The
installers of all three systems were built, installed and started by GitHub.

Checked in pictures: all 34 aircraft in flight from the front, the rear and below, and all 13 airlines beside photographs.

Not checked:

- [ ] The Earth and the views in flight on a Mac: GitHub's have no graphics card. On Linux only the globe, the library
      and the menus were seen, drawn without a graphics card
- [ ] The .rpm on Fedora or openSUSE
- [ ] How the sounds sound
