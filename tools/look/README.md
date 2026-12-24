# Looking at AeroFlow

Scripts that open the debug build, go somewhere in it, and save pictures to `.smoke/`. Build first with
`npm run app:debug`. They are working tools without polish; the real checks are `npm test` and `npm run smoke`.

| Script | What it shows |
|---|---|
| `node tools/look/film.mjs AF "Airbus A350-900" name 6000 3000 front,wide,seat` | One flight from any cameras. 6000 seconds long, 3000 left |
| `node tools/look/all.mjs` | All 34 aircraft in flight; `LIVERY=liv` for one of each airline. `all.py` and `liv.py` lay them side by side |
| `bash tools/look/holes.sh` | Every model with the inside of its surfaces in red, by Blender. `h3.sh` for a few types |
| `node tools/look/load.mjs` | How fast the ground arrives |
| `node tools/look/fps.mjs` | Frames per second in flight |
| `node tools/look/plan.mjs` | Planning a flight, step by step |
| `node tools/look/shade.mjs KL "Boeing 787-9"`, `flat.mjs`, `filmload.mjs` | Window shades, the flat map in its styles, and how long each cut of the film waits for land |
| `node tools/look/liveries.mjs tag "KL\|Boeing 787-9" side`, `cabins.mjs tag "KL\|Boeing 787-9\|business\|window\|seat"` | Liveries from outside, and cabins from a seat |
