"""Official drawings to plain line segments, saved as .npy per drawing."""
import json, math, glob, os
import numpy as np
from scipy.interpolate import BSpline
def arc(c, r, a, b, n=None):
    if b <= a: b += 2*math.pi
    n = n or max(3, int((b-a)/0.15))
    t = np.linspace(a, b, n); return np.c_[c[0]+r*np.cos(t), c[1]+r*np.sin(t)]
def bulge(p, q, k):
    p, q = np.array(p), np.array(q)
    if abs(k) < 1e-6: return [p, q]
    a = 4*math.atan(k); d = q-p; L = np.hypot(*d)
    if L < 1e-9: return [p, q]
    r = L/2/math.sin(a/2); m = (p+q)/2; n = np.array([-d[1], d[0]])/L; c = m + n*(r*math.cos(a/2))
    s = math.atan2(*(p-c)[::-1]); ts = np.linspace(0, a, max(3, int(abs(a)/0.2)))
    return [c+abs(r)*np.array([math.cos(s+t), math.sin(s+t)]) for t in ts]
P = lambda v: (v['x'], v['y'])
def lines(ents, blocks, M, depth=0):
    out = []
    def add(pts):
        pts = np.asarray(pts, float)
        if len(pts) < 2: return
        pts = pts @ M[:2, :2].T + M[:2, 2]
        out.append(np.c_[pts[:-1], pts[1:]])
    for e in ents:
        t = e['type']
        try:
            if t == 'LINE': add([P(e['startPoint']), P(e['endPoint'])])
            elif t in ('LWPOLYLINE', 'POLYLINE2D'):
                v = e['vertices']; closed = e.get('flag', 0) & (1 | 512)
                pts = []
                for i in range(len(v) - (0 if closed else 1)):
                    pts += bulge(P(v[i]), P(v[(i+1) % len(v)]), v[i].get('bulge', 0) or 0)
                add(pts)
            elif t == 'ARC': add(arc(P(e['center']), e['radius'], e['startAngle'], e['endAngle']) * np.array([-1 if (e.get('extrusionDirection') or {}).get('z', 1) < 0 else 1, 1]))
            elif t == 'CIRCLE': add(arc(P(e['center']), e['radius'], 0, 2*math.pi-1e-9, 40))
            elif t == 'ELLIPSE':
                m = np.array(P(e['majorAxisEndPoint'])); k = e['axisRatio']; n = np.array([-m[1], m[0]])*k
                a, b = e['startAngle'], e['endAngle']; b = b if b > a else b+2*math.pi
                s = np.linspace(a, b, 24); add(np.array(P(e['center']))+np.outer(np.cos(s), m)+np.outer(np.sin(s), n))
            elif t == 'SPLINE':
                c = np.array([P(q) for q in e.get('controlPoints') or []])
                if len(c) > 1:
                    k = e.get('degree', 3); kn = np.array(e['knots'], float)
                    if len(kn) == len(c)+k+1:
                        s = np.linspace(kn[k], kn[-k-1], max(8, len(c)*3)); add(BSpline(kn, c, k)(s))
                    else: add(c)
                elif e.get('fitPoints'): add([P(q) for q in e['fitPoints']])
            elif t == 'INSERT' and depth < 6:
                b = blocks.get(e['name']) or next((v for n, v in blocks.items() if n.lower() == e['name'].lower()), None)
                if not b: continue
                r = e.get('rotation', 0) or 0; sx, sy = e.get('xScale', 1) or 1, e.get('yScale', 1) or 1
                base = b.get('base') or {'x': 0, 'y': 0}; ip = P(e['insertionPoint'])
                R = np.array([[math.cos(r)*sx, -math.sin(r)*sy], [math.sin(r)*sx, math.cos(r)*sy]])
                T = np.eye(3); T[:2, :2] = R; T[:2, 2] = np.array(ip)-R@np.array(P(base))
                out.extend(lines(b['entities'], blocks, M@T, depth+1))
        except (KeyError, TypeError, IndexError, ValueError): pass
    return out
if __name__ == '__main__':
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from matplotlib.collections import LineCollection
    os.makedirs('drawings/flat', exist_ok=True); done = {}
    for f in sorted(glob.glob('drawings/json/*.json')):
        d = json.load(open(f, encoding='utf8')); L = lines(d['entities'], d['blocks'], np.eye(3)); done[os.path.basename(f)[:-5]] = np.concatenate(L)
    import ezdxf; from ezdxf.path import make_path
    from ezdxf.disassemble import recursive_decompose
    for f in glob.glob('drawings/x/*/*.dxf'):
        out = []
        for e in recursive_decompose(ezdxf.readfile(f).modelspace()):
            if e.dxftype() in ('TEXT', 'MTEXT', 'POINT', 'DIMENSION', 'HATCH'): continue
            try: p = np.array([(v.x, v.y) for v in make_path(e).flattening(0.5)])
            except Exception: continue
            if len(p) > 1: out.append(np.c_[p[:-1], p[1:]])
        done[f.replace('\\', '/').split('/')[-2]] = np.concatenate(out)
    n = len(done); fig, ax = plt.subplots(math.ceil(n/6), 6, figsize=(24, 3.3*math.ceil(n/6))); ax = ax.ravel()
    for a in ax: a.axis('off')
    for a, (k, v) in zip(ax, sorted(done.items())):
        np.save(f'drawings/flat/{k}.npy', v); a.add_collection(LineCollection(v.reshape(-1, 2, 2), linewidths=0.35, colors='k'))
        x, y = v[:, ::2].ravel(), v[:, 1::2].ravel(); lo = np.percentile(x, [.2, 99.8]); hi = np.percentile(y, [.2, 99.8])
        a.set_xlim(*lo); a.set_ylim(*hi); a.set_aspect('equal'); a.set_title(f"{k[:26]} {x.max()-x.min():.0f}x{y.max()-y.min():.0f}", fontsize=8)
    plt.tight_layout(); plt.savefig('look/drawings.png', dpi=82)
