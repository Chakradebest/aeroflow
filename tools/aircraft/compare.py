"""Lays our models over the makers' own three-view drawings, and measures how far they are off.

    python tools/aircraft/compare.py [type ...]

Needs the drawings of Boeing and Airbus as lines (.aircraft-source/drawings/flat) and outline.py. The place of
each view in a drawing is found by matching. Writes pictures to .aircraft-source/look/compare.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, distance_transform_edt, label
from scipy.optimize import minimize

SOURCE = Path(__file__).resolve().parents[2] / ".aircraft-source"
OUT = SOURCE / "look" / "compare"
INCH, MM = 0.0254, 0.001
DRAWINGS = {
    "A318-100": ("Airbus_A318_WTF-May-2012", MM), "A319-100": ("A319_sharklet-001-Jul-2014", MM),
    "A320-200": ("A320_sharklet-001-Jul-20142028129", MM), "A321-200": ("A321_sharklet-001-Jul-2014", MM),
    "A220-100": ("A220_100_AutoCAD20Drawing", None), "A220-300": ("A220_300_AutoCAD20Drawing", None),
    "A330-200": ("Airbus_A330_200_VTP88-May-2012", MM), "A330-300": ("Airbus_A330_300-May-2012", MM),
    "A330-900": ("Airbus_A330-900-Aug-2016", MM), "A340-300": ("Airbus_A340-300-May-2012", MM),
    "A350-900": ("Airbus_A350-900-May-2012", MM), "A350-1000": ("Airbus-A350-1000-Apr-2016", MM),
    "A380-800": ("Airbus_A380-800-May-2012", MM), "717-200": ("717", INCH),
    "737-700": ("7377w", INCH), "737-800": ("7378w", INCH), "737-900": ("7379w", INCH),
    "737 MAX 8": ("737_max8", INCH), "737 MAX 9": ("737_max9", INCH), "747-400": ("7474", INCH), "747-8I": ("7478p", None),
    "757-200": ("7572w", INCH), "757-300": ("7573", INCH), "767-300ER": ("7673w", None), "767-400ER": ("7674", INCH),
    "777-200ER": ("7772", INCH), "777-200LR": ("7772lr", INCH), "777-300ER": ("7773er", None),
    "787-8": ("7878", INCH), "787-9": ("7879", INCH), "787-10": ("78710", INCH),
}


def draw(lines, low, size, px, width=1):
    image = Image.new("L", size)
    pen = ImageDraw.Draw(image)
    for a, b, c, d in (lines - np.tile(low, 2)) * px:
        pen.line((a, size[1] - b, c, size[1] - d), fill=255, width=width)
    return np.asarray(image) > 0


def silhouette(faces, axes, px):
    flat = faces[:, :, axes]
    low = flat.reshape(-1, 2).min(0) - 1
    size = tuple(np.ceil((flat.reshape(-1, 2).max(0) + 1 - low) * px).astype(int))
    image = Image.new("L", size)
    pen = ImageDraw.Draw(image)
    for face in (flat - low) * px:
        pen.polygon([(x, size[1] - y) for x, y in face], fill=255)
    solid = np.asarray(image) > 0
    return solid, solid & ~np.roll(solid, 1, 0) | solid & ~np.roll(solid, -1, 0) | solid & ~np.roll(solid, 1, 1) | solid & ~np.roll(solid, -1, 1)


def turned(faces, view):
    """The model as the drawing may show it: nose left or right, or up and down."""
    x, y, z = faces[..., 0], faces[..., 1], faces[..., 2]
    if view == "side":
        return {"left": np.stack([-x, z], -1), "right": np.stack([x, z], -1)}
    return {"left": np.stack([-x, y], -1), "right": np.stack([x, y], -1), "up": np.stack([y, x], -1), "down": np.stack([y, -x], -1)}


def views(raw):
    """The separate pictures in a drawing, as groups of lines."""
    low = raw.reshape(-1, 2).min(0)
    px = 900 / np.ptp(raw.reshape(-1, 2), axis=0).max()
    size = tuple(np.ceil(np.ptp(raw.reshape(-1, 2), axis=0) * px + 9).astype(int))
    found, _ = label(binary_dilation(draw(raw, low, size, px), iterations=2))
    cell = (((raw[:, :2] + raw[:, 2:]) / 2 - low) * px).astype(int)
    own = found[np.clip(size[1] - 1 - cell[:, 1], 0, size[1] - 1), np.clip(cell[:, 0], 0, size[0] - 1)]
    return [raw[own == i] for i in np.unique(own) if i and (own == i).sum() > 30]


def find(name, faces, view, units):
    """The lines of one view, moved to where the model is, and the model turned as in the drawing."""
    file, unit = DRAWINGS[name]
    raw = np.load(SOURCE / "drawings" / "flat" / f"{file}.npy")
    long, wide, high = np.ptp(faces.reshape(-1, 3), axis=0)
    other = wide if view == "top" else high
    best = None
    for lines in views(raw):
        w, h = np.ptp(lines.reshape(-1, 2), axis=0)
        scale = unit or units.get(name)
        for flat_name, flat in turned(faces, view).items():
            # Boeing draws all its aircraft with the nose to the left. Airbus has them pointing down from above.
            if name[0] == "7" and flat_name != "left":
                continue
            lengthwise = flat_name in ("left", "right")
            along, across = (w, h) if lengthwise else (h, w)
            size = scale or long / along
            # The side view also shows the gear, and some have a line for the ground.
            if not (0.955 < along * size / long < 1.12) or not (0.9 < across * size / other < (1.13 if view == "top" else 1.7)):
                continue
            axis = 0 if lengthwise else 1
            own, theirs = flat.reshape(-1, 2), lines.reshape(-1, 2) * size
            start = np.zeros(2)
            # Nose to nose.
            forward = flat_name in ("right", "up")
            start[axis] = theirs[:, axis].max() - own[:, axis].max() if forward else theirs[:, axis].min() - own[:, axis].min()
            start[1 - axis] = (theirs[:, 1 - axis].max() + theirs[:, 1 - axis].min()) / 2 if view == "top" else theirs[:, 1].max() - own[:, 1].max()
            px = 12
            low, top = own.min(0) - 4, own.max(0) + 4
            cells = tuple(np.ceil((top - low) * px).astype(int))
            away = np.minimum(distance_transform_edt(~draw(lines * size - np.tile(start, 2), low, cells, px)) / px, 1.0)
            _, edge = silhouette(flat, [0, 1], px)
            rows, cols = np.nonzero(edge)
            points = np.column_stack([cols / px, (edge.shape[0] - rows) / px]) + own.min(0) - 1

            def cost(p):
                c = ((points + p - low) * px).astype(int)
                return away[np.clip(cells[1] - 1 - c[:, 1], 0, cells[1] - 1), np.clip(c[:, 0], 0, cells[0] - 1)].mean() + 0.02 * abs(p[axis])

            got = min((minimize(cost, [a, b], method="Nelder-Mead", options={"initial_simplex": [[a, b], [a + 0.2, b], [a, b + 0.2]], "xatol": 0.01}) for a in (-0.3, 0, 0.3) for b in (-0.4, 0, 0.4)), key=lambda g: g.fun)
            if best is None or got.fun < best[0]:
                best = got.fun, lines * size - np.tile(start + got.x, 2), flat_name, flat, size
    if best is None:
        return None
    units[name] = best[4]
    return best[1:4]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    units = {}
    for name in sys.argv[1:] or DRAWINGS:
        name = name.replace("_", " ")
        outline = SOURCE / "outline" / f"{name.replace(' ', '_')}.npz"
        if not outline.exists():
            continue
        faces = np.load(outline)["faces"]
        pictures, text = [], []
        # From above first: that view is the largest, and gives the scale where a drawing has none.
        for view in ("top", "side"):
            if view == "side" and name.startswith("A220"):
                continue  # Airbus only shows it from above.
            got = find(name, faces, view, units)
            if got is None:
                text.append(f"{view}: not found in the drawing")
                continue
            lines, _, flat = got
            px = 1500 / (np.ptp(flat[..., 0]) + 2)
            low = flat.reshape(-1, 2).min(0) - 1
            solid, edge = silhouette(flat, [0, 1], px)
            size = (solid.shape[1], solid.shape[0])
            paper = draw(lines, low, size, px)
            off = distance_transform_edt(~paper)[edge] / px
            text.append(f"{view}: half within {np.median(off) * 100:.0f} cm, 90% within {np.percentile(off, 90) * 100:.0f} cm")
            show = np.full((*solid.shape, 3), 255, np.uint8)
            show[solid] = (190, 212, 240)
            show[binary_dilation(paper)] = (200, 30, 30)
            show[edge] = (20, 60, 150)
            picture = Image.fromarray(show)
            ImageDraw.Draw(picture).text((8, 6), f"{name} {text[-1]}", fill="black")
            pictures.append(picture)
        print(f"{name:12} {' | '.join(text)}", flush=True)
        if not pictures:
            continue
        whole = Image.new("RGB", (1500, sum(p.size[1] for p in pictures)), "white")
        y = 0
        for p in pictures:
            whole.paste(p, (0, y))
            y += p.size[1]
        whole.save(OUT / f"{name.replace(' ', '_')}.png")


if __name__ == "__main__":
    main()
