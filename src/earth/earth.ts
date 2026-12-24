/**
 * The Earth behind the interface, lit as it is right now. It knows nothing about sessions
 * or React, and nothing depends on it: without a working graphics card the app goes on.
 */
import { note } from '../lib/journal';
import {
  BackSide,
  BufferGeometry,
  Color,
  CustomBlending,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  RedFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import type { Preferences, Tone } from '../ipc';
import { airFragment, airVertex, surfaceFragment, surfaceVertex } from './shaders';
import { RouteLine } from './route-line';
import { subsolarPoint, toVector, wrap } from './sun';

type Point = { lat: number; lon: number };

export interface Pose {
  /** From the middle of the Earth, whose radius is 1. */
  distance: number;
  /** Where the Earth's middle is on screen, from -1 to 1. */
  x: number;
  y: number;
  lat: number;
}

export interface EarthOptions {
  quality: Preferences['earthQuality'];
  frameRate: number;
  /** 0 keeps everything still. */
  motion: number;
  turns: boolean;
  clouds: boolean;
  air: string;
  tone: Tone;
  stars: boolean;
}

const QUALITY = {
  low: { pixels: 0.75, texture: 2048, segments: 96, antialias: false },
  medium: { pixels: 1, texture: 4096, segments: 128, antialias: true },
  high: { pixels: 1.5, texture: 8192, segments: 192, antialias: true },
  ultra: { pixels: 3, texture: 8192, segments: 256, antialias: true },
} as const;

/** A hue and how much of it. Below zero: stronger colors. */
const TONES: Record<Tone, [number, number, number, number]> = {
  natural: [1, 1, 1, 0],
  vivid: [1, 1, 1, -0.32],
  mono: [1.08, 1.08, 1.08, 1],
  midnight: [0.42, 0.72, 1.5, 0.92],
  vintage: [1.28, 1.02, 0.7, 0.86],
};

/** Degrees per second. Slow enough to notice only when looking twice. */
const TURN = 0.35;
/** Share of the way around the Earth that clouds move per second. */
const DRIFT = 0.000035;
const NEAREST = 1.25;
const FARTHEST = 6;

export class Earth {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(30, 1, 0.05, 60);
  private readonly tone = { value: new Vector4(1, 1, 1, 0) };
  private readonly sun = new Vector3();
  private readonly surface: ShaderMaterial;
  private readonly glow: ShaderMaterial;
  private readonly stars: Points;
  private readonly quality;
  private readonly textures: Texture[] = [];
  private now: Pose & { lon: number };
  private goal: Pose & { lon: number };
  private zoom = 1;
  private frame = 0;
  private drawn = 0;
  private sunAt = 0;
  private stale = true;
  private route: RouteLine | undefined;
  private followed: Point | undefined;
  private gone = false;
  private asleep = false;
  /** The largest pictures that this computer takes. */
  private most = 8192;
  private loadedAt = -1e9;
  private pictures = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private options: EarthOptions,
    pose: Pose,
    private readonly ready: () => void,
  ) {
    this.quality = QUALITY[options.quality];
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: this.quality.antialias,
      powerPreference: 'high-performance',
    });
    // Above the user's own time zone. That is close enough, and needs no location.
    const lon = -new Date().getTimezoneOffset() / 4;
    this.goal = { ...pose, lon };
    this.now = { ...this.goal, distance: pose.distance * (options.motion ? 1.25 : 1) };

    const air = new Color(options.air);
    this.surface = new ShaderMaterial({
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
      uniforms: {
        dayMap: { value: null },
        lightMap: { value: null },
        waterMap: { value: null },
        heightMap: { value: null },
        cloudMap: { value: null },
        cloudy: { value: options.clouds ? 1 : 0 },
        drift: { value: 0 },
        sun: { value: this.sun },
        air: { value: air },
        tone: this.tone,
      },
    });
    this.glow = new ShaderMaterial({
      vertexShader: airVertex,
      fragmentShader: airFragment,
      uniforms: { sun: { value: this.sun }, air: { value: air }, tone: this.tone },
      side: BackSide,
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      depthWrite: false,
    });
    const { segments } = this.quality;
    const globe = new Mesh(new SphereGeometry(1, segments, segments / 2), this.surface);
    globe.visible = false;
    this.stars = stars();
    this.stars.visible = options.stars;
    this.scene.add(this.stars, new Mesh(new SphereGeometry(1.3, 96, 48), this.glow), globe);
    void this.load(globe);
    // The system can take the graphics card away: after sleep, a new driver, or for want of memory. When it gives
    // it back, the pictures have to be loaded again, and smaller if they had only just been loaded.
    canvas.addEventListener('webglcontextlost', () => {
      if (this.gone) return;
      const soon = performance.now() - this.loadedAt < 60_000;
      if (soon) this.most /= 2;
      note('warn', `The graphics card was taken away${soon ? `. Pictures of ${this.most} will do` : ''}.`);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      if (this.gone) return;
      globe.visible = false;
      void this.load(globe);
    });
    document.addEventListener('visibilitychange', this.wake);
    this.wake();
  }

  private async load(globe: Mesh) {
    const largest = Math.min(this.quality.texture, this.most, this.renderer.capabilities.maxTextureSize);
    const pictures = {
      dayMap: ['day.webp', 8192],
      lightMap: ['lights.webp', 8192],
      cloudMap: ['clouds.webp', 8192],
      waterMap: ['water.webp', 4096],
      heightMap: ['height.png', 2048],
    } as const;
    try {
      await Promise.all(
        Object.entries(pictures).map(async ([uniform, [name, full]]) => {
          const file = await fetch(`/earth/${name}`);
          if (!file.ok) throw new Error(`${name}: ${file.status}`);
          const blob = await file.blob();
          const width = Math.min(full, largest);
          // Decoded away from the interface, which stays responsive meanwhile.
          const picture = await createImageBitmap(blob, {
            imageOrientation: 'flipY',
            ...(width < full && { resizeWidth: width, resizeHeight: width / 2, resizeQuality: 'high' }),
          });
          if (this.gone) return picture.close();
          const texture = new Texture(picture);
          texture.flipY = false;
          if (uniform === 'dayMap') texture.colorSpace = SRGBColorSpace;
          // The others hold one value per point. That takes a quarter of the memory.
          else texture.format = RedFormat;
          // The clouds drift across the seam at 180°.
          texture.wrapS = RepeatWrapping;
          texture.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
          texture.needsUpdate = true;
          this.renderer.initTexture(texture);
          // It is on the graphics card now; the copy in memory is large.
          picture.close();
          this.textures.push(texture);
          (this.surface.uniforms[uniform] as { value: unknown }).value = texture;
        }),
      );
    } catch (error) {
      console.error("The Earth's pictures couldn't be loaded.", error);
      return;
    }
    if (this.gone) return;
    const { capabilities } = this.renderer;
    const card = this.renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    note('info', `The Earth is there. Graphics: ${card ? this.renderer.getContext().getParameter(card.UNMASKED_RENDERER_WEBGL) : 'unknown'}, pictures up to ${capabilities.maxTextureSize}`);
    globe.visible = true;
    this.stale = true;
    this.loadedAt = performance.now();
    this.wake();
    this.ready();
    setTimeout(() => this.look(), 5000);
  }

  /** Says in the journal what is really on the screen. A blank picture gives no error. */
  private look() {
    if (this.gone) return;
    const gl = this.renderer.getContext();
    this.renderer.render(this.scene, this.camera);
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    const colors = [0.3, 0.5, 0.7].map((share) => {
      const point = new Uint8Array(4);
      gl.readPixels(Math.floor(width * share), Math.floor(height * 0.5), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, point);
      return point.join(' ');
    });
    note('info', `Drew the Earth ${this.pictures} times at ${width} x ${height}. Colors across it: ${colors.join(', ')}. ${gl.isContextLost() ? 'The card is gone. ' : ''}${document.hidden ? 'Hidden. ' : ''}${this.asleep ? 'Asleep.' : ''}`);
  }

  set(options: Omit<EarthOptions, 'quality'>) {
    this.options = { ...this.options, ...options };
    (this.surface.uniforms.air as { value: Color }).value.set(options.air);
    this.tone.value.set(...TONES[options.tone]);
    (this.surface.uniforms.cloudy as { value: number }).value = options.clouds ? 1 : 0;
    this.stars.visible = options.stars;
    this.stale = true;
    this.wake();
  }

  /** Flies to another view. The longitude stays, so the Earth never spins between screens. */
  go({ lat, ...pose }: Pose) {
    this.goal = { ...this.goal, ...pose, ...(!this.followed && { lat }) };
    this.zoom = 1;
    this.wake();
  }

  /** While something else covers it. */
  rest(asleep: boolean) {
    this.asleep = asleep;
    this.stale = true;
    this.wake();
  }

  /** Draws the way from one place to another, or nothing. */
  setRoute(ends: { from: Point; to: Point } | null, color: string) {
    this.route?.dispose();
    this.route = undefined;
    if (ends) {
      this.route = new RouteLine(ends.from, ends.to, color);
      this.scene.add(this.route.group);
    }
    this.stale = true;
    this.wake();
  }

  /** How far along the route the flight is. `null` only shows the route. */
  setProgress(share: number | null) {
    this.route?.setProgress(share);
    this.stale = true;
    this.wake();
  }

  /** Keeps a place in view. What the user turned the Earth by stays. */
  follow(place: Point | null) {
    if (place) {
      const from = this.followed ?? { lat: this.goal.lat, lon: this.goal.lon };
      this.goal.lon += wrap(place.lon - from.lon);
      this.goal.lat = Math.max(-80, Math.min(80, this.goal.lat + place.lat - from.lat));
      this.wake();
    }
    this.followed = place ?? undefined;
  }

  resize(width: number, height: number) {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.pixels));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.stale = true;
    this.wake();
  }

  /** `dx` and `dy` in pixels. */
  drag(dx: number, dy: number) {
    const scale = 0.09 * (this.now.distance - 0.8);
    this.goal.lon -= dx * scale;
    this.goal.lat = Math.max(-80, Math.min(80, this.goal.lat + dy * scale));
    this.wake();
  }

  zoomBy(factor: number) {
    const to = Math.max(NEAREST, Math.min(FARTHEST, this.goal.distance * this.zoom * factor));
    this.zoom = to / this.goal.distance;
    this.wake();
  }

  private wake = () => {
    if (!this.frame && !this.gone && !this.asleep && !document.hidden)
      this.frame = requestAnimationFrame(this.step);
  };

  private step = (time: number) => {
    this.frame = 0;
    if (this.gone || this.asleep || document.hidden) return;
    const { frameRate, motion, turns } = this.options;
    // Half a millisecond of slack, or a 60 Hz screen would skip every other turn.
    if (time - this.drawn < 1000 / frameRate - 0.5) return this.wake();
    const passed = Math.min((time - this.drawn) / 1000, 0.1);
    this.drawn = time;

    const turning = turns && motion > 0;
    if (turning) {
      if (!this.followed) this.goal.lon += TURN * passed;
      (this.surface.uniforms.drift as { value: number }).value -= DRIFT * passed;
    }
    const share = motion > 0 ? 1 - Math.exp((-passed * 3.2) / motion) : 1;
    const distance = this.goal.distance * this.zoom;
    const moves: [keyof typeof this.now, number][] = [
      ['distance', distance],
      ['lat', this.goal.lat],
      ['lon', this.goal.lon],
      ['x', this.goal.x],
      ['y', this.goal.y],
    ];
    let left = 0;
    for (const [key, to] of moves) {
      const gap = to - this.now[key];
      this.now[key] += gap * share;
      left = Math.max(left, Math.abs(gap));
    }
    if (time - this.sunAt > 20_000 || this.sunAt === 0) {
      this.sunAt = time;
      const { lat, lon } = subsolarPoint(new Date());
      this.sun.set(...toVector(lat, lon));
      this.stale = true;
    }
    if (left > 0.0004 || turning || this.stale) {
      this.stale = false;
      this.draw();
      this.wake();
    } else {
      // Nothing moves. Look again when the sun has.
      setTimeout(this.wake, 20_000);
    }
  };

  private draw() {
    const { distance, lat, lon, x, y } = this.now;
    this.camera.position.set(...toVector(lat, wrap(lon))).multiplyScalar(distance);
    this.camera.lookAt(0, 0, 0);
    const size = this.renderer.getSize(new Vector2());
    // Moves the picture rather than the camera, so the Earth stays round.
    this.camera.setViewOffset(size.x, size.y, (-x * size.x) / 2, (y * size.y) / 2, size.x, size.y);
    this.route?.setWidth(distance - 1);
    this.renderer.render(this.scene, this.camera);
    this.pictures++;
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange', this.wake);
    for (const texture of this.textures) texture.dispose();
    this.scene.traverse((thing) => {
      if (thing instanceof Mesh || thing instanceof Points) {
        thing.geometry.dispose();
        thing.material.dispose();
      }
    });
    this.route?.dispose();
    this.renderer.dispose();
  }
}

/** Scattered at random: a sky to look at, not a star chart. */
function stars(): Points {
  const places: number[] = [];
  const colors: number[] = [];
  for (let i = 0; i < 1600; i++) {
    const z = Math.random() * 2 - 1;
    const angle = Math.random() * Math.PI * 2;
    const flat = Math.sqrt(1 - z * z);
    places.push(40 * flat * Math.cos(angle), 40 * z, 40 * flat * Math.sin(angle));
    const bright = 0.15 + 0.7 * Math.random() ** 5;
    colors.push(bright, bright, bright * 1.08);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(places, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const material = new PointsMaterial({
    size: 1.6,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  return new Points(geometry, material);
}
