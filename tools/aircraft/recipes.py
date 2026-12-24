"""How each aircraft is put together from the open models. Offsets come from the FlightGear projects' own files.

part(project, file, blank textures, ...): `skip` leaves parts out by name, `only` takes just these.
Offsets are forward, left and up, in meters.
"""

import re

GEAR = (
    r"gear(?!.*door)|wheel|tire|tyre|strut|^[nm]lg(?!.*(door|cover))|bogie|scissor|damper|brace|brake|axle|axe\b|compressor|hyd\d|trimtire"
    r"|MLGWingDoor|mlg\.cover|(left|right)\.main\.door|^geardoor(rh)?$|barng|whell|verin|truck|third\.arm|first\.arm|second\.arm|^pala|\.arm\d|(left|right|nose|front)\.(arm|scissor|strut)|torque|slidingtube"
)
INSIDE = r"cockpit(?!.?(window|frame|shell))|interior|cabinlight|lav\d|seat|\.inner$|int$|inner|cargobox|cargo\w*int|cdoor\.\w+i$|door\.\w+i$|well|bay|^handle|^hinge"
LAMPS = r"(?<!moon)light|strobe|flash|navglass|nurbs|uld45|beacon|\.spot|flare|lamp|lndon|ctrlnd|taxi|nav0|nav1|rednav|greennav|landing-|orelinhas|logolt|tlight|turnoff|land(ing)?.?l"
SMALL = r"^overlay\.|wiper|placard|antennae?\b.*rod|blur|shadow|contrail|condens|rat$|rat\.|heli|sensor|pitot|probe|lightning"
SKIP = re.compile("|".join((GEAR, INSIDE, LAMPS, SMALL)), re.I)
SKIP_TEXTURE = re.compile(r"gear|wheel|cockpit|carpet|seat|interior|transparent|light|propblur", re.I)


def part(project, file, blank=None, at=(0, 0, 0), skip=None, only=None, clip=None, cuts=(), scale=(1, 1, 1), turn=0):
    """`clip` keeps faces by the place of their middle. `cuts` takes slices out of a fuselage, or adds some:
    (where, how much, "nose" or "tail"), on that side of the wing. Wings and engines stay where they are."""
    return dict(project=project, file=file, blank=blank or {}, at=at, skip=skip, only=only, clip=clip, cuts=cuts, scale=scale, turn=turn)


A320 = "Models/Fuselage/res/A320-216.ac"
LANDING = r"Actuator|Mechanism|MLGCables|LockStay|SlaveLink|MLGFitting|SideStay|NLG(Fitting|Drag|Lock|Torque|Steer|Sliding)|DoorHinge"
TAIL = r"^(Fuselage|Rudder|Hstabs|Elevator[LR])$"
# The old and the new model of the A320 family have their origins this far apart.
MOVE = (21.34, 0, 0.17)


def engine(name):
    return part("a320", f"Models/Fuselage/res/{name}.ac", {"engine-CFM56": "a320-cfm", "engine-leap1a": "a320-leap", "Fuse-Main": "a320"}, at=(0, 0, 0.83109), skip=r"Inner$|Actuators|Placards")


def a320(name):
    return [part("a320", A320, {"Fuse-Main": "a320"}, skip=r"WingtipFence|Static-Elements|" + LANDING), engine(name)]


def shorter(kind, name, tail, fence=False):
    """The others of the family: their own fuselage, with the wings, engines and tail of the A320. The tail
    moves by the length that Airbus took out or put in behind the wing."""
    wings = r"^(Wings|Slat|Flap|Aileron|Spoiler|Fairing|" + ("WingtipFence" if fence else "Sharklet") + ")"
    return [
        part("a320old", f"Models/a{kind}.fuselage.ac", {"*": f"a{kind}"}, at=MOVE, skip=r"Int$|Well"),
        part("a320", A320, {"Fuse-Main": "a320"}, only=wings, skip="FlapMech"),
        # Of the A320's fuselage only the fin. These types have a rear of their own under it.
        part("a320", A320, {"Fuse-Main": "a320"}, at=(tail, 0, 0), only=r"^Fuselage$", clip=lambda x, y, z: x < -9.5 and z > 2.0),
        part("a320", A320, {"Fuse-Main": "a320"}, at=(tail, 0, 0), only=r"^(Rudder|Hstabs|Elevator[LR])$", clip=lambda x, y, z: x < -9.5 and (z > 2.0 or abs(y) > 0.9)),
        engine(name),
    ]


def ng(kind, tail):
    """`tail`: how much further forward than on the 737-800."""
    blank = {"*": f"737-{kind}"}
    return [
        part("ng" if kind == 800 else "ngall", f"Models/737-{kind}.ac", blank),
        *[part("ng", f"Models/{f}.ac", {"*": "737-800"}, skip="fuselage|rib|mgl|mgr|front_0") for f in ("LWing", "RWing", "winglet")],
        *[part("ngall", f"Models/{f}.ac", {"*": "737-800"}, at=(tail, 0, 0)) for f in ("VertStab", "HorzStab")],
    ]


def a330(project, kind):
    skin = {k: f"a330-{kind}" for k in ("223_blank", "243_blank", "323_blank", "343_blank", "303_blank", "203_blank")}
    return [
        part(project, f"Models/a330-{kind}-main.ac", skin, skip=r"slat\.in\.slide|^sphere$"),
        part(project, "Models/trent772b-60.ac", skin, skip=r"i$|^pw\."),
    ]


def b777(kind, file):
    keep = r"^(Fuselage(\.00[1-8])?|Fuselageraccord|[LR]Inlets.*|[LR]?Rudder|[LR]fan|Tail|Wings.*|[LR](aileron|flap|slat|ramdoor|Krueger|wing\.geardoor|main\.geardoor|brake\d?[ab]?$).*|[LR]H(elevator|stab).*|LHEngChrome|Reversers.*|moteur\d|[LR][FR]door|entry\d+[lr]|queu pointe|Apu.*|glassehublot|window mix exterieur)$"
    return [part("777", f"777-VMD/Models/Liveries-{kind}/{file}.ac", {"AFR1": f"777-{kind}", "AFR4": f"777-{kind}-doors", "AFR5": f"777-{kind}-fin", "AFR1rac": "white"}, only=keep)]


def b787(kind):
    skin = {f"787-{k}": f"787-{kind}" for k in (8, 9, 10)}
    return [
        part("787", f"Models/787-{kind}.ac", skin, skip=r"windows-dim|gearbay"),
        part("787", "Models/GEnx.ac", skip=r"^wing$|fancasing|grid|fans$"),
    ]


def b757(kind):
    skin = {k: f"757-{kind}" for k in ("BLN", "FIN", "CFG", "757-200", "757-300", "*")}
    return [part("757", f"Models/757-{kind}.ac", skin, skip=r"^Cube|^Cylinder|^Light$|compression"), part("757", "Models/757-200RB211engines.ac", skin, skip=r"^Cube"), *winglets("757", skin, "^WingletL$", "^WingletR$", 18.38, 19.18, 20.52)]


A350_SKIP = r"^Cube|^Cylinder|tyres|wing\.text|lgdoor\..*2|main\.door\.\d"


def b767(tips=False, skip="", cuts=()):
    skin = {"TFL": "767"}
    return [
        part("7673", "Models/767-300.ac", skin, skip=r"^Mesh|Eixo|Glass_Fuselage" + skip, cuts=cuts),
        part("7673", "Models/767-300.ac", skin, only=r"^Glass_Fuselage$", clip=lambda x, y, z: -1.8 < z < -0.8, cuts=cuts),
        *(winglets("7673", skin, "^WingletL", "^WingletR", 22.89, 24.21, 25.44) if tips else []),
    ]


def a330neo():
    """The A330-300's fuselage, with the longer wing, curved tips and larger engines of the A330neo. The tips
    and engines are those of the A350, whose design Airbus followed, brought to size by the drawing."""
    fuselage, pylons = a330("a333", 300)
    fuselage["skip"] += r"|^winglet"
    pylons.update(only=r"^rr\.pylon", skip=None, at=(2.0, 0, 0))
    skin = {"a350xwb": "a350"}
    engine = r"^(Nacelle|engine_chrome|eng\.reverser|cone_eng|fan2?_eng|Engine\.)"
    return [
        fuselage,
        pylons,
        part("a350", "Models/A350XWB-900.ac", skin, only=r"^winglet\.left$", scale=(1.25, 1.23, 1.1), at=(39.81, -7.81, -2.36)),
        part("a350", "Models/A350XWB-900.ac", skin, only=r"^winglet\.right$", scale=(1.25, 1.23, 1.1), at=(39.81, 7.81, -2.36)),
        # The fan of the Trent 7000 is 112 inches wide, that of the Trent XWB 118.
        part("a350", "Models/A350XWB-900.ac", skin, only=engine, clip=lambda x, y, z: y > 0, scale=(0.94, 0.94, 0.94), at=(27.8, -0.35, -0.15)),
        part("a350", "Models/A350XWB-900.ac", skin, only=engine, clip=lambda x, y, z: y < 0, scale=(0.94, 0.94, 0.94), at=(27.8, 0.35, -0.15)),
    ]


def winglets(project, skin, left, right, root, tip, true_tip):
    """The open winglets of the 757 and 767 stand too upright: Boeing's drawings have the tips further out.
    They are stretched from the end of the wing, `root` meters out, until the tip is where Boeing has it."""
    wide = (true_tip - root) / (tip - root)
    return [part(project, "Models/winglets.ac", skin, only=only, scale=(1, wide, 1), at=(0, side * root * (1 - wide), 0)) for only, side in ((left, 1), (right, -1))]


RECIPES = {
    "A318-100": shorter(318, "CFM56", 3.73, fence=True),
    "A319-100": shorter(319, "CFM56", 2.13),
    "A320-200": a320("CFM56"),
    "A320neo": a320("CFMLEAP1A"),
    "A321-200": shorter(321, "CFM56", -2.67),
    "A321neo": shorter(321, "CFMLEAP1A", -2.67),
    "A220-100": [part("a220", "Models/CS100.ac", {"cs100": "a220-100"}, skip=r"^standard1$|^box|Circle")],
    # Longer by 1.98 m in front of the wing and 1.68 m behind it, by Airbus' drawings of both.
    "A220-300": [part("a220", "Models/CS100.ac", {"cs100": "a220-100"}, skip=r"^standard1$|^box|Circle", cuts=((9.98, 1.98, "nose"), (-6.2, 1.68, "tail")))],
    "A330-200": a330("a332", 200),
    "A330-300": a330("a333", 300),
    "A330-900": a330neo(),
    "A340-300": [
        part("a343", "Models/A340-313X.ac", {"House": "a340"}, skip=r"^Mesh|^Group|^Object01|^Plane|^Color|_Black_|_Gainsbo|humo|mitad|^fuselage\.016$"),
        *[part("a343", "Models/Engines/a343.nacelle.ac", {"House": "a340"}, at=at, turn=-90, skip="Int$") for at in ((2.5, 19.6, -1.3), (9.1, 9.37, -2.5), (9.1, -9.37, -2.5), (2.5, -19.6, -1.3))],
    ],
    "A350-900": [part("a350", "Models/A350XWB-900.ac", {"a350xwb": "a350"}, skip=A350_SKIP)],
    # Airbus put six frames in front of the wing and five behind it. A frame is 63.5 cm, as the windows are.
    "A350-1000": [part("a350", "Models/A350XWB-900.ac", {"a350xwb": "a350"}, skip=A350_SKIP, cuts=((-13.6, 3.81, "nose"), (-46.2, 3.175, "tail")))],
    "A380-800": [part("a380", "Models/a380.ac", {"F-WWDD": "a380"}, skip=r"^Box01|bathtub|extras|static_disc"), part("a380", "Models/trent900.ac", {"F-WWDD": "a380"}, skip=r"shadow|Stage|Comp|Turbine|cascade|^poly$")],
    "717-200": [part("717", "Models/717-200.ac", {"TRS": "717"})],
    # The open model of the 737-700 is 1.2 m too long. Boeing's figures: 3.00 m shorter in front of the wing
    # than the 737-800, and 2.84 m behind it.
    "737-700": [
        part("ng", "Models/737-800.ac", {"*": "737-800"}, skip="front_0", cuts=((9.6, -3.0, "nose"), (-5.6, -2.84, "tail"))),
        *ng(800, 2.84)[1:],
    ],
    "737-800": ng(800, 0),
    "737-900": ng(900, -1.53),
    # Boeing's own figures: the MAX 8 is 1.37 m shorter in front of the wing, and 1.27 m behind it.
    "737 MAX 8": [part("max", "Models/737-9.ac", {"737-9": "max", "CFM-LEAP": "max-engine"}, skip="cover(arm)|boxL|boxR|whisk", cuts=((9.2, -1.37, "nose"), (-6.9, -1.27, "tail")))],
    "737 MAX 9": [part("max", "Models/737-9.ac", {"737-9": "max", "CFM-LEAP": "max-engine"}, skip="cover(arm)|boxL|boxR|whisk")],
    "747-400": [
        part("744", "Models/747-400_fuselage.ac", {"BOE": "747-400"}),
        part("744", "Models/747-400_wings.ac", {"BOE": "747-400"}),
        *[part("744", "Models/GE_CF6-80C2B1F.ac", {"BOE": "747-400"}, at=at) for at in ((-4.83, 21.23, -1.99), (2.67, 13.46, -2.6), (2.67, -13.46, -2.6), (-4.83, -21.23, -1.99))],
    ],
    "747-8I": [part("748", "Models/747-8i.ac", {"fuselage": "747-8", "turbofan": "747-8-engine"}, skip=r"\.in$|fuselage_in|carpet|^line$|Plane|cockpitshell_0_1_1")],
    "757-200": b757(200),
    "757-300": b757(300),
    "767-300ER": b767(tips=True),
    # Boeing: 3.35 m longer in front of the wing, 3.07 m behind it, and the same wing with tips swept back in
    # place of winglets. The tips are built from the edges in Boeing's drawing (distance from the middle, and how
    # far the front and rear edges are behind the front edge at 23 m).
    "767-400ER": [
        *b767(cuts=((13.6, 3.353, "nose"), (-8.6, 3.073, "tail"))),
        {"raked": [(24.0, 0.71, 2.96), (25.0, 2.23, 3.64), (25.7, 3.31, 4.12), (25.96, 3.71, 4.29)]},
    ],
    "777-200ER": b777("200ER", "777-200"),
    "777-200LR": b777("200LR", "777-200LR"),
    "777-300ER": b777("300ER", "777-300"),
    "787-8": b787(8),
    "787-9": b787(9),
    "787-10": b787(10),
    "ATR 72-600": [part("atr", "Models/P-72.ac", {"ATR72-pax": "atr"}, skip=r"^box$|^cylinder$")],
}


# What belongs together, for fitting to the makers' drawings and for painting.
GROUPS = [
    ("glass", r"^(?!.*(frame|shell)).*(window(?!s?\.?frame)|wind(sh(ield|eild)|screen)|glass|hublot)|^cockpitshell_0_0$"),
    ("winglet", r"winglet|winglts|sharklet|wingtipfence"),
    ("hstab", r"h.?stab|elev|^stabilizer|^tips$|^leading$|h?stab\.lead|^[lr]stab|horzstab|eltab|^stabfairing"),
    ("fin", r"^tail$|v.?stab|rudder|^fin$|vertstab"),
    ("engine", r"^eng(?!.*(door|mount))|\beng|^n[12]\.|nacelle|turbofan|moteur|engchrome|reverser|cowl|^fan|fan\d?$|^rr\.|intake|inlet|nozzle|^nosecone\.|cone_eng|blades|corpo|^pin_|^core|cylinternal|ldiskfan|rdiskfan|middlefan|orelinhas|pylon(?!s)|tailpipe|naca|enge$|cone$|prop\d|overlay\.engine|no2(eng|rev)|reverserib|^bypass|^rim$|^reverse$|ductinner"),
    ("wing", r"wing(?!root|box|fair)|slat|flap|ail|spoil|speedbrake|^sb\d|fairing[LR_]?\d|^fairing\d|ftf|leading|slot|krueger|^i?ble|^oble|cover\.[LR]|panel|le?inb"),
]
GROUPS = [(name, re.compile(pattern, re.I)) for name, pattern in GROUPS]


def group_of(name, engine_file=False):
    if name.lower() == "nosecone":
        return "body"
    if engine_file:
        return "engine"
    return next((group for group, pattern in GROUPS if pattern.search(name)), "body")
