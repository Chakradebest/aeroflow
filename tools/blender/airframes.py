"""Dimensions of every aircraft type, in meters, as the manufacturers publish them.

Lengths, spans and heights are published figures. Chords, the place of the wing and the shape of nose
and tail are estimated from drawings, so every model counts as APPROXIMATE.

length, span, height (to the top of the fin), width and depth of the fuselage, wing area, sweep of the
wing at a quarter of its chord (degrees), tip shape, engines as (count, diameter of the nacelle).
"""

F = dict  # Reads better below.

AIRFRAMES = {
    "A220-100": F(l=35.0, b=35.1, h=11.5, w=3.5, d=3.7, s=112, q=25, tip="blend", e=(2, 2.25)),
    "A220-300": F(l=38.7, b=35.1, h=11.5, w=3.5, d=3.7, s=112, q=25, tip="blend", e=(2, 2.25)),
    "A318-100": F(l=31.44, b=34.1, h=12.51, w=3.95, d=4.14, s=122.6, q=25, tip="fence", e=(2, 2.2)),
    "A319-100": F(l=33.84, b=35.8, h=11.76, w=3.95, d=4.14, s=122.6, q=25, tip="blend", e=(2, 2.2)),
    "A320-200": F(l=37.57, b=35.8, h=11.76, w=3.95, d=4.14, s=122.6, q=25, tip="blend", e=(2, 2.2)),
    "A321-200": F(l=44.51, b=35.8, h=11.76, w=3.95, d=4.14, s=128, q=25, tip="blend", e=(2, 2.2)),
    "A320neo": F(l=37.57, b=35.8, h=11.76, w=3.95, d=4.14, s=122.6, q=25, tip="blend", e=(2, 2.55)),
    "A321neo": F(l=44.51, b=35.8, h=11.76, w=3.95, d=4.14, s=128, q=25, tip="blend", e=(2, 2.55)),
    "A330-200": F(l=58.82, b=60.3, h=17.39, w=5.64, d=5.64, s=361.6, q=30, tip="canted", e=(2, 3.15)),
    "A330-300": F(l=63.67, b=60.3, h=16.79, w=5.64, d=5.64, s=361.6, q=30, tip="canted", e=(2, 3.15)),
    "A330-900": F(l=63.66, b=64.0, h=16.79, w=5.64, d=5.64, s=370, q=30, tip="curved", e=(2, 3.6)),
    "A340-300": F(l=63.69, b=60.3, h=16.99, w=5.64, d=5.64, s=361.6, q=30, tip="canted", e=(4, 2.35)),
    "A350-900": F(l=66.8, b=64.75, h=17.05, w=5.96, d=6.09, s=442, q=31.9, tip="curved", e=(2, 3.75), flex=1.8, mask=1),
    "A350-1000": F(l=73.79, b=64.75, h=17.08, w=5.96, d=6.09, s=464, q=31.9, tip="curved", e=(2, 3.75), flex=1.8, mask=1),
    "A380-800": F(l=72.72, b=79.75, h=24.09, w=7.14, d=8.41, s=845, q=33.5, tip="fence", e=(4, 3.6), decks=2),
    "717-200": F(l=37.8, b=28.47, h=8.92, w=3.34, d=3.6, s=93, q=24.5, tip="none", e=(2, 1.75), rear=1, ttail=1),
    "737-700": F(l=33.6, b=35.8, h=12.5, w=3.76, d=4.01, s=124.6, q=25, tip="blend", e=(2, 2.05), flat=1),
    "737-800": F(l=39.5, b=35.8, h=12.5, w=3.76, d=4.01, s=124.6, q=25, tip="blend", e=(2, 2.05), flat=1),
    "737-900": F(l=42.1, b=35.8, h=12.5, w=3.76, d=4.01, s=124.6, q=25, tip="blend", e=(2, 2.05), flat=1),
    "737 MAX 8": F(l=39.52, b=35.9, h=12.3, w=3.76, d=4.01, s=127, q=25, tip="split", e=(2, 2.3), flat=1, chevron=1),
    "737 MAX 9": F(l=42.16, b=35.9, h=12.3, w=3.76, d=4.01, s=127, q=25, tip="split", e=(2, 2.3), flat=1, chevron=1),
    "747-400": F(l=70.66, b=64.4, h=19.4, w=6.5, d=6.6, s=541, q=37.5, tip="canted", e=(4, 3.0), hump=0.27),
    "747-8I": F(l=76.3, b=68.4, h=19.4, w=6.5, d=6.6, s=554, q=37.5, tip="raked", e=(4, 3.25), hump=0.33, chevron=1),
    "757-200": F(l=47.32, b=38.05, h=13.6, w=3.76, d=4.01, s=185, q=25, tip="blend", e=(2, 2.6), leg=0.65),
    "757-300": F(l=54.43, b=38.05, h=13.6, w=3.76, d=4.01, s=185, q=25, tip="blend", e=(2, 2.6), leg=0.65),
    "767-300ER": F(l=54.94, b=50.9, h=15.85, w=5.03, d=5.41, s=283, q=31.5, tip="blend", e=(2, 2.9)),
    "767-400ER": F(l=61.37, b=51.92, h=16.8, w=5.03, d=5.41, s=290, q=31.5, tip="raked", e=(2, 2.9)),
    "777-200ER": F(l=63.73, b=60.93, h=18.5, w=6.2, d=6.2, s=427.8, q=31.6, tip="none", e=(2, 3.8)),
    "777-200LR": F(l=63.73, b=64.8, h=18.6, w=6.2, d=6.2, s=436.8, q=31.6, tip="raked", e=(2, 4.0)),
    "777-300ER": F(l=73.86, b=64.8, h=18.5, w=6.2, d=6.2, s=436.8, q=31.6, tip="raked", e=(2, 4.0)),
    "787-8": F(l=56.72, b=60.12, h=16.92, w=5.77, d=5.94, s=377, q=32.2, tip="raked", e=(2, 3.6), flex=3.0, chevron=1, big=1),
    "787-9": F(l=62.81, b=60.12, h=17.02, w=5.77, d=5.94, s=377, q=32.2, tip="raked", e=(2, 3.6), flex=3.0, chevron=1, big=1),
    "787-10": F(l=68.28, b=60.12, h=17.02, w=5.77, d=5.94, s=377, q=32.2, tip="raked", e=(2, 3.6), flex=2.8, chevron=1, big=1),
    "ATR 72-600": F(l=27.17, b=27.05, h=7.65, w=2.87, d=2.8, s=61, q=2, tip="none", e=(2, 1.15), prop=3.93, high=1, ttail=1),
}

# Types that look the same from outside share a model.
SAME = {
    "A321-100": "A321-200",
    "A321XLR": "A321neo",
    "A350-900ULR": "A350-900",
    "737-900ER": "737-900",
}


def file_name(variant: str) -> str:
    return variant.lower().replace(" ", "-")
