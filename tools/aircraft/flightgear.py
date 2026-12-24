"""Reads the scene files of FlightGear: models inside models, each moved and turned to its place."""

import math
import re
import xml.etree.ElementTree as XML
from pathlib import Path

import numpy as np


def turned(axis, degrees):
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    x, y, z = axis
    return np.array([
        [c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
        [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
        [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)],
    ])


# FlightGear: back, right, up. Ours: forward, left, up.
OURS = np.diag([-1.0, -1.0, 1.0])


def number(node, name):
    found = node.find(name) if node is not None else None
    try:
        return float(found.text)
    except (AttributeError, TypeError, ValueError):
        return 0.0


def place_of(node):
    """The offsets of a model as a turn and a shift, in our axes."""
    offsets = node.find("offsets") if node is not None else None
    turn = (
        turned((0, 0, 1), number(offsets, "heading-deg"))
        @ turned((1, 0, 0), number(offsets, "roll-deg"))
        @ turned((0, 1, 0), number(offsets, "pitch-deg"))
    )
    shift = np.array([number(offsets, f"{a}-m") for a in "xyz"])
    return OURS @ turn @ OURS, OURS @ shift


def read(path):
    text = Path(path).read_text("utf8", "replace")
    text = re.sub(r"^\s*<\?xml[^>]*\?>", "", text.lstrip("\ufeff"))
    # Some files have comments with double dashes, which are no XML.
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    return XML.fromstring(text)


class Scene:
    def __init__(self, project, folder="", skip=None):
        self.project, self.folder = Path(project), folder
        self.skip = re.compile(skip, re.I) if skip else None
        self.found, self.missing = [], []

    def resolve(self, path, near):
        path = path.strip().replace("\\", "/")
        if path.startswith("Aircraft/"):
            inside = path.split("/", 2)[2]
            options = [self.project / self.folder / inside, self.project / inside]
        else:
            options = [near / path, self.project / self.folder / path, self.project / path]
        return next((o for o in options if o.exists()), None)

    def load(self, path, turn=np.eye(3), shift=np.zeros(3), depth=0):
        """Collects (file, turn, shift) of every model below `path`."""
        path = Path(path)
        if depth > 8 or (self.skip and self.skip.search(str(path))):
            return
        if path.suffix.lower() != ".xml":
            self.found.append((path, turn, shift))
            return
        try:
            root = read(path)
        except XML.ParseError as error:
            self.missing.append(f"{path.name}: {error}")
            return
        include = root.get("include")
        roots = [root]
        if include:
            other = self.resolve(include, path.parent)
            if other:
                try:
                    roots.append(read(other))
                except XML.ParseError:
                    pass
        own_turn, own_shift = place_of(root)
        for one in roots:
            for direct in one.findall("path"):
                file = self.resolve(direct.text or "", path.parent)
                if file and not (self.skip and self.skip.search(str(file))):
                    self.found.append((file, turn @ own_turn, turn @ own_shift + shift))
                elif not file:
                    self.missing.append(direct.text)
            for model in one.findall("model"):
                where = model.find("path")
                if where is None or not where.text:
                    continue
                file = self.resolve(where.text, path.parent)
                if not file:
                    self.missing.append(where.text)
                    continue
                t, s = place_of(model)
                self.load(file, turn @ own_turn @ t, turn @ own_turn @ s + turn @ own_shift + shift, depth + 1)
