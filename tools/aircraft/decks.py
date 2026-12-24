"""Which open flight deck belongs to which types.

`eye`: the captain's, forward, left and up from the deck's own origin, in meters. Each project sets it for its
captain, except where `guess` is said: those were put above the captain's seat by hand.
`screens`: where AeroFlow's own displays go. (name of the surface in the source, what to show, shift). What to show
may be a list, from left to right, for a wide screen. A shift puts a copy forward, toward the middle and up of the original,
where the source has only a hole.
`drop`: what isn't part of the deck itself: the source's own instruments behind those screens, head-up displays,
and areas that only mark where one can click.
`shell`: walls and window frames, where the source has them in the file of the fuselage: (file, parts, shift forward
and up to the deck's origin, a plain color if the part shows its outside there, how far forward it begins).
"""

CLICK = r"hotspot|clickspot|touch|pick|collision|effet|effect|\.glow|glowing|shadow|hud|reflect|checklist"

DECKS = {
    "a320": dict(project="a320", root="Models/FlightDeck/a320.flightdeck.xml", eye=(-0.331, 0.45, 0.70), guess=True, screens=[
        (r":pfd[12]\.screen", "pfd"), (r":ND(_R)?\.screen", "nav"), (r":uecam\.screen$", "engine"), (r":lecam\.screen", "system"), (r":mcdu[123]\.screen", "computer")], drop=r"uecam\.screen2"),
    "a330": dict(project="a333", root="Models/FlightDeck/a333.flightdeck.xml", eye=(-0.418, 0.525, 0.394), screens=[
        (r"pfd-3d:rect", "pfd"), (r"pfd-3d:rect", "nav", (0, 0.195, 0)), (r"eicas:poly000002", "engine"), (r"EFIS3:EFIS\.screen", "system")], files=r"pfd-3d|eicas|EFIS3|terrain|/ND/|/PFD/|/EICAS/"),
    "a350": dict(project="a350", root="Models/A350XWB-900-flightdeck.xml", eye=(-3.2, 0.53, 2.33), guess=True, screens=[
        (r"flightdeck-screen:pfdScreen", "wide")], files=r"eicas|pfd-3d|ND_[LR]|flightdeck-screen"),
    "a380": dict(project="a380", root="Models/FlightDeck/flightdeck.xml", eye=(0.01, 0.54, 0.203), screens=[
        (r"pfd-3d:rect", "pfd"), (r"fd_panel:nd\.[lr]", "nav"), (r"fd_panel:ewd", "engine"), (r"fd_pedestal:sd$", "system"), (r"fd_pedestal:mfd\.[lr]", "computer")], files=r"pfd-3d"),
    "a220": dict(project="a220", root="Models/Cockpit/flightdeck.xml", eye=(-0.3, 0.5, 0.479), screens=[
        (r"pfd[LR]\.display", "pfd"), (r"mfdL\.display", ["engine", "nav"]), (r"mfdR\.display", ["nav", "system"])], files=r"/hud/|/mfdL/|/mfdR/|/pfd"),
    "atr": dict(project="atr", root="Models/FlightDeck/flightdeck.xml", eye=(10.45, 0.45, 1.15), guess=True, screens=[(r"fmcScreen", "computer")], drop=r":pilots$"),
    "717": dict(project="717", root="Models/Flightdeck/flightdeck.xml", eye=(1.0, 0.5, 1.35), guess=True, screens=[
        (r"PFD:Off", "pfd"), (r"MFD:Off", "nav"), (r"EICAS:Off", "engine")], files=r"/PFD/|/MFD/|/EICAS/|PFD\.ac|MFD\.ac|EICAS\.ac"),
    "737": dict(project="ng", root="Models/cockpit.xml", eye=(17.18, 0.51, 1.28), screens=[
        (r"pfdScreen", "pfd"), (r"ndScreen[LR]", "nav"), (r"upperEICASScreen", "engine")]),
    "737max": dict(project="max", root="Models/Cockpit/cockpit.xml", eye=(-0.067, 0.51, 0.3), guess=True, screens=[
        (r"screen1\.full", ["system", "pfd"]), (r"screen4\.full", ["pfd", "system"]), (r"screen2\.full", ["nav", "engine"]), (r"screen3\.full", ["system", "nav"])], drop=r"screen\d\.[LR]"),
    "747": dict(project="744", root="Models/Cockpit/cockpit.xml", eye=(24.05, 0.55, 3.8), screens=[
        (r"ndScreen[LR]", "nav"), (r"ndScreen[LR]", "pfd", (0, -0.225, 0)), (r"Upper-EICAS-Screen", "engine"), (r"Lower-EICAS-Screen", "system")], shell=[("Models/747-400_fuselage.ac", r"^cockpitshell_0_1_1", (0, 0), None, 0)]),
    "7478": dict(project="748", root="Models/Cockpit/cockpit.xml", eye=(24.05, 0.55, 3.8), screens=[
        (r"PFD3d:Power\.off", "pfd"), (r"ND\.screen[LR]", "nav"), (r"eicas_eng:background", "engine")], files=r"PFD3d|eicas", shell=[("Models/747-8i.ac", r"^cockpitshell_0_1_1|^Plane\.001_0\.001", (-3.87, -0.126), None, 0)]),
    "757": dict(project="757", root="Models/Flightdeck/Flightdeck.xml", eye=(-2.096, 0.55, 1.56), screens=[
        (r"ND\.screen[LR]", "nav"), (r"eicas:EFIS\.screen", "engine"), (r"CDuscreen", "computer")]),
    "777": dict(project="777", folder="777-VMD", root="777-VMD/Models/Cockpit/flightdeck-300.xml", eye=(28.05, 0.53, 0.95), guess=True, screens=[
        (r"PFD_[LR]:EFIS\.screenfond", "pfd"), (r"UEICAS1:ND\.screen[LR]", "nav"), (r"UEICAS1:EFIS\.screen$", "engine"), (r"mfd1:MFD\.screen$", "system"), (r"boeing\d:CDuscreen$", "computer")], files=r"PFD_|UEICAS|mfd1|EFB|Hud", shell=[("777-VMD/Models/Liveries-300ER/777-300.ac", r"^Fuselage", (0, 0), (0.3, 0.29, 0.27), 27.3)]),
    "787": dict(project="787", root="Models/FlightDeck/b787.flightdeck.xml", eye=(22.87, 0.568, 2.206), screens=[
        (r"pfd2?:pfd", "pfd"), (r"eicas:box", "engine"), (r"mfd-nav:box", "nav")], files=r"pfd|mfd|eicas|/cdu|HUD",
        # The windshield belongs to the 787-9, whose deck sits 2.99 m forward and 0.09 m up in the source.
        shell=[("Models/787-9.ac", r"^fuselage$", (-2.99, -0.092), (0.3, 0.31, 0.33), 25.2)]),
}
