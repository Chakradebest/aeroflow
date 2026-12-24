"""Makes src/data/airports.json from OurAirports (public domain, see ASSETS.md).

Put airports.csv and countries.csv in .airport-source, then: python tools/airports.py
"""

import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / ".airport-source"


def rows(name: str) -> list[dict[str, str]]:
    with open(SOURCE / name, encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


countries = {row["code"]: row["name"] for row in rows("countries.csv")}
airports = {}
for row in rows("airports.csv"):
    code = row["iata_code"].strip()
    size = {"large_airport": 2, "medium_airport": 1, "small_airport": 0}.get(row["type"])
    if row["scheduled_service"] != "yes" or size is None or not re.fullmatch("[A-Z]{3}", code):
        continue
    icao = row.get("icao_code") or (row["ident"] if re.fullmatch("[A-Z]{4}", row["ident"]) else "")
    entry = [
        code,
        icao,
        row["name"].strip(),
        row["municipality"].strip() or row["name"].strip(),
        row["iso_country"],
        round(float(row["latitude_deg"]), 4),
        round(float(row["longitude_deg"]), 4),
        size,
    ]
    # The source has a few codes twice. The larger airport is the one in use.
    if code not in airports or airports[code][7] < size:
        airports[code] = entry

listed = sorted(airports.values())
used = {entry[4] for entry in listed}
data = {
    "countries": {code: name for code, name in sorted(countries.items()) if code in used},
    "airports": listed,
}
text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("],[", "],\n[")
(ROOT / "src" / "data" / "airports.json").write_text(text + "\n", encoding="utf-8", newline="\n")
print(len(listed), "airports in", len(used), "countries")
