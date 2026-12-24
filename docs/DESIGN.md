# Design

AeroFlow belongs with Sorty and Jack: Segoe UI Variable, ink-colored main buttons, an accent kept for
progress and focus, sentence case, and glass that is a lens rather than a blurred panel. The lens is
adapted from Sorty.

**Its own idea: you are looking out.** The Earth is always there and never resets between screens.
Everything else floats in front of it.

- **The cabin window** is the shape of the app icon and of the timer. Progress runs along its frame.
- **B612 Mono**, drawn for Airbus cockpit displays, is used for clocks and nothing else.
- **UTC** is shown beside local time, as pilots read it.

## Rules

- Glass means "floating above the Earth". Dialogs are solid.
- Text on glass reaches 4.5 to 1 over any backdrop. The lens evens out what is behind it
  (`TONE` in `themes.ts`), and `leastTint` finds the clearest tint that still works. The transparency
  setting can't go past that.
- One main button per screen.
- Motion shows where something went. Reduced motion removes it.
- An unfinished feature is named, not imitated.
- Lists and settings share one sheet. No grids of cards.
