/** What the screens in the cabin and the cockpit show. Drawn, not taken from any real system. */
import { CanvasTexture, SRGBColorSpace } from 'three';

export interface Facts {
  from: string;
  to: string;
  fromCity: string;
  toCity: string;
  share: number;
  leftKm: number;
  /** In seconds. */
  left: number | undefined;
  paused: boolean;
  altitude: number;
  speed: number;
  heading: number;
  pitch: number;
  roll: number;
  climb: number;
  accent: string;
  /** Where the sun stands, in degrees: above the horizon, and from north by east. Not known in a cabin on the ground. */
  sun?: { height: number; direction: number };
}

type Pen = CanvasRenderingContext2D;
const FONT = '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
const MONO = '"B612 Mono", ui-monospace, monospace';

export class Display {
  readonly texture: CanvasTexture;
  private readonly pen: Pen;
  constructor(
    readonly width: number,
    readonly height: number,
    private readonly paint: (pen: Pen, facts: Facts, width: number, height: number) => void,
  ) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    this.pen = canvas.getContext('2d') as Pen;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    // As models in this format expect.
    this.texture.flipY = false;
  }
  draw(facts: Facts) {
    this.pen.save();
    this.paint(this.pen, facts, this.width, this.height);
    this.pen.restore();
    this.texture.needsUpdate = true;
  }
}

const say = (pen: Pen, text: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'left', font = FONT, weight = 500) => {
  pen.font = `${weight} ${size}px ${font}`;
  pen.fillStyle = color;
  pen.textAlign = align;
  pen.fillText(text, x, y);
};

const time = (seconds: number) => {
  const all = Math.max(0, Math.ceil(seconds));
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};

/** The screen in front of every passenger: where the flight is, and how much focus time is left. */
export const seatScreen = () =>
  new Display(640, 384, (pen, f, w, h) => {
    const sky = pen.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0a1a33');
    sky.addColorStop(1, '#143a63');
    pen.fillStyle = sky;
    pen.fillRect(0, 0, w, h);
    say(pen, f.from, 44, 78, 46, '#fff', 'left', MONO);
    say(pen, f.to, w - 44, 78, 46, '#fff', 'right', MONO);
    say(pen, f.fromCity, 44, 106, 19, '#a9c2de');
    say(pen, f.toCity, w - 44, 106, 19, '#a9c2de', 'right');
    const [a, b, c] = [{ x: 60, y: 212 }, { x: w / 2, y: 108 }, { x: w - 60, y: 212 }];
    pen.lineWidth = 3;
    pen.strokeStyle = 'rgba(255,255,255,.28)';
    pen.beginPath();
    pen.moveTo(a.x, a.y);
    pen.quadraticCurveTo(b.x, b.y, c.x, c.y);
    pen.stroke();
    const t = Math.max(0.001, Math.min(1, f.share));
    const at = (k: number) => ({ x: (1 - k) ** 2 * a.x + 2 * k * (1 - k) * b.x + k * k * c.x, y: (1 - k) ** 2 * a.y + 2 * k * (1 - k) * b.y + k * k * c.y });
    pen.strokeStyle = f.accent;
    pen.lineWidth = 5;
    pen.lineCap = 'round';
    pen.beginPath();
    pen.moveTo(a.x, a.y);
    for (let k = 0; k <= 40; k++) pen.lineTo(at((t * k) / 40).x, at((t * k) / 40).y);
    pen.stroke();
    const [here, next] = [at(t), at(Math.min(1, t + 0.01))];
    pen.save();
    pen.translate(here.x, here.y);
    pen.rotate(Math.atan2(next.y - here.y, next.x - here.x));
    pen.fillStyle = '#fff';
    pen.beginPath();
    for (const [x, y] of [[17, 0], [4, 4], [-4, 17], [-8, 17], [-4, 4], [-12, 3], [-16, 8], [-18, 8], [-16, 0], [-18, -8], [-16, -8], [-12, -3], [-4, -4], [-8, -17], [-4, -17], [4, -4]] as [number, number][]) pen.lineTo(x, y);
    pen.fill();
    pen.restore();
    say(pen, f.left === undefined ? 'In flight' : time(f.left), w / 2, 292, 62, '#fff', 'center', MONO, 400);
    if (f.left !== undefined) say(pen, f.paused ? 'On hold' : 'of focus to go', w / 2, 322, 20, '#a9c2de', 'center');
    say(pen, `${f.altitude.toLocaleString()} m`, 44, 356, 20, '#dce9f7');
    if (f.left !== undefined) say(pen, `${f.leftKm.toLocaleString()} km left`, w - 44, 356, 20, '#dce9f7', 'right');
  });

const black = (pen: Pen, w: number, h: number) => {
  pen.fillStyle = '#04070b';
  pen.fillRect(0, 0, w, h);
};
const GREEN = '#3ddc84';
const CYAN = '#4fd2ff';
const MAGENTA = '#ff7bf0';

/** Attitude, speed, altitude and heading. */
const primary = (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  const [cx, cy, r] = [w / 2, h * 0.47, Math.min(w, h) * 0.31];
  pen.save();
  pen.beginPath();
  pen.roundRect(cx - r, cy - r * 1.1, r * 2, r * 2.2, r * 0.35);
  pen.clip();
  pen.translate(cx, cy);
  pen.rotate((-f.roll * Math.PI) / 180);
  const step = r / 14;
  pen.translate(0, f.pitch * step);
  pen.fillStyle = '#2f7fd0';
  pen.fillRect(-w, -h * 2, w * 2, h * 2);
  pen.fillStyle = '#7a4a22';
  pen.fillRect(-w, 0, w * 2, h * 2);
  pen.strokeStyle = '#fff';
  pen.lineWidth = 2.5;
  pen.beginPath();
  pen.moveTo(-w, 0);
  pen.lineTo(w, 0);
  for (let p = -20; p <= 20; p += 5) {
    if (!p) continue;
    const half = p % 10 ? r * 0.18 : r * 0.36;
    pen.moveTo(-half, -p * step);
    pen.lineTo(half, -p * step);
  }
  pen.stroke();
  for (const p of [-20, -10, 10, 20]) say(pen, String(Math.abs(p)), r * 0.42, -p * step + 6, 17, '#fff', 'left', MONO);
  pen.restore();
  pen.strokeStyle = '#ffd23d';
  pen.lineWidth = 6;
  pen.beginPath();
  for (const s of [-1, 1]) {
    pen.moveTo(cx + s * r * 0.82, cy);
    pen.lineTo(cx + s * r * 0.4, cy);
    pen.lineTo(cx + s * r * 0.4, cy + r * 0.12);
  }
  pen.stroke();
  pen.fillStyle = '#ffd23d';
  pen.fillRect(cx - 4, cy - 4, 8, 8);
  const tape = (x: number, wide: number, value: number, by: number, gap: number, side: 1 | -1) => {
    pen.save();
    pen.beginPath();
    pen.rect(x, cy - r * 1.15, wide, r * 2.3);
    pen.clip();
    pen.fillStyle = '#1a222c';
    pen.fillRect(x, 0, wide, h);
    pen.strokeStyle = '#fff';
    pen.lineWidth = 2;
    for (let v = Math.floor(value / by - 6) * by; v < value + by * 7; v += by) {
      const y = cy - ((v - value) / by) * gap;
      pen.beginPath();
      pen.moveTo(side < 0 ? x + wide : x, y);
      pen.lineTo(side < 0 ? x + wide - 9 : x + 9, y);
      pen.stroke();
      if (v >= 0) say(pen, String(v), side < 0 ? x + wide - 14 : x + 14, y + 6, 17, '#fff', side < 0 ? 'right' : 'left', MONO);
    }
    pen.restore();
    pen.fillStyle = '#000';
    pen.strokeStyle = '#ffd23d';
    pen.lineWidth = 2.5;
    pen.fillRect(x - 2, cy - 17, wide + 4, 34);
    pen.strokeRect(x - 2, cy - 17, wide + 4, 34);
    say(pen, String(Math.round(value)), x + wide / 2, cy + 8, 22, GREEN, 'center', MONO);
  };
  tape(w * 0.03, w * 0.14, f.speed / 1.852, 20, 38, -1);
  tape(w * 0.81, w * 0.17, f.altitude / 0.3048, 200, 34, 1);
  pen.fillStyle = '#1a222c';
  pen.fillRect(w * 0.2, h * 0.88, w * 0.6, h * 0.09);
  for (let d = -30; d <= 30; d += 10) {
    const v = Math.round((f.heading + d) / 10) * 10;
    const x = cx + ((v - f.heading) / 30) * w * 0.28;
    if (Math.abs(x - cx) < w * 0.29) say(pen, String(((v % 360) + 360) % 360).padStart(3, '0'), x, h * 0.945, 17, '#fff', 'center', MONO);
  }
  pen.fillStyle = '#ffd23d';
  pen.fillRect(cx - 1.5, h * 0.865, 3, h * 0.05);
  ['SPEED', 'NAV', f.climb > 0.05 ? 'CLIMB' : f.climb < -0.05 ? 'DESCENT' : 'ALT'].forEach((word, i) => {
    say(pen, word, w * (0.2 + i * 0.3), h * 0.065, 20, GREEN, 'center', MONO);
  });
};

/** A compass rose with the route ahead. */
const navigation = (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  const [cx, cy, r] = [w / 2, h * 0.8, Math.min(w * 0.52, h * 0.62)];
  pen.strokeStyle = '#dfe7ef';
  pen.lineWidth = 2.5;
  pen.beginPath();
  pen.arc(cx, cy, r, -Math.PI * 0.86, -Math.PI * 0.14);
  pen.stroke();
  for (let d = 0; d < 360; d += 10) {
    const a = ((d - f.heading - 90) * Math.PI) / 180;
    if (Math.sin(a) > -0.42) continue;
    pen.beginPath();
    pen.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    pen.lineTo(cx + Math.cos(a) * (r - (d % 30 ? 8 : 15)), cy + Math.sin(a) * (r - (d % 30 ? 8 : 15)));
    pen.stroke();
    if (d % 30 === 0) say(pen, String(d / 10), cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30) + 6, 18, '#dfe7ef', 'center', MONO);
  }
  pen.setLineDash([5, 9]);
  pen.strokeStyle = '#51606f';
  for (const k of [0.33, 0.66]) {
    pen.beginPath();
    pen.arc(cx, cy, r * k, -Math.PI * 0.86, -Math.PI * 0.14);
    pen.stroke();
  }
  pen.setLineDash([]);
  pen.strokeStyle = GREEN;
  pen.lineWidth = 4;
  pen.beginPath();
  pen.moveTo(cx, cy);
  pen.lineTo(cx, cy - r * 0.94);
  pen.stroke();
  const far = Math.min(1, f.leftKm / 600);
  say(pen, f.to, cx + 14, cy - r * (0.16 + far * 0.7), 21, '#fff', 'left', MONO);
  pen.fillStyle = '#fff';
  pen.beginPath();
  pen.moveTo(cx, cy - r * (0.16 + far * 0.7) - 14);
  pen.lineTo(cx + 7, cy - r * (0.16 + far * 0.7) - 4);
  pen.lineTo(cx, cy - r * (0.16 + far * 0.7) + 6);
  pen.lineTo(cx - 7, cy - r * (0.16 + far * 0.7) - 4);
  pen.fill();
  pen.strokeStyle = '#ffd23d';
  pen.lineWidth = 5;
  pen.beginPath();
  pen.moveTo(cx, cy - 14);
  pen.lineTo(cx, cy + 20);
  pen.moveTo(cx - 18, cy);
  pen.lineTo(cx + 18, cy);
  pen.moveTo(cx - 8, cy + 16);
  pen.lineTo(cx + 8, cy + 16);
  pen.stroke();
  say(pen, `GS ${Math.round(f.speed / 1.852)}`, 18, 34, 20, GREEN, 'left', MONO);
  say(pen, `${f.to} ${Math.round(f.leftKm / 1.852)} NM`, w - 18, 34, 20, '#fff', 'right', MONO);
  if (f.left !== undefined) say(pen, time(f.left), w - 18, 60, 20, GREEN, 'right', MONO);
};

const engines = (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  const power = 0.62 + Math.max(0, f.climb) * 0.28 + Math.min(0, f.climb) * 0.3;
  const dial = (x: number, y: number, r: number, share: number, text: string) => {
    pen.lineWidth = 4;
    pen.strokeStyle = '#8b98a6';
    pen.beginPath();
    pen.arc(x, y, r, Math.PI * 0.8, Math.PI * 1.9);
    pen.stroke();
    const a = Math.PI * (0.8 + 1.1 * share);
    pen.strokeStyle = GREEN;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    pen.stroke();
    say(pen, text, x + r * 0.2, y + r * 0.55, r * 0.42, GREEN, 'left', MONO);
  };
  [0.28, 0.68].forEach((x, i) => {
    const v = power + Math.sin(performance.now() / 4000 + i) * 0.002;
    dial(w * x, h * 0.2, h * 0.13, v, (v * 105).toFixed(1));
    dial(w * x, h * 0.5, h * 0.12, v * 0.8, String(Math.round(320 + v * 480)));
    say(pen, (v * 101).toFixed(1), w * x, h * 0.72, 20, GREEN, 'center', MONO);
    say(pen, String(Math.round(v * 3400)), w * x, h * 0.8, 20, GREEN, 'center', MONO);
  });
  ['N1', 'EGT', 'N2', 'FF'].forEach((word, i) => {
    say(pen, word, w * 0.48, h * ([0.22, 0.52, 0.72, 0.8][i] ?? 0), 17, CYAN, 'center', MONO);
  });
  say(pen, 'SEAT BELTS', 16, h * 0.94, 17, GREEN, 'left', MONO);
};

const system = (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  say(pen, 'CRUISE', w / 2, 34, 22, '#fff', 'center', MONO);
  const rows: [string, string][] = [
    ['CAB ALT', `${Math.min(6000, Math.round(f.altitude * 0.18) * 3)} FT`],
    ['CAB TEMP', '22 °C'],
    ['OUTSIDE', `${Math.round(15 - f.altitude * 0.0065)} °C`],
  ];
  rows.forEach(([name, value], i) => {
    say(pen, name, 24, 90 + i * 46, 20, CYAN, 'left', MONO);
    say(pen, value, w - 24, 90 + i * 46, 20, GREEN, 'right', MONO);
  });
};

const computer = (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  say(pen, 'PROGRESS', w / 2, 34, 22, '#fff', 'center', MONO);
  const rows: [string, string][] = [
    [f.from, 'DEPARTED'], [f.to, f.left === undefined ? '--:--' : time(f.left)], ['TO GO', `${Math.round(f.leftKm / 1.852)} NM`], ['TRACK', `${Math.round(f.heading)}°`],
  ];
  rows.forEach(([name, value], i) => {
    say(pen, name, 20, 84 + i * 44, 20, CYAN, 'left', MONO);
    say(pen, value, w - 20, 84 + i * 44, 20, i === 1 ? MAGENTA : GREEN, 'right', MONO);
  });
};

const readout = (value: (f: Facts) => string) => (pen: Pen, f: Facts, w: number, h: number) => {
  black(pen, w, h);
  say(pen, value(f), w / 2, h * 0.76, h * 0.8, '#ffb347', 'center', MONO);
};

/** Named after the materials of the cockpit models. */
export const cockpitDisplays = (): Record<string, Display> => ({
  pfd: new Display(512, 512, primary),
  nav: new Display(512, 512, navigation),
  engine: new Display(512, 440, engines),
  system: new Display(384, 340, system),
  computer: new Display(384, 300, computer),
  readout0: new Display(152, 40, readout((f) => String(Math.round(f.speed / 1.852)))),
  readout1: new Display(152, 40, readout((f) => String(Math.round(f.heading)).padStart(3, '0'))),
  readout2: new Display(152, 40, readout((f) => String(Math.round(f.altitude / 30.48) * 100))),
  readout3: new Display(152, 40, readout((f) => (f.climb * 1800).toFixed(0))),
  readout4: new Display(152, 40, readout(() => '1013')),
});
