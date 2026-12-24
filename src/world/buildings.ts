/** Buildings around the place being looked at. They come and go in squares of about 2 km. */
import {
  BoundingSphere,
  Color,
  Cartesian3,
  ComponentDatatype,
  Geometry,
  GeometryAttribute,
  GeometryInstance,
  Material,
  MaterialAppearance,
  Primitive,
  PrimitiveType,
  Sampler,
  type Scene,
  ShadowMode,
  Texture,
  TextureMagnificationFilter,
  TextureMinificationFilter,
  Transforms,
} from './cesium';
import type { Tone } from '../ipc';
import { work } from './pool';
import { aerialAt } from './sources';
import { around, fromTile, keyOf, type Tile, toTile } from './tiles';
import { FINEST } from './vector';

const VERTEX = /* glsl */ `
  in vec3 position3DHigh;
  in vec3 position3DLow;
  in vec3 normal;
  in vec2 st;
  in vec3 tangent;
  in vec3 bitangent;
  in float batchId;
  out vec3 v_positionEC;
  out vec3 v_normalEC;
  out vec2 v_place;
  out vec2 v_seed;
  out vec2 v_photo;
  void main() {
    vec4 p = czm_computePosition();
    v_positionEC = (czm_modelViewRelativeToEye * p).xyz;
    v_normalEC = czm_normal * normal;
    v_place = st;
    v_seed = tangent.xy;
    v_photo = bitangent.xy;
    gl_Position = czm_modelViewProjectionRelativeToEye * p;
  }
`;

/** Outlines, heights and roof photos are real. Walls, windows and lamps are made up here. */
const FRAGMENT = /* glsl */ `
  in vec3 v_positionEC;
  in vec3 v_normalEC;
  in vec2 v_place;
  in vec2 v_seed;
  in vec2 v_photo;

  float noise(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    czm_materialInput input_;
    input_.st = v_photo;
    czm_material settings = czm_getMaterial(input_);
    float night = settings.shininess;
    float known = settings.alpha;
    vec3 photo = settings.diffuse;
    // The surroundings of the building, out of focus.
    vec3 around = settings.emission;

    vec3 normalEC = normalize(v_normalEC);
    vec3 upEC = normalize(czm_normal * vec3(0.0, 0.0, 1.0));
    float seed = v_seed.x;
    float tall = smoothstep(38.0, 80.0, v_seed.y);
    float sun = max(dot(normalEC, czm_lightDirectionEC), 0.0);
    float open = 0.5 + 0.5 * dot(normalEC, upEC);

    vec3 color;
    vec3 glow = vec3(0.0);
    if (v_place.y < -2.0) {
      // Low walls around the roof, lift housings and cooling units.
      vec3 made = mix(vec3(0.70, 0.69, 0.66), vec3(0.58, 0.60, 0.62), fract(seed * 9.0));
      made = mix(made, around * 1.5, known * 0.35);
      color = made * (vec3(1.0, 0.94, 0.82) * sun * 0.75 + vec3(0.66, 0.74, 0.86) * (0.42 + 0.30 * open));
    } else if (v_place.y < 0.0) {
      vec3 plain = mix(vec3(0.44, 0.33, 0.28), vec3(0.52, 0.51, 0.50), step(0.5, fract(seed * 5.0)));
      plain *= 0.92 + 0.16 * noise(floor(v_photo * 4000.0));
      // The photo has its own light. It only needs a little of ours.
      color = mix(plain, photo * 1.12, known);
      float flat_ = smoothstep(0.9, 1.0, dot(normalEC, upEC));
      color *= mix(1.0, 0.72 + 0.42 * sun, mix(1.0, 0.5, known * flat_));
    } else {
      // Five kinds of facade, by height and chance: brick, plaster, bands of glass, concrete frames, and all glass.
      float kind = fract(seed * 23.7);
      float curtain = tall * step(0.38, kind);
      float bands = (1.0 - curtain) * step(0.72, kind) * smoothstep(12.0, 20.0, v_seed.y);
      float flats = (1.0 - curtain) * (1.0 - bands) * step(kind, 0.30) * smoothstep(10.0, 16.0, v_seed.y);
      vec3 brick = mix(vec3(0.55, 0.33, 0.25), vec3(0.72, 0.55, 0.42), fract(seed * 7.0));
      vec3 plaster = mix(vec3(0.90, 0.85, 0.76), vec3(0.78, 0.70, 0.60), fract(seed * 13.0));
      vec3 wall = mix(brick, plaster, smoothstep(0.35, 0.5, seed));
      wall = mix(wall, mix(vec3(0.70, 0.68, 0.65), vec3(0.52, 0.50, 0.49), fract(seed * 17.0)), max(tall, bands) * 0.85);
      // Walls resemble what stands around them.
      float gray = dot(around, vec3(0.3, 0.6, 0.1));
      wall = mix(wall, wall * (around / max(gray, 0.05)), known * 0.3);
      // Calm colors, as seen through air.
      wall = mix(wall, vec3(dot(wall, vec3(0.3, 0.6, 0.1))) * vec3(1.04, 1.0, 0.94), 0.30);

      float floor_ = mix(3.2, 3.9, tall);
      vec2 cell = v_place / vec2(mix(mix(2.7, 1.5, tall), 5.4, flats), floor_);
      vec2 blur = fwidth(cell);
      float coarse = max(blur.x, blur.y);
      // Rows of windows melt together early, long before they would shimmer.
      float far = smoothstep(0.10, 0.62, coarse);
      vec2 at = fract(cell);
      vec2 inCell = abs(at - 0.5);
      vec2 size = mix(vec2(0.21, 0.29), vec2(0.40, 0.33), flats);
      size = mix(size, vec2(0.52, 0.27), bands);
      size = mix(size, vec2(0.465, 0.47), curtain);
      vec2 edge = smoothstep(size + blur * 0.6, size - blur * 0.6, inCell);
      float average = min(size.x, 0.5) * min(size.y, 0.5) * 4.0;
      float window_ = mix(edge.x * edge.y, average, far);

      // Shops and lobbies below, and a ledge above them.
      float street_ = 1.0 - smoothstep(4.0, 4.3, v_place.y);
      float shops = street_ * step(9.0, v_seed.y);
      float front = step(0.4, v_place.y) * step(v_place.y, 3.3) * smoothstep(0.02, 0.05, abs(fract(v_place.x / 5.5) - 0.5));
      window_ = mix(window_ * step(1.0, v_place.y), front, shops);
      float ledge = smoothstep(0.35, 0.15, abs(v_place.y - 4.2)) * step(9.0, v_seed.y);
      // A cornice at the top.
      ledge = max(ledge, smoothstep(1.1, 0.7, v_seed.y - v_place.y) * (1.0 - curtain));
      wall *= 1.0 + 0.16 * ledge;
      window_ *= 1.0 - ledge;

      // Frames, sills and the shadow in the reveal give a window its depth.
      float frame_ = smoothstep(size.x + 0.055, size.x + 0.02, inCell.x) * smoothstep(size.y + 0.05, size.y + 0.02, inCell.y) * (1.0 - edge.x * edge.y) * (1.0 - far) * (1.0 - curtain);
      wall = mix(wall, vec3(0.90, 0.89, 0.86), frame_ * 0.35);
      float reveal = smoothstep(size.y - 0.09, size.y, at.y - 0.5) * (1.0 - far) * (1.0 - curtain);

      // Balconies: a slab in the sun, its shadow below, and a rail before the glass.
      float slab = flats * (1.0 - far) * (1.0 - shops);
      float slabAt = smoothstep(0.10, 0.07, at.y);
      float under = smoothstep(0.62, 0.98, at.y);
      float rail = step(0.10, at.y) * step(at.y, 0.38) * step(0.35, fract(v_place.x * 7.0));

      // Glass mirrors the sky, more so at a low angle, and the sun in a few panes that are never quite flat.
      vec3 view = normalize(-v_positionEC);
      vec2 tilt = vec2(noise(floor(cell) + 5.0), noise(floor(cell) + 9.0)) - 0.5;
      vec3 side = normalize(cross(upEC, normalEC));
      vec3 bentPane = normalize(normalEC + (side * tilt.x + upEC * tilt.y) * 0.045 * (1.0 - far * 0.7));
      vec3 mirrored = reflect(-view, bentPane);
      float upward = dot(mirrored, upEC);
      vec3 sky = mix(vec3(0.80, 0.86, 0.93), vec3(0.40, 0.60, 0.88), smoothstep(0.0, 0.75, upward));
      vec3 town = mix(around, vec3(0.50, 0.53, 0.56), 0.6);
      sky = mix(town, sky, smoothstep(-0.12, 0.10, upward + (noise(floor(v_place.xx / 9.0)) - 0.5) * 0.12));
      float bent = pow(1.0 - max(dot(normalEC, view), 0.0), 4.0);
      vec3 tinted = mix(vec3(0.62, 0.80, 0.92), vec3(0.86, 0.88, 0.84), fract(seed * 41.0));
      tinted = mix(tinted, vec3(0.80, 0.70, 0.56), step(0.88, fract(seed * 53.0)) * curtain);
      vec3 pane = mix(vec3(0.13, 0.17, 0.21), sky * tinted, mix(0.46, 0.80, curtain) + 0.2 * bent);
      // Curtains and blinds.
      pane = mix(pane, vec3(0.74, 0.71, 0.64), step(0.80, noise(floor(cell) + 17.0)) * 0.35 * (1.0 - curtain) * (1.0 - far));
      float glint = pow(max(dot(mirrored, czm_lightDirectionEC), 0.0), 220.0);

      vec3 light = vec3(1.0, 0.93, 0.80) * sun * 0.92 + vec3(0.74, 0.80, 0.90) * (0.72 + 0.26 * open);
      // Little sky is seen from the bottom of a street.
      float street = 0.72 + 0.28 * smoothstep(0.0, 22.0, v_place.y);
      // Weather leaves streaks.
      wall *= 0.97 + 0.05 * noise(floor(vec2(v_place.x * 1.4, v_place.y * 0.12)));
      color = mix(wall * light, mix(pane, wall * light, 0.24 + 0.24 * far) * (1.0 - 0.30 * reveal), window_);
      color = mix(color, vec3(0.86, 0.84, 0.80) * light, slab * slabAt);
      color *= 1.0 - slab * under * 0.45;
      color = mix(color, vec3(0.30, 0.33, 0.36) * light, slab * rail * 0.55);
      color = color * street + vec3(1.0, 0.92, 0.76) * glint * window_ * 1.5;

      float lit = mix(step(0.55, noise(floor(cell) + floor(seed * 91.0))), 0.45, far);
      lit = max(lit, shops * front);
      glow = mix(vec3(1.0, 0.70, 0.36), vec3(0.95, 0.90, 0.80), noise(floor(cell) + 3.0)) * window_ * lit * night;
    }
    color = mix(color, color * vec3(0.05, 0.065, 0.12), night) + glow * 0.9;

    color = mix(color, dot(color, vec3(0.3, 0.6, 0.1)) * settings.normal, settings.specular);
    out_FragColor = vec4(color, 1.0);
  }
`;

const MATERIAL = `
  czm_material czm_getMaterial(czm_materialInput i) {
    czm_material m = czm_getDefaultMaterial(i);
    m.diffuse = texture(photo, i.st).rgb;
    m.emission = textureLod(photo, i.st, 5.0).rgb;
    m.alpha = known;
    m.shininess = night;
    m.specular = tint.a;
    m.normal = tint.rgb;
    return m;
  }
`;

/** The same hues as in drawing.ts. */
const TINTS: Partial<Record<Tone, InstanceType<typeof Color>>> = { mono: new Color(1, 1, 1, 1), midnight: new Color(0.5, 0.72, 1.35, 1), vintage: new Color(1.18, 1, 0.74, 1) };

interface Photo {
  destroy: () => void;
  isDestroyed: () => boolean;
}
interface Square {
  primitive: Primitive;
  material: Material;
  photo?: Photo | undefined;
  /** The one before it, until Cesium has let go of it. */
  before?: Photo | undefined;
  /** Level of the photo tiles it was made from. 0 without a photo. */
  level: number;
}

/** Levels of photo tiles for squares nearby and further away. 2048 and 512 pixels wide. */
const NEARBY = 17;
const AWAY = 15;

export class Buildings {
  private readonly shown = new Map<string, Square | null>();
  private wanted: Tile[] = [];
  private middle: { x: number; y: number } = { x: 0, y: 0 };
  private busy = false;
  private gone = false;
  /** From 0 by day to 1 by night. */
  dark = 0;
  private tone: Tone = 'natural';
  /** Colors them like the ground. What stands already is built again. */
  set color(tone: Tone) {
    if (tone === this.tone) return;
    this.tone = tone;
    for (const square of this.shown.values()) if (square) this.remove(square);
    this.shown.clear();
    void this.work();
  }

  constructor(
    private readonly scene: Scene,
    /** In squares, to each side. */
    private readonly radius: number,
    private readonly shadows: boolean,
  ) {}

  /** From 0 by day to 1 by night. */
  set night(share: number) {
    if (share === this.dark) return;
    this.dark = share;
    for (const square of this.shown.values())
      if (square) (square.material.uniforms as { night: number }).night = share;
  }

  /** Shows what is around a place, or nothing. */
  look(at: { lon: number; lat: number } | null) {
    this.wanted = at ? around(at.lon, at.lat, FINEST, this.radius) : [];
    if (at) this.middle = toTile(at.lon, at.lat, FINEST);
    // Leave some at the edge, or turning back would build them again.
    const near = new Set(at ? around(at.lon, at.lat, FINEST, this.radius + 1).map(keyOf) : []);
    for (const [key, square] of this.shown)
      if (!near.has(key)) {
        if (square) this.remove(square);
        this.shown.delete(key);
      }
    void this.work();
  }

  private remove(square: Square) {
    this.scene.primitives.remove(square.primitive);
    for (const photo of [square.photo, square.before]) if (photo && !photo.isDestroyed()) photo.destroy();
  }

  get count() {
    return [...this.shown.values()].filter(Boolean).length;
  }

  private levelFor({ x, y, z }: Tile) {
    const middle = fromTile(x + 0.5, y + 0.5, z);
    const finest = aerialAt(middle.lon, middle.lat)?.finest ?? 0;
    const wanted = Math.hypot(x + 0.5 - this.middle.x, y + 0.5 - this.middle.y) < 1.5 ? NEARBY : AWAY;
    return Math.min(wanted, finest);
  }

  private async work() {
    if (this.busy) return;
    this.busy = true;
    for (;;) {
      const missing = this.wanted.find((tile) => !this.shown.has(keyOf(tile)));
      // Once everything stands, the photos of what came nearer get sharper.
      const coarse = this.wanted.find((tile) => {
        const square = this.shown.get(keyOf(tile));
        return square && square.level < this.levelFor(tile);
      });
      const next = missing ?? coarse;
      if (!next || this.gone) break;
      const key = keyOf(next);
      try {
        if (missing) {
          this.shown.set(key, null);
          const square = await this.build(next);
          // It may have gone out of reach in the meantime.
          if (this.gone || this.shown.get(key) !== null) {
            if (square) square.primitive.destroy();
          } else if (square) {
            this.scene.primitives.add(square.primitive);
            this.shown.set(key, square);
          }
        } else await this.paint(next, this.shown.get(key) as Square);
        this.scene.requestRender();
      } catch {
        // net.ts reports a lost connection. This square is tried again on the next look.
        if (missing) this.shown.delete(key);
        break;
      }
      // One square per frame at most, so moving stays smooth.
      await new Promise(requestAnimationFrame);
    }
    this.busy = false;
  }

  /** Lays the aerial photo over the roofs of a square. */
  private async paint(tile: Tile, square: Square) {
    const level = this.levelFor(tile);
    square.level = level;
    const picture = await work('roofs', { ...tile, level, tone: this.tone });
    // Half a photo would leave black roofs, so then there is none.
    if (!picture) return;
    if (this.gone || square.primitive.isDestroyed()) return picture.close();
    const texture = new Texture({
      context: (this.scene as unknown as { context: unknown }).context,
      source: picture,
      sampler: new Sampler({
        minificationFilter: TextureMinificationFilter.LINEAR_MIPMAP_LINEAR,
        magnificationFilter: TextureMagnificationFilter.LINEAR,
        maximumAnisotropy: 8,
      }),
    });
    texture.generateMipmap();
    picture.close();
    const uniforms = square.material.uniforms as { photo: unknown; known: number };
    uniforms.photo = texture;
    uniforms.known = 1;
    // Cesium itself destroys the photo that was there, at the next frame. Done twice, it would stop drawing for good.
    square.before = square.photo;
    square.photo = texture as unknown as Photo;
  }

  private async build(tile: Tile): Promise<Square | undefined> {
    const mesh = await work('buildings', tile);
    if (!mesh) return undefined;
    const { positions, normals, places, seeds, photo, indices } = mesh;
    const middle = fromTile(tile.x + 0.5, tile.y + 0.5, tile.z);
    const attribute = (values: Float64Array | Float32Array, size: number, type: number) =>
      new GeometryAttribute({ componentDatatype: type, componentsPerAttribute: size, values });
    const geometry = new Geometry({
      attributes: {
        position: attribute(positions, 3, ComponentDatatype.DOUBLE),
        normal: attribute(normals, 3, ComponentDatatype.FLOAT),
        st: attribute(places, 2, ComponentDatatype.FLOAT),
        tangent: attribute(seeds, 3, ComponentDatatype.FLOAT),
        bitangent: attribute(photo, 3, ComponentDatatype.FLOAT),
        // biome-ignore lint/suspicious/noExplicitAny: Cesium's type demands unused ones as well.
      } as any,
      indices,
      primitiveType: PrimitiveType.TRIANGLES,
      boundingSphere: BoundingSphere.fromVertices(positions as unknown as number[]),
    });
    const material = new Material({
      // Cesium takes any other material for glass.
      translucent: false,
      fabric: {
        uniforms: { photo: Material.DefaultImageId, known: 0, night: this.dark, tint: TINTS[this.tone] ?? new Color(1, 1, 1, 0) },
        source: MATERIAL,
      },
    });
    const primitive = new Primitive({
      geometryInstances: new GeometryInstance({ geometry }),
      modelMatrix: Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(middle.lon, middle.lat)),
      appearance: new MaterialAppearance({
        material,
        vertexShaderSource: VERTEX,
        fragmentShaderSource: FRAGMENT,
        translucent: false,
        closed: false,
        renderState: { depthTest: { enabled: true }, cull: { enabled: true } },
      }),
      asynchronous: false,
      compressVertices: false,
      allowPicking: false,
      shadows: this.shadows ? ShadowMode.ENABLED : ShadowMode.DISABLED,
    });
    return { primitive, material, level: 0 };
  }

  destroy() {
    this.gone = true;
    this.look(null);
  }
}
