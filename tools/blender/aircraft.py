"""Builds the aircraft models and their icons.

    blender -b --factory-startup -P tools/blender/aircraft.py -- [variant ...]

Each model is made from the dimensions in airframes.py, gets its soft shadows by path tracing (baked into
vertex colors), and is written to public/aircraft as a compressed GLB. The icon is the same model,
rendered from above.

Nose to +X, up to +Z, left wing to +Y. The origin is in the middle of the fuselage.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from airframes import AIRFRAMES, file_name  # noqa: E402

OUT = Path(__file__).resolve().parents[2] / "public" / "aircraft"

MATERIALS = {
    # color, metallic, roughness
    "top": ((0.85, 0.86, 0.87), 0.0, 0.28),
    "stripe": ((0.85, 0.86, 0.87), 0.0, 0.28),
    "side": ((0.85, 0.86, 0.87), 0.0, 0.28),
    "belly": ((0.62, 0.64, 0.66), 0.0, 0.35),
    "fin": ((0.85, 0.86, 0.87), 0.0, 0.28),
    "fin2": ((0.85, 0.86, 0.87), 0.0, 0.28),
    "wing": ((0.55, 0.57, 0.59), 0.25, 0.38),
    "tip": ((0.85, 0.86, 0.87), 0.0, 0.3),
    "engine": ((0.85, 0.86, 0.87), 0.0, 0.25),
    "metal": ((0.72, 0.73, 0.75), 1.0, 0.22),
    "dark": ((0.035, 0.037, 0.04), 0.3, 0.5),
    "glass": ((0.015, 0.018, 0.022), 0.0, 0.06),
    "seam": ((0.36, 0.38, 0.40), 0.0, 0.5),
}


class Mesh:
    """Collects faces with their material, for one object at the end."""

    def __init__(self):
        self.points, self.faces, self.kinds, self.smooth = [], [], [], []

    def grid(self, rows, kind, close=False, flip=False, smooth=True):
        """Skin over rows of points. `kind` is a name, or a function of row and column."""
        start = len(self.points)
        rows = [np.asarray(row, float) for row in rows]
        count = len(rows[0])
        for row in rows:
            self.points.extend(map(tuple, row))
        for i in range(len(rows) - 1):
            for j in range(count if close else count - 1):
                k = (j + 1) % count
                face = [start + i * count + j, start + i * count + k,
                        start + (i + 1) * count + k, start + (i + 1) * count + j]
                self.faces.append(face[::-1] if flip else face)
                self.kinds.append(kind(i, j) if callable(kind) else kind)
                self.smooth.append(smooth)

    def cap(self, ring, kind, flip=False):
        start = len(self.points)
        self.points.extend(map(tuple, ring))
        face = list(range(start, start + len(ring)))
        self.faces.append(face[::-1] if flip else face)
        self.kinds.append(kind)
        self.smooth.append(False)

    def mirrored(self, build):
        """Runs `build` and adds the same on the other side."""
        first_point, first_face = len(self.points), len(self.faces)
        build()
        offset = len(self.points) - first_point
        self.points.extend((x, -y, z) for x, y, z in self.points[first_point:])
        for face in self.faces[first_face:]:
            self.faces.append([index + offset for index in reversed(face)])
        self.kinds.extend(self.kinds[first_face:])
        self.smooth.extend(self.smooth[first_face:])

    def object(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        names = list(MATERIALS)
        for kind in names:
            mesh.materials.append(material(kind))
        mesh.polygons.foreach_set("material_index", [names.index(kind) for kind in self.kinds])
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        mesh.validate()
        made = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(made)
        return made


def material(kind):
    known = bpy.data.materials.get(kind)
    if known:
        return known
    color, metallic, rough = MATERIALS[kind]
    made = bpy.data.materials.new(kind)
    made.use_nodes = True
    node = made.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Metallic"].default_value = metallic
    node.inputs["Roughness"].default_value = rough
    return made


def smoothstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Fuselage:
    """The skin of the fuselage as a function of the distance from the nose and an angle."""

    def __init__(self, f):
        self.f = f
        self.length, self.w, self.d = f["l"], f["w"] / 2, f["d"] / 2
        self.nose = (1.42 if f.get("decks") != 2 else 1.15) * f["w"]
        self.tail = (3.3 if f.get("decks") != 2 else 2.9) * f["w"]

    def size(self, s):
        """Half width, half height, and height of the middle."""
        if s < self.nose:
            t = max(0.0, s / self.nose)
            wide = (1 - (1 - t) ** 2.2) ** 0.52
            tall = (1 - (1 - t) ** 2.0) ** 0.58
            return self.w * wide, self.d * tall, -0.24 * self.d * (1 - t) ** 1.8
        from_tail = self.length - s
        if from_tail < self.tail:
            t = 1 - max(0.0, from_tail / self.tail)
            k = 1 - 0.93 * t ** 1.75
            # The top stays almost level while the bottom rises.
            return self.w * k, self.d * k, self.d * 0.80 * t ** 1.75
        return self.w, self.d, 0.0

    def hump(self, s):
        end = self.f.get("hump")
        if not end:
            return 0.0
        x = s / self.length
        return 0.42 * self.d * 2 * 0.5 * smoothstep(0.012, 0.085, x) * (1 - smoothstep(end * 0.78, end * 1.28, x)) * 1.25

    def at(self, s, angle):
        """`angle`: 0 is the left side, 90 the top."""
        w, d, z = self.size(s)
        up = math.sin(angle)
        top = d + (self.hump(s) if up > 0 else 0)
        width = w
        if up > 0 and self.hump(s) > 0:
            # The upper deck is narrower than the main one.
            width = w * (1 - 0.16 * up * min(1, self.hump(s) / (0.3 * self.d)))
        return Vector((self.length / 2 - s, width * math.cos(angle), z + top * up))

    def normal(self, s, angle):
        e = 0.02
        along = self.at(s + e, angle) - self.at(s - e, angle)
        around = self.at(s, angle + 0.01) - self.at(s, angle - 0.01)
        return around.cross(along).normalized()

    def angle_for(self, s, z):
        _, d, middle = self.size(s)
        top = d + (self.hump(s) if z > middle else 0)
        return math.asin(max(-0.98, min(0.98, (z - middle) / top)))

    def patch(self, mesh, outline, kind, lift=0.012, side=1):
        """A flat shape laid on the skin. `outline` holds (distance from the nose, height)."""
        middle = np.mean(outline, axis=0)
        points = []
        for s, z in [tuple(middle), *outline]:
            angle = self.angle_for(s, z)
            p = self.at(s, angle)
            n = self.normal(s, angle)
            if n.y < 0:
                n = -n
            points.append(p + n * lift)
        start = len(mesh.points)
        mesh.points.extend((p.x, p.y * side, p.z) for p in points)
        count = len(outline)
        for i in range(count):
            face = [start, start + 1 + i, start + 1 + (i + 1) % count]
            a, b, c = (Vector(mesh.points[k]) for k in face)
            if (b - a).cross(c - a).y * side < 0:
                face.reverse()
            mesh.faces.append(face)
            mesh.kinds.append(kind)
            mesh.smooth.append(True)


def _frame(self, mesh, s, z, w, h, line, kind, side):
    """The seam around a door, following the skin."""
    outline = rounded(s, z, w, h, 0.18)
    # More points on the long sides, or they would cut through the curve.
    fine = []
    for i, (s0, z0) in enumerate(outline):
        s1, z1 = outline[(i + 1) % len(outline)]
        steps = max(1, int(math.hypot(s1 - s0, z1 - z0) / 0.12))
        fine += [(s0 + (s1 - s0) * k / steps, z0 + (z1 - z0) * k / steps) for k in range(steps)]
    rows = []
    for grow in (0, line):
        row = []
        for ps, pz in [*fine, fine[0]]:
            ps += math.copysign(grow, ps - s) if abs(ps - s) > w * 0.3 else 0
            pz += math.copysign(grow, pz - z) if abs(pz - z) > h * 0.42 else 0
            angle = self.angle_for(ps, pz)
            p, n = self.at(ps, angle), self.normal(ps, angle)
            p = p + (n if n.y > 0 else -n) * 0.010
            row.append((p.x, p.y * side, p.z))
        rows.append(row)
    start = len(mesh.faces)
    mesh.grid(rows, kind)
    a, b, c = (Vector(mesh.points[k]) for k in mesh.faces[start][:3])
    if (b - a).cross(c - a).y * side < 0:
        for index in range(start, len(mesh.faces)):
            mesh.faces[index].reverse()


Fuselage.frame = _frame

# Angles at which the paint may change, in degrees from the side: belly, side, stripe, top.
LINES = (-34, -9, -3)


def build_fuselage(mesh, hull):
    length, nose, tail = hull.length, hull.nose, hull.tail
    stations = [*(nose * (np.linspace(0, 1, 26)[1:] ** 1.7)),
                *np.linspace(nose, length - tail, 34)[1:-1],
                *(length - tail * (1 - np.linspace(0, 1, 26)))]
    stations[0:0] = [nose * 0.0004]
    if hull.f.get("hump"):
        stations = sorted({*stations, *np.linspace(nose, length * 0.45, 40)})
    half = sorted({*np.linspace(-90, 90, 29), *LINES})
    angles = [math.radians(a) for a in half] + [math.radians(180 - a) for a in half[-2:0:-1]]
    rows = [[hull.at(s, a) for a in angles] for s in stations]

    def kind(_, j):
        a = math.degrees((angles[j] + angles[(j + 1) % len(angles)]) / 2 if j + 1 < len(angles) else angles[j])
        a = 180 - a if a > 90 else a
        if a < LINES[0]:
            return "belly"
        if a < LINES[1]:
            return "side"
        return "stripe" if a < LINES[2] else "top"

    mesh.grid(rows, kind, close=True)
    mesh.cap(rows[0], "top")
    mesh.cap(rows[-1], "dark", flip=True)


def rounded(s, z, w, h, corner=0.5):
    """A rounded rectangle around a point."""
    r = min(w, h) * corner
    points = []
    for cx, cz, first in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                          (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for step in (0, 45, 90):
            a = math.radians(first + step)
            points.append((s + cx + r * math.cos(a), z + cz + r * math.sin(a)))
    return points


def build_openings(mesh, hull):
    f, d = hull.f, hull.d
    big = f.get("big")
    w, h = (0.28, 0.47) if big else (0.23, 0.33)
    small = f["w"] < 4.2
    prop = "prop" in f
    decks = [0.12 * d * 2 * 0.5 + 0.10] if f.get("decks") != 2 else [-0.115 * d, 0.50 * d]
    first, last = hull.nose * (0.98 if not prop else 0.9), hull.length - hull.tail * 0.62
    span = last - first
    if small:
        doors = [first + 0.35, last - 0.2]
    else:
        doors = [first + 0.5, first + span * 0.30, first + span * 0.66, last - 0.3]
        if hull.length > 72 and f.get("decks") != 2:
            doors.insert(2, first + span * 0.48)
    for deck, z in enumerate(decks):
        begin, end = first + 1.4, last - 1.1
        if deck == 1:
            begin, end = first + 1.0, last - span * 0.12
        here = doors if deck == 0 else [begin + 2.5, begin + (end - begin) * 0.5, end - 2.5]
        s = begin
        while s < end:
            if all(abs(s - door) > 0.95 for door in here):
                for side in (1, -1):
                    hull.patch(mesh, rounded(s, z, w, h, 0.48), "glass", side=side)
            s += 0.56 if not small else 0.52
        for door in here:
            tall, wide = (1.85, 1.0) if not prop else (1.6, 0.75)
            for side in (1, -1):
                hull.frame(mesh, door, z - 0.12, wide, tall, 0.045, "seam", side)
                hull.patch(mesh, rounded(door, z + 0.28, 0.16, 0.26, 0.48), "glass", 0.016, side)
    if f.get("hump"):
        s, z = hull.length * 0.06, d + hull.hump(hull.length * 0.15) * 0.42
        while s < hull.length * f["hump"] * 1.0:
            for side in (1, -1):
                hull.patch(mesh, rounded(s, z, w, h, 0.48), "glass", side=side)
            s += 0.56
    cockpit(mesh, hull)


def cockpit(mesh, hull):
    """Six panes around the nose, as strips that follow the skin."""
    f, n = hull.f, hull.nose
    base = hull.hump(hull.length * 0.06) * 0.62 if f.get("hump") else (0.12 * hull.d if f.get("decks") == 2 else 0)
    scale = hull.w / 1.95
    low = 0.27 * hull.d + base
    tall = min(0.56, 0.27 * hull.d) * (1.0 if scale < 1.2 else 1.22)
    start = n * (0.215 if not f.get("hump") else 0.30)
    if f.get("decks") == 2:
        start, low = n * 0.20, 0.02 * hull.d

    def front(z):
        """Where the skin reaches a certain height, coming from the nose."""
        s = 0.02
        while s < n * 1.4:
            w, d, m = hull.size(s)
            if m + (d + hull.hump(s)) * 0.93 >= z:
                return s
            s += 0.02
        return start

    panes = ((0.03, 0.40), (0.44, 0.74), (0.78, 0.97))
    if f.get("mask"):
        for side in (1, -1):
            strip(mesh, hull, front, low - 0.10, low + tall + 0.10, 0.0, 1.10, "dark", 0.008, side)
    for a, b in panes:
        for side in (1, -1):
            strip(mesh, hull, front, low, low + tall, a, b, "glass", 0.016, side)


def strip(mesh, hull, front, low, high, a, b, kind, lift, side):
    """A pane between two heights. `a` and `b`: from the middle of the nose (0) backward (1)."""
    rows = []
    for v in np.linspace(0, 1, 5):
        z = low + (high - low) * v
        begin = front(z)
        row = []
        for u in np.linspace(a, b, 9):
            # Walk back along the skin at this height.
            s = begin + (u ** 1.9) * hull.nose * (0.34 - 0.05 * v)
            angle = hull.angle_for(s, z)
            p = hull.at(s, angle)
            normal = hull.normal(s, angle)
            if normal.y < 0:
                normal = -normal
            p = p + normal * lift
            row.append((p.x, p.y * side, p.z))
        rows.append(row)
    start = len(mesh.faces)
    mesh.grid(rows, kind)
    for index in range(start, len(mesh.faces)):
        a_, b_, c_ = (Vector(mesh.points[k]) for k in mesh.faces[index][:3])
        n = (b_ - a_).cross(c_ - a_)
        if n.x * 0.5 + n.y * side < 0:
            mesh.faces[index].reverse()


def airfoil(chord, thick, count=15):
    """Points around a wing section, from the trailing edge over the top and back. x runs aft."""
    x = (1 - np.cos(np.linspace(0, math.pi, count))) / 2
    y = 5 * thick * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
    camber = 0.018 * np.sin(math.pi * x ** 0.8)
    top = np.stack([x, camber + y * 1.05], 1)[::-1]
    bottom = np.stack([x, camber - y * 0.9], 1)[1:]
    return np.concatenate([top, bottom]) * chord


def loft(mesh, sections, kind, cap=True):
    """Skin over wing sections: (leading edge, direction of 'up', chord, thickness, twist)."""
    rows = []
    for lead, up, chord, thick, twist in sections:
        up = Vector(up).normalized()
        row = []
        for x, z in airfoil(chord, thick):
            z -= (x - 0.25 * chord) * math.tan(math.radians(twist))
            row.append(Vector(lead) + Vector((-x, 0, 0)) + up * z)
        rows.append(row)
    start = len(mesh.faces)
    mesh.grid(rows, kind, close=True)
    # Outside out: compare with the direction away from the middle of the section.
    a, b, c = (Vector(mesh.points[k]) for k in mesh.faces[start + 4][:3])
    middle = sum((Vector(p) for p in rows[0]), Vector()) / len(rows[0])
    if (b - a).cross(c - a).dot(a - middle) < 0:
        for index in range(start, len(mesh.faces)):
            mesh.faces[index].reverse()
    if cap:
        mesh.cap(rows[-1], kind if isinstance(kind, str) else "tip")


class Wing:
    def __init__(self, f):
        self.f = f
        self.half = f["b"] / 2
        extra = {"blend": 0.025, "split": 0.025, "curved": 0.035, "canted": 0.02, "raked": 0.072}.get(f["tip"], 0)
        self.end = self.half * (1 - extra)
        self.lead = math.tan(math.radians(f["q"] + (3 if f["q"] > 5 else 1)))
        self.kink = 0.34 if f["q"] > 5 else 0.42
        self.ratio = 0.16 if f["tip"] == "raked" else 0.24
        if f["q"] < 5:
            self.ratio = 0.55
        self.root = 1.0
        ys = np.linspace(0, 1, 200)
        self.root = f["s"] / (2 * self.end * np.trapz([self.chord(y) for y in ys], ys))
        self.start = f["l"] * (0.345 if not f.get("rear") else 0.43) if "high" not in f else f["l"] * 0.415
        if f["l"] / f["w"] > 11.5:
            self.start += f["l"] * 0.02
        self.z = -0.60 * f["d"] / 2 if "high" not in f else 0.98 * f["d"] / 2
        self.slope = math.tan(math.radians(5.5 if "high" not in f else 1.0))
        self.flex = f.get("flex", 0.9 if self.half > 25 else 0.35) if "high" not in f else 0

    def chord(self, y):
        """At a share of the half span. The trailing edge has a bend near the engine."""
        if self.f["q"] < 5:
            return self.root * (1 if y < self.kink else 1 - (1 - self.ratio) * (y - self.kink) / (1 - self.kink))
        at_kink = 0.56
        if y < self.kink:
            return self.root * (1 - (1 - at_kink) * y / self.kink)
        t = (y - self.kink) / (1 - self.kink)
        return self.root * (at_kink + (self.ratio - at_kink) * t)

    def edge(self, y):
        """Leading edge at a share of the half span."""
        reach = y * self.end
        s = self.start + reach * self.lead
        z = self.z + reach * self.slope + self.flex * y ** 2
        return Vector((self.f["l"] / 2 - s, reach, z))

    def build(self, mesh):
        f = self.f
        ys = [0, 0.05, 0.12, 0.2, 0.28, self.kink, 0.42, 0.52, 0.62, 0.72, 0.82, 0.9, 0.96, 1.0]
        sections = []
        for y in ys:
            thick = 0.145 - 0.045 * min(1, y / 0.6)
            sections.append((self.edge(y), (0, -self.slope - 2 * self.flex * y / self.end, 1), self.chord(y), thick, 3.5 - 5 * y))
        tip = f["tip"]
        lead, chord = self.edge(1), self.chord(1)
        lean = self.slope + 2 * self.flex / self.end
        grown = []
        if tip in ("blend", "split", "curved", "canted", "raked"):
            height = {"blend": 0.068, "split": 0.062, "curved": 0.05, "canted": 0.036, "raked": 0.0}[tip] * self.half
            steps = 9
            final = {"blend": 80, "split": 72, "curved": 66, "canted": 58, "raked": 6}[tip]
            length = height * 1.18 if height else self.half * 0.075
            p, angle = Vector(lead), math.atan(lean)
            for i in range(1, steps + 1):
                t = i / steps
                bend = 1 if tip == "canted" else 0 if tip == "raked" else smoothstep(0, 0.62 if tip != "curved" else 1.0, t)
                a = math.atan(lean) + math.radians(final) * bend
                step = length / steps
                back = {"blend": 0.95, "split": 0.95, "curved": 1.0 + t, "canted": 1.25, "raked": self.lead + (1.9 - self.lead) * t}[tip]
                p = p + Vector((-step * back, step * math.cos(a), step * math.sin(a)))
                size = chord * (1 - (0.62 if tip != "raked" else 0.80) * t ** (0.9 if tip != "raked" else 1.25))
                grown.append((Vector(p), (0, -math.sin(a), math.cos(a)), size, 0.09, -1.5))
        count = len(sections)
        loft(mesh, sections + grown, lambda i, _: "wing" if i < count - 1 or tip == "raked" else "tip")
        if tip == "fence":
            for up in (1, -1):
                size = chord * 1.05
                loft(mesh, [(lead + Vector((0, 0.02, 0)), (0, 1, 0), size, 0.05, 0),
                            (lead + Vector((-size * 0.75, 0.10, up * 0.030 * self.half)), (0, 1, 0), size * 0.32, 0.05, 0)], "tip")
        if tip == "split":
            loft(mesh, [(lead + Vector((-chord * 0.3, 0.05, -0.02)), (0, 0.8, 0.5), chord * 0.55, 0.07, 0),
                        (lead + Vector((-chord * 1.0, 0.62, -0.75)), (0, 0.8, 0.5), chord * 0.22, 0.07, 0)], "tip")
        self.fairings(mesh)

    def fairings(self, mesh):
        """Covers of the flap rails, under the trailing edge."""
        places = (0.24, 0.44, 0.60, 0.76) if self.half > 20 else (0.27, 0.48, 0.70)
        for y in places if "high" not in self.f else (0.3, 0.62):
            chord = self.chord(y)
            p = self.edge(y) + Vector((-chord * 0.86, 0, -0.045 * chord))
            pod(mesh, p, chord * (0.36 if y > 0.3 else 0.27), 0.035 * chord + 0.09, "wing")


def pod(mesh, middle, half, radius, kind):
    rows = []
    for t in np.linspace(-1, 1, 11):
        r = radius * max(0.02, (1 - abs(t) ** 2.4)) ** 0.75
        rows.append([middle + Vector((-t * half, r * 0.75 * math.cos(a), r * 1.35 * math.sin(a)))
                     for a in np.linspace(0, 2 * math.pi, 11)[:-1]])
    mesh.grid(rows, kind, close=True)


def lathe(mesh, middle, profile, kind, turns=36, flat=0, wave=None):
    """Turns a profile of (distance aft, radius) around the axis of an engine."""
    rows = []
    for index, (x, r) in enumerate(profile):
        ring = []
        for k in range(turns):
            a = 2 * math.pi * k / turns
            z = math.sin(a) * r
            if flat and z < 0:
                z *= 1 - flat * min(1, r)
            shift = wave * (1 if k % 4 < 2 else -1) if wave and index in (len(profile) - 1, len(profile) - 2) else 0
            ring.append(middle + Vector((-x + shift, math.cos(a) * r, z)))
        rows.append(ring)
    mesh.grid(rows, kind, close=True, flip=True)


def engine(mesh, middle, diameter, f):
    """A nacelle with its fan, seen from every side. `middle` is the center of the intake."""
    r = diameter / 2
    long = diameter * (1.55 if diameter < 3 else 1.42)
    flat = 0.10 if f.get("flat") else 0
    outer = [(0.0, r * 0.86), (0.02 * long, r * 0.925), (0.07 * long, r * 0.965), (0.18 * long, r),
             (0.38 * long, r * 1.0), (0.60 * long, r * 0.955), (0.80 * long, r * 0.86), (0.93 * long, r * 0.775)]
    lip = 3
    lathe(mesh, middle, outer[:lip], "metal", flat=flat)
    lathe(mesh, middle, outer[lip - 1:], "engine", flat=flat, wave=0.035 * diameter if f.get("chevron") else None)
    inner = [(0.0, r * 0.86), (0.03 * long, r * 0.80), (0.12 * long, r * 0.775), (0.26 * long, r * 0.80)]
    lathe(mesh, middle, inner[::-1], "metal", flat=flat * 0.5)
    fan = middle + Vector((-0.25 * long, 0, 0))
    lathe(mesh, fan, [(0.10, 0.001), (0.10, r * 0.80)], "dark")
    blades = 18 if diameter > 2.7 else 24
    for k in range(blades):
        a = 2 * math.pi * k / blades
        rows = []
        for t in np.linspace(0.26, 0.985, 6):
            turn = a + 0.35 * t ** 2
            wide = 0.15 + 0.11 * t
            pitch = math.radians(28 + 34 * t)
            row = []
            for e in (-0.5, 0, 0.5):
                b = turn + e * wide * math.sin(pitch) * 1.7
                row.append(fan + Vector((e * wide * math.cos(pitch) * r * 0.9 + 0.02, math.cos(b) * t * r * 0.79, math.sin(b) * t * r * 0.79)))
            rows.append(row)
        mesh.grid(rows, "metal")
    lathe(mesh, fan, [(-0.24 * r * 1.5, 0.004), (-0.16 * r * 1.5, r * 0.09), (-0.05 * r, r * 0.19), (0.05 * r, r * 0.235)][::1], "dark", 24)
    back = middle + Vector((-0.93 * long, 0, 0))
    lathe(mesh, back, [(-0.05 * long, r * 0.76), (-0.12 * long, r * 0.60)], "dark")
    core = [(-0.14 * long, r * 0.62), (0.02 * long, r * 0.56), (0.16 * long, r * 0.44), (0.24 * long, r * 0.37)]
    lathe(mesh, back, core, "metal")
    lathe(mesh, back, [(0.235 * long, r * 0.36), (0.18 * long, r * 0.26)], "dark")
    lathe(mesh, back, [(0.18 * long, r * 0.25), (0.28 * long, r * 0.17), (0.42 * long, r * 0.02)], "metal", 24)
    return long


def pylon(mesh, front, back, low, high, y, thick, kind="engine"):
    """Between nacelle and wing: a thin body with a rounded front."""
    rows = []
    for t in np.linspace(0, 1, 7):
        z_low = low[0] + (low[1] - low[0]) * t
        z_high = high[0] + (high[1] - high[0]) * smoothstep(0, 0.65, t)
        x = front + (back - front) * t
        w = thick * math.sin(math.pi * min(1, 0.08 + 0.92 * t) ** 0.6) ** 0.5
        rows.append([(x, y - w, z_low), (x, y - w, z_high), (x, y + w, z_high), (x, y + w, z_low)])
    mesh.grid(rows, kind, close=True, smooth=False)


def build_engines(mesh, wing, hull):
    f = wing.f
    count, diameter = f["e"]
    if f.get("prop"):
        return propellers(mesh, wing)
    if f.get("rear"):
        def rear():
            s = hull.length * 0.70
            y, z = hull.w + diameter * 0.62, hull.d * 0.42
            engine(mesh, Vector((hull.length / 2 - s, y, z)), diameter, f)
            loft(mesh, [(Vector((hull.length / 2 - s - 0.7, hull.w * 0.8, z)), (0, 0, 1), 3.0, 0.12, 0),
                        (Vector((hull.length / 2 - s - 0.7, y - diameter * 0.4, z)), (0, 0, 1), 3.0, 0.12, 0)], "side")
        return mesh.mirrored(rear)
    places = (0.335,) if count == 2 else (0.335, 0.66)
    if count == 4 and f.get("decks") == 2:
        places = (0.36, 0.64)

    def under():
        for y in places:
            edge, chord = wing.edge(y), wing.chord(y)
            drop = diameter * (0.60 if not f.get("flat") else 0.50) + 0.015 * chord
            long = diameter * (1.55 if diameter < 3 else 1.42)
            middle = Vector((edge.x + long * (0.80 if f.get("flat") else 0.74), edge.y, edge.z - drop))
            engine(mesh, middle, diameter, f)
            top = middle.z + diameter * 0.44
            pylon(mesh, middle.x - long * 0.20, edge.x - chord * 0.55, (top, edge.z - 0.10 * chord),
                  (top + 0.12 * diameter, edge.z + 0.02 * chord), edge.y, 0.075 * diameter)
    mesh.mirrored(under)


def propellers(mesh, wing):
    f = wing.f

    def side():
        y = 0.30
        edge, r = wing.edge(y), f["e"][1] / 2
        middle = edge + Vector((2.3, 0, -0.22))
        profile = [(0.0, 0.26), (0.25, 0.44), (0.9, r), (2.3, r * 1.02), (3.6, r * 0.85), (4.9, r * 0.35), (5.3, 0.05)]
        rows = [[middle + Vector((-x, math.cos(a) * q, math.sin(a) * q * 1.12)) for a in np.linspace(0, 2 * math.pi, 25)[:-1]] for x, q in profile]
        mesh.grid(rows, "engine", close=True, flip=True)
        lathe(mesh, middle, [(-0.62, 0.004), (-0.45, 0.13), (-0.15, 0.25), (0.02, 0.27)], "engine", 24)
        for k in range(6):
            a = math.pi / 3 * k + 0.25
            along = Vector((0, math.cos(a), math.sin(a)))
            across = Vector((0, -math.sin(a), math.cos(a)))
            blade = []
            for t in np.linspace(0.12, 1, 9):
                wide = 0.30 * math.sin(math.pi * (0.16 + 0.80 * t)) ** 0.7
                pitch = math.radians(68 - 42 * t)
                p = middle + Vector((0.20, 0, 0)) + along * (t * f["prop"] / 2) - across * (0.32 * t ** 3)
                turn = across * math.cos(pitch) + Vector((1, 0, 0)) * math.sin(pitch)
                n = along.cross(turn).normalized() * 0.022
                blade.append([p - turn * wide / 2, p + n, p + turn * wide / 2, p - n])
            mesh.grid(blade, "dark", close=True)
    mesh.mirrored(side)


def build_tail(mesh, hull):
    f, length = hull.f, hull.length
    clear = 0.41 * f["d"] + f.get("leg", 0)
    fin_top = f["h"] - clear - hull.d
    ttail = f.get("ttail")
    base_s = length - hull.tail * (0.93 if not ttail else 0.86)
    chord = (length - base_s) * (0.76 if not ttail else 0.80)
    tall = fin_top - hull.d * 0.86
    sweep = math.tan(math.radians(41 if not f.get("prop") else 30))
    tip = chord * (0.36 if not ttail else 0.62)
    sections = []
    for t in np.linspace(0, 1, 9):
        z = hull.d * 0.80 + tall * t
        lead = Vector((length / 2 - base_s - tall * t * sweep, 0, z))
        if t == 0:
            lead.x += chord * 0.10
        sections.append((lead, (0, 1, 0), chord + (tip - chord) * t, 0.105 - 0.02 * t, 0))
    count = len(airfoil(1, 0.1))
    # The front of the fin can have its own color.
    loft(mesh, sections, lambda _, j: "fin2" if abs(j - (count - 1) / 2) < 5 else "fin")

    def stabilizer():
        half = f["b"] * (0.182 if f["b"] > 40 else 0.176)
        if ttail:
            z, begin, root = fin_top - 0.15, length / 2 - base_s - tall * sweep - 0.2, tip * 1.15
        else:
            z, begin, root = hull.d * 0.42, length / 2 - (length - hull.tail * 0.52), hull.tail * 0.34
        s = math.tan(math.radians(36 if not f.get("prop") else 10))
        rise = math.tan(math.radians(6 if not ttail else 1))
        parts = [(Vector((begin - half * t * s, half * t, z + half * t * rise)), (0, -rise, 1),
                  root * (1 - 0.64 * t), 0.10, 0) for t in (0, 0.25, 0.5, 0.75, 0.93, 1.0)]
        loft(mesh, parts, "wing")
    mesh.mirrored(stabilizer)


def build_fairing(mesh, hull, wing):
    """The bulge where the wing goes through the belly."""
    if wing.f.get("high"):
        return
    middle = wing.start + wing.root * 0.50
    half = wing.root * 0.88
    rows = []
    for t in np.linspace(-1, 1, 21):
        k = max(0.0, 1 - abs(t) ** 2.6) ** 0.6
        row = []
        for a in np.linspace(math.radians(-172), math.radians(-8), 23):
            w, d = hull.w * (0.66 + 0.42 * k), hull.d * (0.70 + 0.44 * k)
            row.append((hull.length / 2 - middle - t * half, w * math.cos(a), d * math.sin(a) * (0.98 if k > 0 else 0.9)))
        rows.append(row)
    mesh.grid(rows, "belly", flip=True)


def make(variant):
    f = AIRFRAMES[variant]
    mesh, hull, wing = Mesh(), Fuselage(f), Wing(f)
    build_fuselage(mesh, hull)
    build_openings(mesh, hull)
    build_fairing(mesh, hull, wing)
    mesh.mirrored(lambda: wing.build(mesh))
    build_engines(mesh, wing, hull)
    build_tail(mesh, hull)
    return mesh.object(variant)


def clear():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for blocks in (bpy.data.meshes, bpy.data.lights, bpy.data.cameras):
        for block in list(blocks):
            blocks.remove(block)


def ready_cycles(samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        if any(device.type == kind for device in preferences.devices):
            for device in preferences.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True


def bake(made):
    """How much of the sky every point sees, by path tracing."""
    bpy.context.view_layer.objects.active = made
    made.select_set(True)
    colors = made.data.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
    made.data.color_attributes.active_color = colors
    ready_cycles(96)
    bpy.context.scene.world.light_settings.distance = 6
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    # Fully black corners look dirty. Some light always gets in.
    values = np.zeros(len(colors.data) * 4, np.float32)
    colors.data.foreach_get("color", values)
    values = values.reshape(-1, 4)
    values[:, :3] = 0.34 + 0.66 * values[:, :3]
    colors.data.foreach_set("color", values.ravel())


def icon(made, path):
    """The model from above, nose up, in neutral gray."""
    scene = bpy.context.scene
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(made.dimensions.x, made.dimensions.y) * 1.04
    camera.location = (0, 0, 100)
    camera.rotation_euler = (0, 0, math.radians(-90))
    camera.data.clip_end = 500
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 3.2, 0.5
    sun.rotation_euler = (math.radians(38), math.radians(-28), 0)
    scene.collection.objects.link(sun)
    scene.camera = camera
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 256
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.render.filepath = str(path)
    ready_cycles(64)
    bpy.ops.render.render(write_still=True)


def main():
    wanted = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    OUT.mkdir(parents=True, exist_ok=True)
    if bpy.context.scene.world is None:
        bpy.context.scene.world = bpy.data.worlds.new("World")
    for variant in wanted or AIRFRAMES:
        clear()
        made = make(variant)
        # Tail planes may reach beyond the fuselage. The whole has to be as long as published.
        long = made.dimensions.x
        if abs(long / AIRFRAMES[variant]["l"] - 1) > 0.015:
            bpy.context.view_layer.objects.active = made
            made.select_set(True)
            made.scale.x = AIRFRAMES[variant]["l"] / long
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bake(made)
        name = file_name(variant)
        bpy.ops.object.select_all(action="DESELECT")
        made.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=str(OUT / f"{name}.glb"), use_selection=True, export_apply=True, export_animations=False,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
            export_draco_position_quantization=15, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        )
        icon(made, OUT / f"{name}.png")
        size = made.dimensions
        print(f"DONE {variant}: {len(made.data.polygons)} faces, {size.x:.1f} x {size.y:.1f} x {size.z:.1f} m, "
              f"{(OUT / f'{name}.glb').stat().st_size // 1024} KB", flush=True)


main()
