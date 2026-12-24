/**
 * What the surface of an aircraft is made of, worked out per pixel instead of stored in pictures: painted
 * sheets that are never quite flat, joints and rivets, bare metal at the leading edges and engine openings,
 * dark titanium at the exhausts, turning fans, windows that are lit at night, and grime along the airflow.
 * The same code runs in three.js (the library) and CesiumJS (in flight).
 */
import SPOTS from './spots.json';

export interface Spots {
  /** Opening, height, sideways, radius of the fan, where the cowl ends, 1 if a pipe comes out of it, and 1 if it has a fan. */
  engines: number[][];
  /** Of the right wing. The left one mirrors it. */
  tip: number[];
  tail: number[];
  /** From here to the coordinates of the whole model. */
  shift: number[];
  nose: number;
  top: number;
  belly: number;
  wide: number;
}
const all = SPOTS as Record<string, Spots>;
export const spotsOf = (model: string): Spots => all[model] ?? (all['a320neo'] as Spots);

/** Materials of the models, told apart by a trace of light too faint to see. See livery.ts. */
export const KINDS = ['hull', 'parts', 'fan', 'glass'] as const;
export const TRACE = 0.0005;

/** Four engines at most. A radius of 0 stands for none. */
export function engineOf(spots: Spots, index: number): [number, number, number, number] {
  const [lip = 0, y = 0, z = 0, radius = 0] = spots.engines[index] ?? [];
  return [lip, y, z, radius];
}

export const SKIN = /* glsl */ `
  float skinHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float skinNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skinHash(i), skinHash(i + vec2(1.0, 0.0)), f.x), mix(skinHash(i + vec2(0.0, 1.0)), skinHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /** 1 on a joint every 'every' meters. Fades out before it would flicker. */
  float skinJoint(float at, float every, float wide) {
    float far = abs(fract(at / every + 0.5) - 0.5) * every;
    float pixel = fwidth(at);
    return (1.0 - smoothstep(wide, wide + pixel * 1.4, far)) * (1.0 - smoothstep(wide * 3.0, wide * 14.0, pixel));
  }

  /** Light of a lamp on the surface around it. 'far' is the distance of the eye: from afar it has to be larger to be seen. */
  vec3 skinLamp(vec3 p, vec3 at, vec3 color, float lit, float far) {
    float size = 0.13 + far * 0.0010;
    float d = length(p - at) / size;
    return color * lit * (exp(-d * d) * 3.5 + exp(-d * 0.9) * 0.35);
  }

  struct Skin { vec3 color; vec3 normal; float rough; float metal; float open; vec3 glow; };

  /** Distance from the axis of the nearest engine in xy, how far behind its opening in z, its radius in w. */
  vec4 skinEngine(vec3 p, vec4 e0, vec4 e1, vec4 e2, vec4 e3) {
    vec4 best = vec4(1e3, 0.0, 1e3, 1.0);
    vec4 all_[4]; all_[0] = e0; all_[1] = e1; all_[2] = e2; all_[3] = e3;
    for (int i = 0; i < 4; i++) {
      vec4 e = all_[i];
      if (e.w <= 0.0) continue;
      vec2 off = p.yz - e.yz;
      float d = length(off);
      if (d < length(best.xy)) best = vec4(off, e.x - p.x, e.w);
    }
    return best;
  }

  /** p and n in meters and directions of the model: x forward, y up, z to the right. */
  Skin skinOf(int kind, vec3 p, vec3 n, vec3 paint, vec4 e0, vec4 e1, vec4 e2, vec4 e3, vec4 body, float spin, float night) {
    Skin s = Skin(paint, n, 0.3, 0.0, 1.0, vec3(0.0));
    vec4 engine = skinEngine(p, e0, e1, e2, e3);
    float axis = length(engine.xy);
    float r = engine.w;
    bool nacelle = kind != 0 && axis < r * 1.75 && engine.z > -0.4 && engine.z < r * 6.5;
    float bright = dot(paint, vec3(0.3, 0.6, 0.1));

    if (kind == 2 && engine.z > r * 1.7) {
      // The hot end: a plug and a pipe of dark titanium.
      s.color = mix(vec3(0.30, 0.27, 0.25), vec3(0.17, 0.15, 0.14), skinNoise(p.xy * 3.0));
      s.metal = 0.9; s.rough = 0.45;
      return s;
    }
    if (kind == 2) {
      // Blades of titanium, swept, around a spinner with its white spiral.
      float turn = atan(engine.x, engine.y);
      float out_ = clamp(axis / r, 0.0, 1.2);
      float blades = r > 1.2 ? 20.0 : 24.0;
      float sweep = turn + out_ * 0.85 + spin;
      float blade = fract(sweep * blades / 6.28318);
      float smear = smoothstep(0.02, 0.3, fwidth(sweep * blades / 6.28318));
      float face = mix(blade, 0.55, smear);
      if (out_ > 0.30) {
        s.color = mix(vec3(0.10, 0.11, 0.12), vec3(0.50, 0.52, 0.55), face * smoothstep(0.0, 0.12, face));
        s.normal = normalize(n + vec3(0.0, cos(turn), -sin(turn)) * (face - 0.5) * 0.7);
        s.rough = 0.34; s.metal = 0.9; s.open = 0.35 + 0.5 * out_;
      } else {
        float spiral = abs(fract((turn + spin) / 6.28318 - out_ * 3.2) - 0.5);
        s.color = mix(vec3(0.045), vec3(0.85), 1.0 - smoothstep(0.035, 0.06, spiral + smoothstep(0.24, 0.29, out_)));
        s.rough = 0.32; s.metal = 0.1;
      }
      return s;
    }
    if (kind == 3) {
      // Behind some windows the blind is half down, and no two look quite alike.
      float behind = skinHash(floor(vec2(p.x / 0.52, sign(p.z) * 3.0)));
      s.color = mix(vec3(0.010, 0.014, 0.020), vec3(0.10, 0.10, 0.105), step(0.72, behind) * 0.8 + behind * 0.12); s.rough = 0.05; s.metal = 0.0;
      // Lit cabins, and a cockpit that is kept dark.
      float seats = step(p.x, body.z - 7.0);
      s.glow = mix(vec3(1.0, 0.66, 0.36), vec3(0.95, 0.86, 0.72), behind) * night * mix(0.015, step(0.18, behind) * (0.30 + 0.60 * fract(behind * 7.3)), seats);
      return s;
    }

    // Windows are nearly black in the painting.
    float pane = kind == 0 ? 1.0 - smoothstep(0.05, 0.13, bright) : 0.0;
    // Navy stripes and tails are dark too, but they have a color.
    pane *= 1.0 - smoothstep(0.016, 0.028, paint.b - paint.r);
    pane *= step(abs(n.y), 0.75) * step(abs(p.y - body.x) , body.y * 0.75);

    // Rolled sheets sag a little between the frames, which is what bends the reflections of a real fuselage.
    float round_ = atan(p.y - body.x, abs(p.z)) * body.y;
    vec2 sheet = kind == 0 ? vec2(p.x, round_) : (abs(n.y) > 0.5 ? p.xz : p.xy);
    vec2 soft = 1.0 - smoothstep(vec2(0.12), vec2(0.5), fwidth(sheet));
    float sag = soft.x * soft.y;
    vec2 wave = vec2(sin(sheet.x * 11.85), sin(sheet.y * 13.1)) * 0.012 + (vec2(skinNoise(sheet * 1.7), skinNoise(sheet * 1.7 + 31.0)) - 0.5) * 0.030;
    vec3 along = vec3(1.0, 0.0, 0.0);
    vec3 across = normalize(cross(n, along) + 1e-5);
    s.normal = normalize(n + (along * wave.x + across * wave.y) * sag * (kind == 0 ? 1.0 : 0.6));

    // Joints between the sheets, and rows of rivets beside them.
    float joint = 0.0;
    if (kind == 0) {
      joint = max(skinJoint(p.x + 0.6, 5.35, 0.008), skinJoint(round_ + 0.35, body.y * 0.82, 0.007) * step(-0.6, sin(p.x * 0.6)));
      float row = smoothstep(0.075, 0.055, abs(fract((p.x + 0.6) / 5.35 + 0.5) - 0.5) * 5.35);
      float rivet = 1.0 - smoothstep(0.006, 0.011, length(vec2(abs(fract((p.x + 0.6) / 5.35 + 0.5) - 0.5) * 5.35 - 0.04, (fract(round_ / 0.06) - 0.5) * 0.06)));
      joint = max(joint, row * rivet * 0.5 * (1.0 - smoothstep(0.004, 0.012, fwidth(round_))));
    } else if (!nacelle) {
      vec2 grid = abs(n.y) > 0.5 ? vec2(p.x + abs(p.z) * 0.52, p.z) : vec2(p.x + p.y * 0.8, p.y);
      joint = max(skinJoint(grid.x, 1.9, 0.007), skinJoint(grid.y, 2.6, 0.007));
    } else joint = max(skinJoint(engine.z - r * 1.35, r * 2.2, 0.010), 0.0);
    s.color *= 1.0 - 0.15 * joint;
    s.rough += 0.25 * joint;

    // Air drags dirt and oil backwards.
    float streak = skinNoise(vec2(p.x * 0.22, (kind == 0 ? round_ : p.z) * 5.5)) * skinNoise(vec2(p.x * 0.9, p.z * 1.3 + p.y * 2.0));
    float low = kind == 0 ? smoothstep(0.15, 0.95, -n.y) : 0.1;
    s.color *= 1.0 - streak * (0.03 + 0.10 * low);
    s.rough += (streak - 0.2) * 0.10 + (skinNoise(sheet * 0.9) - 0.5) * 0.07;

    if (kind == 1) {
      s.rough += 0.06;
      if (nacelle) {
        float inside = dot(normalize(vec2(engine.x, engine.y) + 1e-4), n.yz);
        // The polished ring around the opening.
        float lip = 1.0 - smoothstep(r * 0.20, r * 0.24, engine.z);
        s.color = mix(s.color, vec3(0.88, 0.89, 0.91), lip);
        s.metal = mix(s.metal, 1.0, lip); s.rough = mix(s.rough, 0.13, lip);
        if (inside < -0.2 && engine.z > r * 0.22 && axis < r * 1.2 && engine.z < r * 1.1) {
          s.color = vec3(0.20, 0.21, 0.22) * (0.8 + 0.2 * skinNoise(p.xy * 40.0)); s.rough = 0.65; s.metal = 0.2; s.open = 0.45;
        }
        // The open model of the 777 has stains here. Paint is never a dark gray without any color.
        float strong = max(max(paint.r, paint.g), paint.b) - min(min(paint.r, paint.g), paint.b);
        float stain = max(step(0.0, inside), step(r * 1.1, engine.z)) * (1.0 - smoothstep(0.42, 0.60, bright)) * (1.0 - smoothstep(0.02, 0.05, strong)) * (1.0 - lip) * (1.0 - smoothstep(r * 3.0, r * 3.3, engine.z));
        s.color = mix(s.color, vec3(0.80, 0.81, 0.82), stain);
        // Hot parts at the back.
        float hot = smoothstep(r * 3.3, r * 3.6, engine.z) * (1.0 - smoothstep(r * 0.72, r * 0.86, axis));
        s.color = mix(s.color, mix(vec3(0.36, 0.33, 0.31), vec3(0.20, 0.17, 0.16), skinNoise(p.xy * 3.0)), hot);
        s.metal = mix(s.metal, 0.95, hot); s.rough = mix(s.rough, 0.42, hot);
      } else {
        // Slats and the front of the tail stay unpainted: rain and ice would strip them.
        float edge = smoothstep(0.42, 0.62, n.x) * smoothstep(0.32, 0.5, bright) * step(body.y * 1.05, length(vec2(p.y - body.x, p.z)));
        s.color = mix(s.color, vec3(0.80, 0.82, 0.84), edge);
        s.metal = mix(s.metal, 0.96, edge); s.rough = mix(s.rough, 0.24, edge);
      }
    }
    if (pane > 0.5) {
      s.color = vec3(0.012, 0.016, 0.022); s.rough = 0.06; s.metal = 0.0; s.normal = n;
      float lamp = step(0.22, skinHash(floor(vec2(p.x / 0.55, sign(p.z)))));
      // Some passengers read, others sleep.
      s.glow = mix(vec3(1.0, 0.66, 0.36), vec3(0.95, 0.86, 0.72), skinHash(floor(vec2(p.x / 0.55, 7.0 + sign(p.z))))) * night * lamp * (0.35 + 0.65 * skinHash(floor(vec2(p.x / 0.55, 3.0 + sign(p.z)))));
    }
    // Little sky reaches the roots of wings and the belly between them.
    float root = kind == 0 ? smoothstep(-0.2, -0.9, n.y) * (1.0 - smoothstep(4.0, 12.0, abs(p.x))) : 0.0;
    s.open = min(s.open, 1.0 - 0.35 * root);
    s.rough = clamp(s.rough, 0.05, 0.9);
    return s;
  }
`;
/** Middle and radius of the fuselage, and where its nose is. */
export const bodyOf = ({ top, belly, wide, nose }: Spots): [number, number, number, number] => [(top + belly) / 2, Math.max(wide, (top - belly) / 2), nose, 0];

export interface Lamp {
  at: [number, number, number];
  color: string;
  /** Meters across, as seen from nearby. */
  size: number;
  /** On at this moment, in seconds. */
  lit: (t: number) => number;
}
const always = () => 1;
const flash = (every: number, long: number, late = 0) => (t: number) => ((t + late) % every < long ? 1 : 0);

/** Red on the left, green on the right and white behind, as the rules ask, and what flashes. */
export function lampsOf({ tip, tail, nose, top, belly, shift }: Spots): Lamp[] {
  const [x = 0, y = 0, z = 0] = tip;
  const double = (t: number) => Math.max(flash(1.4, 0.06)(t), flash(1.4, 0.06, -0.16)(t + 1.4));
  const middle = (nose + (tail[0] ?? 0)) / 2 + 2;
  const [sx = 0, sy = 0, sz = 0] = shift;
  const lamps: Lamp[] = [
    { at: [x + 0.5, y, -z], color: '#ff2a1c', size: 1.3, lit: always },
    { at: [x + 0.5, y, z], color: '#22ff66', size: 1.3, lit: always },
    { at: [(tail[0] ?? 0) - 0.05, tail[1] ?? 0, 0], color: '#ffffff', size: 1.1, lit: always },
    { at: [x + 0.2, y, -z], color: '#eaf3ff', size: 4.5, lit: double },
    { at: [x + 0.2, y, z], color: '#eaf3ff', size: 4.5, lit: double },
    { at: [middle, top + 0.15, 0], color: '#ff2415', size: 2.4, lit: flash(1.1, 0.13, 0.5) },
    { at: [middle, belly - 0.15, 0], color: '#ff2415', size: 2.4, lit: flash(1.1, 0.13, 0.5) },
  ];
  return lamps.map((lamp) => ({ ...lamp, at: [lamp.at[0] + sx, lamp.at[1] + sy, lamp.at[2] + sz] }));
}
