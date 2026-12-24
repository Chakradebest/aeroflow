"""Downloads the flight decks that belong to the open aircraft models: python tools/aircraft/fetch_cockpits.py [project ...]"""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor

wanted = sys.argv[1:]
from fetch import SOURCES, load, tree  # noqa: E402

DECK = re.compile(r"(?i)(cockpit|flight.?deck|instruments|/common/|effects.*knob).*\.(xml|ac|png|jpg|rgb)$|(^|/)[^/]*-set\.xml$|^[^/]*Models/[^/]*\.xml$|^777-VMD/[^/]*\.xml$")
SKIP = re.compile(r"(?i)/old|backup|_old|\(copy\)|liveries|/CockpitX/|terrain-map")

for project, entry in SOURCES["projects"].items():
    if wanted and project not in wanted:
        continue
    files = [p for p in tree(entry["repo"], entry["commit"]) if DECK.search(p) and not SKIP.search(p)]

    def get(path, entry=entry):
        for attempt in range(3):
            try:
                return load(entry["repo"], entry["commit"], path).stat().st_size
            except Exception as error:
                last = error
        print("  missing", path, last)
        return 0

    with ThreadPoolExecutor(8) as pool:
        total = sum(pool.map(get, files))
    print(project, len(files), "files", round(total / 1e6, 1), "MB", flush=True)
