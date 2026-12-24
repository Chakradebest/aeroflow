"""Corrects tailplanes, fins, wings and engines of the open models by the makers' drawings.

    python tools/aircraft/fit.py [type ...]

For each group of parts it looks for the shift and stretch that bring its outline closest to the lines. Only
clear improvements are kept, in fits.json, which look.assemble applies.
"""

import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.optimize import minimize

from compare import DRAWINGS, SOURCE, draw, find, silhouette

HERE = Path(__file__).parent


def edges(faces, px=20):
    """Points on the outline, in meters."""
    solid, edge = silhouette(faces, [0, 1], px)
    low = faces.reshape(-1, 2).min(0) - 1
    rows, cols = np.nonzero(edge)
    return np.column_stack([cols / px, (edge.shape[0] - rows) / px]) + low


def distances(lines, low, high, px=20):
    size = tuple(np.ceil((high - low) * px).astype(int))
    away = np.minimum(distance_transform_edt(~draw(lines, low, size, px)) / px, 1.2)

    def at(points):
        cell = ((points - low) * px).astype(int)
        inside = (cell >= 0).all(1) & (cell < size).all(1)
        out = np.full(len(points), 1.2)
        out[inside] = away[np.minimum(size[1] - 1 - cell[inside, 1], size[1] - 1), cell[inside, 0]]
        return out

    return at


def back(flat, nose):
    """From the drawing's directions to forward and left, or forward and up."""
    a, b = flat[..., 0], flat[..., 1]
    return {"left": np.stack([-a, b], -1), "right": np.stack([a, b], -1), "up": np.stack([b, a], -1), "down": np.stack([-b, a], -1)}[nose]


def search(cost, starts):
    best = None
    for start in starts:
        got = minimize(cost, start, method="Nelder-Mead", options={"xatol": 0.004, "fatol": 1e-5, "maxiter": 500})
        if best is None or got.fun < best.fun:
            best = got
    return best


def main():
    path = HERE / "fits.json"
    fits = json.loads(path.read_text()) if path.exists() else {}
    units = {}
    for name in sys.argv[1:] or DRAWINGS:
        name = name.replace("_", " ")
        outline = SOURCE / "outline" / f"{name.replace(' ', '_')}.npz"
        if not outline.exists():
            continue
        data = np.load(outline)
        faces, groups = data["faces"], data["groups"]
        found = {}
        said = []
        for view in ("top", "side"):
            if view == "side" and name.startswith("A220"):
                continue
            got = find(name, faces, view, units)
            if got is None:
                said.append(f"no {view} view")
                continue
            lines, nose, _ = got
            ends = back(lines.reshape(-1, 2, 2), nose).reshape(-1, 4)
            flat = faces[..., [0, 1]] if view == "top" else faces[..., [0, 2]]
            low, high = flat.reshape(-1, 2).min(0) - 4, flat.reshape(-1, 2).max(0) + 4
            near = distances(ends, low, high)
            half = np.percentile(np.abs(faces[groups == "body"][..., 1]), 97)

            def one(group, chosen, keep, lead):
                points = edges(flat[chosen])
                points = points[keep(points)]
                if len(points) < 40:
                    return None
                anchor = points[:, 0].mean()

                def moved(p):
                    return np.column_stack([(points[:, 0] - anchor) * p[1] + anchor + p[0], points[:, 1] * p[2]])

                def cost(p):
                    # Stretching has to be worth it.
                    return near(moved(p)).mean() + 0.02 * (abs(p[1] - 1) + abs(p[2] - 1)) + (10 if not (0.8 < p[1] < 1.3 and 0.8 < p[2] < 1.35) else 0)

                before = cost([0, 1, 1])
                got = search(cost, [[dx, 1, s] for dx in (-3, -1.5, 0, 1.5, 3) for s in lead])
                said.append(f"{group} {before * 100:.0f}->{got.fun * 100:.0f} cm")
                return (got.x, anchor) if got.fun < before * 0.75 and before - got.fun > 0.02 else None

            if view == "top":
                for group, lead in (("hstab", (1, 1.15)), ("wing", (1,))):
                    fit = one(group, groups == group, lambda p: np.abs(p[:, 1]) > half + 0.4, lead)
                    if fit:
                        (dx, sx, sy), x = fit
                        found[group] = {"x": round(float(x), 3), "dx": round(float(dx), 3), "sx": round(float(sx), 4), "sy": round(float(sy), 4)}
                # Engines, by their distance from the middle.
                engine = faces[groups == "engine"]
                if len(engine):
                    y = np.abs(engine[..., 1].mean(1))
                    middles = [np.median(y)] if np.ptp(np.percentile(y, [10, 90])) < 5 else [np.median(y[y < y.mean()]), np.median(y[y >= y.mean()])]
                    for middle in middles:
                        own = engine[(np.abs(np.abs(engine[..., 1].mean(1)) - middle) < 3) & (engine[..., 1].mean(1) > 0)]
                        if len(own) < 20:
                            continue
                        points = edges(own[..., [0, 1]])
                        # The front half: the rest hides under the wing.
                        points = points[points[:, 0] > np.percentile(points[:, 0], 45)]
                        cost = lambda p, q=points: near(q + p).mean()
                        got = search(cost, [[dx, dy] for dx in (-4, -3, -2, -1, 0, 1, 2, 3) for dy in (-2, -1, 0, 1)])
                        said.append(f"engine at {middle:.1f}: {cost([0, 0]) * 100:.0f}->{got.fun * 100:.0f} cm")
                        if got.fun < cost([0, 0]) * 0.8:
                            found.setdefault("engine", []).append({"y": round(float(middle), 2), "dx": round(float(got.x[0]), 3), "dy": round(float(got.x[1]), 3)})
            else:
                # How high the engines hang, by the lower edge of each.
                for engine in found.get("engine", []):
                    own = faces[(groups == "engine") & (np.abs(np.abs(faces[..., 1].mean(1)) - engine["y"]) < 3)]
                    points = edges(own[..., [0, 2]] + [engine["dx"], 0])
                    points = points[points[:, 1] < np.median(points[:, 1])]
                    cost = lambda p, q=points: near(q + [0, p[0]]).mean()
                    got = search(cost, [[dz] for dz in (-0.6, -0.3, 0, 0.3, 0.6, 0.9)])
                    said.append(f"engine up {cost([0]) * 100:.0f}->{got.fun * 100:.0f} cm")
                    if got.fun < cost([0]) * 0.8 and abs(got.x[0]) < 0.45:
                        engine["dz"] = round(float(got.x[0]), 3)
                top = np.percentile(faces[groups == "body"][..., 2], 99)
                fit = one("fin", groups == "fin", lambda p: p[:, 1] > top + 0.6, (1,))
                if fit:
                    (dx, sx, sz), x = fit
                    found["fin"] = {"x": round(float(x), 3), "dx": round(float(dx), 3), "sx": round(float(sx), 4), "sz": round(float(sz), 4)}
        fits[name] = found
        path.write_text(json.dumps(fits, indent=1) + "\n")
        print(f"{name:11} {', '.join(said)}\n            {json.dumps(found)}", flush=True)


main()
