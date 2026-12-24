/**
 * The Earth up close, drawn by CesiumJS. It takes over from earth/earth.ts where a single
 * picture isn't enough. Without permission to go online it only uses what is built in.
 */
import {
  Cartesian2,
  Cartesian3,
  Cartesian4,
  Cartographic,
  CesiumWidget,
  CreditDisplay,
  type Cesium3DTileset,
  Color,
  Credit,
  CustomHeightmapTerrainProvider,
  createGooglePhotorealistic3DTileset,
  DirectionalLight,
  DynamicAtmosphereLightingType,
  EllipsoidTerrainProvider,
  GoogleMaps,
  HeadingPitchRoll,
  ImageryLayer,
  JulianDate,
  Ion,
  Matrix4,
  Math as CesiumMath,
  Resource,
  type Scene,
  SunLight,
  Transforms,
  WebMercatorTilingScheme,
} from './cesium';
import { convertFileSrc } from '@tauri-apps/api/core';
import { subsolarPoint } from '../earth/sun';
import { type Daytime, momentOf } from '../flight/daylight';
import type { Eye } from '../cabin/cabin';
import { attitudeAt } from '../flight/attitude';
import { Path, stripFor } from '../flight/path';
import { along as alongRoute, distanceKm, heading, statusAt } from '../flight/route';
import type { Flight, Preferences, Tone } from '../ipc';
import type { Theme } from '../theme/themes';
import { air, type Outside } from './air';
import { Buildings } from './buildings';
import { type Camera, Craft, ease, type Pose } from './craft';
import { RouteLine } from './route-line';
import { EarthLayer, MapLayer, nightPicture, PhotoLayer, PictureLayer } from './imagery';
import type { Contact } from '../radar/types';
import { Names } from './names';
import { work } from './pool';
import { NASA_CREDIT, TERRAIN_CREDIT } from './sources';
import { around, keyOf } from './tiles';
import { Traffic } from './traffic';

export type Mode = 'satellite' | 'map' | 'terrain' | 'night' | 'minimal' | 'cities';

export interface Look {
  mode: Mode;
  buildings: boolean;
  /** Towns, districts and countries. */
  places: boolean;
  airports: boolean;
  borders: boolean;
  roads: boolean;
  /** How photos are colored. */
  color: Tone;
  /** The real position of the sun, also from nearby. Otherwise it is always day down there. */
  realLight: boolean;
  /** Which time of day it is in flight. */
  daytime?: Daytime;
}

export interface Options {
  online: boolean;
  /** Which photo cities may be used, by whose key. */
  cities: 'google' | 'cesium' | null;
  quality: Preferences['earthQuality'];
  frameRate: number;
  /** Percent. */
  renderScale: number;
  shadows: boolean;
  smoothEdges: boolean;
  motion: number;
  theme: Theme;
  credits: HTMLElement;
}

export interface View {
  lon: number;
  lat: number;
  /** Of the eye, above the sea. */
  height: number;
}

const QUALITY = {
  low: { pixels: 0.75, error: 3.5, buildings: 1, msaa: 1, shadows: 0, clouds: 30 },
  medium: { pixels: 1, error: 2.8, buildings: 1.5, msaa: 2, shadows: 0, clouds: 44 },
  high: { pixels: 1.5, error: 2.1, buildings: 2.5, msaa: 4, shadows: 2048, clouds: 64 },
  ultra: { pixels: 2, error: 1.5, buildings: 3.5, msaa: 4, shadows: 4096, clouds: 96 },
} as const;

/** A long lens from far away shows the round Earth nearly as flat as a map. In degrees. */
const FLAT_ANGLE = 9;

/** Buildings are too small to see from higher up. */
const BUILDINGS_BELOW = 9_000;
/** From here on up, day and night are always real. */
const REAL_LIGHT_ABOVE = 2_500_000;

const NOTHING: Outside = {
  ahead: new Cartesian3(1, 0, 0),
  lamps: Array.from({ length: 10 }, () => new Cartesian4()),
  trails: Array.from({ length: 4 }, () => new Cartesian4()),
};

/** East, north and up: sunlight from the southeast, a third up the sky, as in the good hours for pictures. */
const DOWNWARD = new Cartesian3(-0.66, 0.5, -0.5);

export class World {
  private readonly widget: CesiumWidget;
  private readonly scene: Scene;
  private readonly buildings: Buildings;
  private readonly names: Names;
  private readonly sunlight = new SunLight();
  private readonly daylight = new DirectionalLight({ direction: new Cartesian3(0, 0, -1), intensity: 1.4 });
  private look: Look | undefined;
  private cities: Cesium3DTileset | undefined;
  private flight: { flight: Flight; share: () => number; path: Path; ground: [number, number] } | undefined;
  /** Where the user looks in flight, relative to straight ahead. */
  private glance = { heading: 0, pitch: 0, raise: 1 };
  private floor = 0;
  /** In the flat view: how far the user moved the map, in degrees. */
  private pan = { east: 0, north: 0 };
  private line: RouteLine | undefined;
  private craft: Craft | undefined;
  private traffic: Traffic | undefined;
  /** Where the nose points, in degrees. */
  private nose: number | undefined;
  /** Lamps along the streets, by night. */
  private streets: ImageryLayer | undefined;
  private view: Camera = 'follow';
  private base: number | undefined;
  private drawn = 0;
  private seen = '';
  private readonly timer: number;
  private gone = false;
  private readonly quality;

  constructor(
    container: HTMLElement,
    private readonly options: Options,
    private readonly tell: {
      view: (view: View) => void;
      problem: (text: string) => void;
      /** Nothing is drawn anymore. */
      broken: () => void;
    },
  ) {
    const usual = QUALITY[options.quality];
    this.quality = {
      ...usual,
      pixels: (usual.pixels * options.renderScale) / 100,
      msaa: options.smoothEdges ? usual.msaa : 1,
      shadows: options.shadows ? usual.shadows : 0,
    };
    // Nothing asks Cesium's own service unless the user brought a key for it.
    Ion.defaultAccessToken = '';
    // The logo is for Cesium's own service. The library itself is named in the same place.
    if (options.cities !== 'cesium')
      CreditDisplay.cesiumCredit = new Credit('<a href="https://cesium.com/cesiumjs/" target="_blank">CesiumJS</a>', true);
    this.widget = new CesiumWidget(container, {
      baseLayer: false,
      scene3DOnly: true,
      showRenderLoopErrors: false,
      useBrowserRecommendedResolution: false,
      msaaSamples: this.quality.msaa,
      // Moving through a city at 30 frames per second looks like stuttering.
      targetFrameRate: Math.max(60, options.frameRate),
      // Standing still costs nothing: a frame is only drawn when something changes.
      requestRenderMode: true,
      maximumRenderTimeChange: Number.POSITIVE_INFINITY,
      shadows: this.quality.shadows > 0,
      creditContainer: options.credits,
      terrainProvider: options.online ? terrain() : new EllipsoidTerrainProvider(),
      contextOptions: { webgl: { powerPreference: 'high-performance' } },
    });
    this.widget.resolutionScale = Math.min(1, this.quality.pixels / devicePixelRatio);
    const { scene } = this.widget;
    this.scene = scene;
    const { globe } = scene;
    globe.enableLighting = true;
    globe.maximumScreenSpaceError = this.quality.error;
    globe.baseColor = Color.fromCssColorString('#0c1f3a');
    globe.depthTestAgainstTerrain = true;
    globe.showGroundAtmosphere = true;
    // Air between the eye and the mountains. Without it they look like a model.
    // Cesium's own fog only decides which far tiles may be coarse. air.ts does the looks.
    scene.fog.visualDensityScalar = 0;
    scene.postProcessStages.add(
      air(scene, {
        night: () => this.buildings.dark,
        outside: () => (this.craft && this.view !== 'flat' ? this.craft.outside : NOTHING),
        grade: () => (this.look?.color === 'natural' ? [0, 0] : this.look?.color === 'vivid' ? [0.12, 0.22] : [0, 0.1]),
        // Only where they can be told from the map, and never between the eye and a map.
        clouds: () => (this.flight && this.look?.mode === 'satellite' && this.view !== 'flat' ? 0.42 : 0),
        steps: this.quality.clouds,
        floor: () => Math.min(this.floor, this.pose?.below ?? this.floor),
      }),
    );
    // What is on screen comes first. Neighbors would double the waiting.
    globe.preloadSiblings = false;
    // Enough to cut back and forth between cameras without loading anything twice.
    globe.tileCacheSize = 1200;
    globe.loadingDescendantLimit = 20;
    const { shadowMap } = scene;
    shadowMap.size = this.quality.shadows || 1024;
    shadowMap.maximumDistance = 4500;
    shadowMap.softShadows = true;
    shadowMap.darkness = 0.5;
    // Cesium's own margins are meant for hills. On the round side of a fuselage they leave ridges.
    const bias = (shadowMap as unknown as { _primitiveBias?: Record<string, unknown> })._primitiveBias;
    if (bias) Object.assign(bias, { normalOffsetScale: 3, depthBias: 0.0004, normalShadingSmooth: 0.4, polygonOffsetFactor: 2.5, polygonOffsetUnits: 8 });
    scene.highDynamicRange = false;
    // Its star pictures are too coarse for a large window.
    if (scene.skyBox) scene.skyBox.show = false;
    // By day it would hang in the sky as a dark ball.
    if (scene.moon) scene.moon.show = false;
    scene.backgroundColor = Color.fromCssColorString('#04060b');
    if (scene.skyAtmosphere) {
      // Near the horizon it is too green by itself.
      scene.skyAtmosphere.saturationShift = -0.28;
      scene.skyAtmosphere.hueShift = 0.02;
      scene.skyAtmosphere.atmosphereLightIntensity = 26;
    }
    const controls = scene.screenSpaceCameraController;
    controls.minimumZoomDistance = 40;
    controls.maximumZoomDistance = 30_000_000;
    scene.renderError.addEventListener((_: unknown, error: unknown) => {
      console.error(error);
      this.tell.broken();
    });
    if (options.online) this.widget.creditDisplay.addStaticCredit(new Credit(TERRAIN_CREDIT, true));

    this.buildings = new Buildings(scene, this.quality.buildings, this.quality.shadows > 0);
    this.names = new Names(scene);
    scene.preRender.addEventListener(this.beforeDrawing);
    // Apart from drawing, which stops while nothing moves.
    this.timer = window.setInterval(this.lookAround, 400);
  }

  /** Changes what is shown. Only what differs from before is touched. */
  show(look: Look) {
    if (this.gone) return;
    const before = this.look;
    this.look = look;
    const { scene } = this;
    if (before?.mode !== look.mode || before.roads !== look.roads || before.borders !== look.borders || before.color !== look.color) this.setLayers(look);
    if (before?.realLight !== look.realLight) {
      // Cesium's own fading to eternal day near the ground, or not.
      // Measured from the middle of the Earth.
      scene.globe.lightingFadeOutDistance = look.realLight ? 1 : 7_800_000;
      scene.globe.lightingFadeInDistance = look.realLight ? 2 : 11_000_000;
    }
    this.line?.over(look.mode === 'map' || look.mode === 'terrain' || (look.mode === 'minimal' && this.options.theme.light));
    this.names.places = look.places;
    this.names.withAirports = look.airports;
    this.seen = '';
    this.lookAround();
    scene.requestRender();
  }

  private setLayers({ mode, roads, borders, color }: Look) {
    this.buildings.color = mode === 'satellite' ? color : 'natural';
    const { scene, options } = this;
    const layers = scene.imageryLayers;
    layers.removeAll();
    this.streets = undefined;
    const { online, theme } = options;
    const { canvas, tint, text, accent, light } = theme;
    const mapTheme = { canvas, tint, text, accent, light };
    const add = (provider: { provider: ConstructorParameters<typeof ImageryLayer>[0] }, settings = {}) =>
      layers.add(new ImageryLayer(provider.provider, settings));

    scene.globe.show = mode !== 'cities';
    if (scene.skyAtmosphere) scene.skyAtmosphere.show = true;
    if (mode === 'cities') void this.openCities();
    else this.closeCities();

    if (mode === 'night') {
      add(new PictureLayer(nightPicture(), 4096, NASA_CREDIT));
      return;
    }
    const vivid = color === 'vivid' ? { saturation: 1.02, contrast: 0.96, gamma: 1.22 } : {};
    add(new EarthLayer(NASA_CREDIT, mode === 'satellite' ? color : 'natural'), { ...vivid, brightness: 1.15 });
    // On the night side, the lamps, over everything else. Up close they would only be blots.
    const lamps = () => {
      this.lamps = new ImageryLayer(new PictureLayer(nightPicture(), 4096, NASA_CREDIT).provider, {
        dayAlpha: 0,
        nightAlpha: 1,
        brightness: 2.3,
        maximumTerrainLevel: 9,
      });
      this.lamps.show = this.view !== 'flat';
      layers.add(this.lamps);
    };
    if (!online) {
      lamps();
      return;
    }
    if (mode === 'satellite') {
      // The built-in picture stays below only until the first photos arrive.
      add(new PhotoLayer(color), vivid);
      if (roads || borders) add(new MapLayer({ style: 'lines', theme: mapTheme, lines: { roads, borders } }));
      lamps();
      this.streets = new ImageryLayer(new MapLayer({ style: 'lamps', theme: mapTheme, lines: { roads: true, borders: false } }).provider, {
        dayAlpha: 0, nightAlpha: 1, minimumTerrainLevel: 8,
        // The ground is dimmed at night. Lamps aren't.
        brightness: 6.5,
      });
      this.streets.show = false;
      layers.add(this.streets);
    } else if (mode === 'map' || mode === 'minimal' || mode === 'terrain')
      add(new MapLayer({ style: mode, theme: mapTheme, lines: { roads: true, borders } }));
  }

  private async openCities() {
    const { cities } = this.options;
    if (!cities || this.cities) return;
    try {
      // Rust adds the real key to these requests. It never reaches this side.
      if (cities === 'google') GoogleMaps.mapTilesApiEndpoint = new Resource({ url: convertFileSrc('', 'google') });
      else {
        Ion.defaultServer = new Resource({ url: convertFileSrc('', 'ion') });
        Ion.defaultAccessToken = 'kept-by-aeroflow';
      }
      const tileset = await createGooglePhotorealistic3DTileset(
        { onlyUsingWithGoogleGeocoder: true, ...(cities === 'google' && { key: 'kept-by-aeroflow' }) },
        { showCreditsOnScreen: true, maximumScreenSpaceError: this.quality.error * 8 },
      );
      if (this.gone || this.look?.mode !== 'cities') return tileset.destroy();
      this.cities = this.scene.primitives.add(tileset);
    } catch (error) {
      console.warn('Photo cities could not be opened.', error);
      this.tell.problem(
        "The photo cities couldn't be opened. Check your key in Settings, and whether the provider offers them in your country.",
      );
    }
  }

  private closeCities() {
    if (this.cities) this.scene.primitives.remove(this.cities);
    this.cities = undefined;
  }

  /** Travels to a place and looks at it from the south. */
  async goTo(place: { lon: number; lat: number }, height: number) {
    const ground = this.options.online ? await work('heightAt', { ...place, z: 10 }) : 0;
    if (this.gone) return;
    const tilt = height > 400_000 ? 80 : height > 60_000 ? 55 : 32;
    const back = height / Math.tan(CesiumMath.toRadians(tilt)) / 111_000;
    this.widget.camera.flyTo({
      destination: Cartesian3.fromDegrees(place.lon, place.lat - back, ground + height),
      orientation: { heading: 0, pitch: CesiumMath.toRadians(-tilt), roll: 0 },
      duration: this.options.motion * 3.2,
    });
  }

  /** Travels to an exact point of view. Height above the sea, directions in degrees. */
  visit({ lon, lat, height, heading, pitch }: View & { heading: number; pitch: number }) {
    this.widget.camera.flyTo({
      destination: Cartesian3.fromDegrees(lon, lat, height),
      orientation: {
        heading: CesiumMath.toRadians(heading),
        pitch: CesiumMath.toRadians(pitch),
        roll: 0,
      },
      duration: this.options.motion * 3.2,
    });
  }

  stand({ lon, lat, height }: View) {
    this.widget.camera.setView({ destination: Cartesian3.fromDegrees(lon, lat, height) });
  }

  zoomBy(share: number) {
    const { camera } = this.widget;
    const height = camera.positionCartographic.height - this.floor;
    if (share < 1) camera.moveForward(height * (1 - share));
    else camera.moveBackward(height * (share - 1));
  }

  /** Real aircraft, for the radar. `choose` hears which one was clicked. */
  showTraffic(
    contacts: Contact[],
    chosen: string | undefined,
    trail: { lat: number; lon: number; altitude: number }[],
    choose: (id: string | undefined) => void,
  ) {
    if (this.gone) return;
    this.traffic ??= new Traffic(this.scene, choose);
    this.traffic.show(contacts, chosen, trail);
  }

  /** Goes along with a flight. `share` tells how far along it is, at any moment. */
  fly(flight: Flight | null, share: () => number = () => 0) {
    // The screen may say goodbye after the world is gone.
    if (this.gone) return;
    this.craft?.destroy();
    this.craft = undefined;
    this.line?.destroy();
    this.line = flight ? new RouteLine(this.scene, flight) : undefined;
    if (this.look) this.line?.over(this.look.mode === 'map' || this.look.mode === 'terrain' || (this.look.mode === 'minimal' && this.options.theme.light));
    this.ahead.at = 0;
    this.flight = flight ? { flight, share, path: new Path(flight), ground: [0, 0] } : undefined;
    this.base = undefined;
    if (flight && this.options.online) void this.findRunways(this.flight as NonNullable<World['flight']>);
    // In flight every frame is another one.
    this.scene.requestRenderMode = !flight;
    if (flight) this.craft = new Craft(this.scene, flight, this.tell.problem);
    this.setCamera(this.view);
  }

  /** Where it takes off and lands. Until this is known, or offline, it leaves over the middle of the airport. */
  private async findRunways(of: NonNullable<World['flight']>) {
    const { from, to } = of.flight;
    const spot = ({ lon, lat }: { lon: number; lat: number }) => ({ lon, lat });
    const [first, second, low, high] = await Promise.all([
      work('runways', spot(from)).catch(() => []),
      work('runways', spot(to)).catch(() => []),
      work('heightAt', { ...spot(from), z: 12 }),
      work('heightAt', { ...spot(to), z: 12 }),
    ]);
    of.ground = [low, high];
    of.path = new Path(of.flight, stripFor(first, heading(from, to)), stripFor(second, (heading(to, from) + 180) % 360));
  }

  /** From where the flight is watched. */
  setCamera(view: Camera) {
    if (this.gone) return;
    this.view = view;
    // A narrow angle from far above looks like a map.
    if (view !== 'inside') this.setAngle(CesiumMath.toRadians(view === 'flat' ? FLAT_ANGLE : view === 'outside' ? 55 : 45));
    this.glance = { heading: 0, pitch: 0, raise: 1 };
    this.pan = { east: 0, north: 0 };
    this.craft?.reset();
    this.flatten(view === 'flat' && this.flight !== undefined);
    this.scene.screenSpaceCameraController.enableInputs = !this.flight || view === 'free';
  }

  /** A map has no sun, no haze and no blur toward its edges. */
  private flatten(flat: boolean) {
    const { globe, skyAtmosphere } = this.scene;
    globe.enableLighting = !flat;
    if (this.lamps) this.lamps.show = !flat;
    globe.showGroundAtmosphere = !flat;
    if (skyAtmosphere) skyAtmosphere.show = !flat;
    if (flat) globe.maximumScreenSpaceError = Math.max(1.9, this.quality.error * 0.9);
    else globe.maximumScreenSpaceError = this.quality.error;
  }

  /** Turns the head, or the camera around the aircraft, in pixels of dragging. */
  glanceBy(dx: number, dy: number) {
    if (this.view === 'flat') {
      const { height, latitude } = this.widget.camera.positionCartographic;
      const each = (2 * Math.tan(CesiumMath.toRadians(FLAT_ANGLE / 2)) * height) / Math.max(1, this.scene.canvas.clientWidth) / 111_320;
      this.pan.east -= (dx * each) / Math.max(0.2, Math.cos(latitude));
      this.pan.north = Math.max(-60, Math.min(60, this.pan.north + dy * each));
      return;
    }
    if (this.view !== 'outside') return this.craft?.turnBy(dx, dy);
    this.glance.heading -= dx * 0.16;
    this.glance.pitch = Math.max(-75, Math.min(25, this.glance.pitch + dy * 0.12));
  }

  /** Higher or lower than the flight itself, or closer to the aircraft. */
  raiseBy(share: number) {
    if (this.view !== 'outside' && this.view !== 'flat') return this.craft?.zoomBy(share);
    this.glance.raise = Math.max(this.view === 'flat' ? 0.0015 : 0.004, Math.min(this.view === 'flat' ? 2.2 : 8, this.glance.raise * share));
  }

  private beforeDrawing = () => {
    if (this.flight) this.goAlong(this.flight);
    this.setLight(this.widget.camera.positionCartographic.height);
  };

  /** What belongs around the eye: buildings, names, and the reading of where it is. */
  private lookAround = () => {
    const { camera } = this.widget;
    const { longitude, latitude, height } = camera.positionCartographic;
    const { globe } = this.scene;
    this.floor = globe.show ? (globe.getHeight(camera.positionCartographic) ?? this.floor) : 0;
    // Building it all again without having moved would only cost time.
    const now = [longitude, latitude, height, camera.heading, camera.pitch, globe.tilesLoaded].join();
    if (now === this.seen) return;
    this.seen = now;
    const [lon, lat] = [CesiumMath.toDegrees(longitude), CesiumMath.toDegrees(latitude)];
    this.tell.view({ lon, lat, height });
    const above = height - this.floor;
    const { look } = this;
    const { online } = this.options;
    const near =
      this.view !== 'flat' && look?.buildings && online && look.mode !== 'cities' && look.mode !== 'night' && above < BUILDINGS_BELOW;
    const middle = this.middle() ?? { lon, lat };
    this.buildings.look(near ? middle : null);
    const named = look?.places || look?.airports;
    void this.names.look(named ? { ...middle, height: Math.max(300, above) } : null, online);
  };

  /** The place in the middle of the view, but not further away than buildings are shown. */
  private middle(): { lon: number; lat: number } | undefined {
    const { camera, canvas } = this.widget;
    const hit = camera.pickEllipsoid(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight * 0.55));
    if (!hit) return undefined;
    const eye = camera.positionCartographic;
    const far = Cartographic.fromCartesian(hit);
    const distance = Cartesian3.distance(camera.positionWC, hit);
    const share = Math.min(1, Math.max(4_000, eye.height * 1.6) / distance);
    return {
      lon: CesiumMath.toDegrees(eye.longitude + (far.longitude - eye.longitude) * share),
      lat: CesiumMath.toDegrees(eye.latitude + (far.latitude - eye.latitude) * share),
    };
  }

  private setLight(height: number) {
    const real = this.view !== 'flat' && (this.look?.realLight || height > REAL_LIGHT_ABOVE);
    // Sky, haze and ground have to be lit by the same sun.
    this.scene.atmosphere.dynamicLighting = real
      ? DynamicAtmosphereLightingType.SUNLIGHT
      : DynamicAtmosphereLightingType.SCENE_LIGHT;
    const watched = this.craft !== undefined && this.view !== 'flat';
    this.scene.shadowMap.enabled = this.quality.shadows > 0 && (watched || height - this.floor < 6_000);
    // Up high there is only the aircraft to cast them, so they can be sharp.
    this.scene.shadowMap.maximumDistance = watched && height - this.floor > 6_000 ? 420 : 4500;
    if (real) {
      this.scene.light = this.sunlight;
      const up = Cartesian3.normalize(this.widget.camera.positionWC, new Cartesian3());
      // The sun, the sky and the haze all go by this clock.
      const at = this.pose && this.flight ? momentOf(this.look?.daytime ?? 'live', this.pose.lon, this.pose.lat, new Date()) : new Date();
      this.widget.clock.currentTime = JulianDate.fromDate(at);
      const { lon, lat } = subsolarPoint(at);
      const sun = Cartesian3.normalize(Cartesian3.fromDegrees(lon, lat), new Cartesian3());
      if (this.craft) Cartesian3.clone(sun, this.craft.toSun);
      const high = Cartesian3.dot(up, sun);
      this.buildings.night = Math.max(0, Math.min(1, (0.03 - high) / 0.17));
      if (this.craft) this.craft.sun = Math.max(0, Math.min(1, (high + 0.03) / 0.15));
      if (this.streets) this.streets.show = high < 0.04 && this.view !== 'flat';
      return;
    }
    this.buildings.night = 0;
    if (this.craft) this.craft.sun = 1;
    if (this.streets) this.streets.show = false;
    // A bright morning wherever you are: from the southeast, halfway up.
    const frame = Transforms.eastNorthUpToFixedFrame(this.widget.camera.positionWC);
    const { direction } = this.daylight;
    Matrix4.multiplyByPointAsVector(frame, DOWNWARD, direction);
    Cartesian3.normalize(direction, direction);
    this.scene.light = this.daylight;
    if (this.craft) Cartesian3.negate(direction, this.craft.toSun);
  }

  /** Set by a cabin: where its passenger looks from. */
  private lead: (() => Eye | undefined) | undefined;
  sitIn(lead: (() => Eye | undefined) | undefined) {
    this.lead = lead;
  }

  private lookFromSeat() {
    const eye = this.lead?.();
    if (!eye) return;
    this.craft?.within(eye);
    // Cesium measures along the longer side of the picture.
    const { clientWidth, clientHeight } = this.scene.canvas;
    const wide = clientWidth / Math.max(1, clientHeight);
    const upright = CesiumMath.toRadians(eye.fov);
    this.setAngle(wide > 1 ? 2 * Math.atan(Math.tan(upright / 2) * wide) : upright);
  }

  private setAngle(fov: number) {
    const frustum = this.scene.camera.frustum as { fov?: number };
    if (frustum.fov !== undefined && Math.abs(frustum.fov - fov) > 1e-5) frustum.fov = fov;
  }

  /** Where the aircraft is now, how it lies in the air, and where that puts the eye. */
  private goAlong({ flight, share, path, ground }: NonNullable<World['flight']>) {
    const now = performance.now();
    const seconds = Math.min(0.1, (now - this.drawn) / 1000);
    this.drawn = now;
    const along = share();
    const status = statusAt(flight, along);
    const { lon, lat, heading, bank } = path.at(status.flownKm);
    const { pitch, rolling } = attitudeAt(flight, status.flownKm);
    // The simulated height is above the airports. Up high it counts from the sea, as altitudes do.
    const below = this.scene.globe.getHeight(Cartographic.fromDegrees(lon, lat));
    const field = ground[0] + (ground[1] - ground[0]) * along;
    const share_ = Math.min(1, status.height / 6000);
    let base = field * (1 - share_);
    // On and near the runway only the ground that is drawn counts.
    if (below !== undefined) base += (below - base) * Math.max(0, 1 - status.height / 900);
    // Never into a hill, whatever the simulated height says.
    if (below !== undefined) base = Math.max(base, below + (rolling ? 0 : Math.min(120, status.height * 0.3)) - status.height, rolling ? below : -1e4);
    this.base = this.base === undefined ? base : ease(this.base, base, seconds, rolling ? 6 : 1.5);
    const height = this.base + status.height + (this.craft?.stands ?? 0);
    // It never flies perfectly still, least of all near the ground.
    const t = now / 1000;
    const loose = Math.min(1, status.height / 60);
    const rough = 1 + 1.2 * Math.max(0, 1 - status.height / 2500);
    // However fast a short session flies, a nose this heavy turns up and down slowly.
    const most = 2.6 * seconds;
    this.nose = this.nose === undefined ? pitch : this.nose + Math.max(-most, Math.min(most, pitch - this.nose));
    const pose = {
      lon, lat, height, heading,
      pitch: this.nose + (Math.sin(t * 0.31) * 0.12 + Math.sin(t * 0.83) * 0.05) * rough * loose,
      roll: bank + (Math.sin(t * 0.23) * 0.45 + Math.sin(t * 0.61) * 0.2) * rough * loose,
    };
    this.pose = { ...pose, above: status.height, below, base: this.base, flown: status.flownKm };
    if (this.craft) {
      this.craft.ground = below ?? this.base;
      this.craft.low = status.height;
      this.craft.high = height;
      this.craft.landReady = this.scene.globe.tilesLoaded;
      this.craft.rising = along < 0.5;
    }
    this.lookAhead(flight, path, status.flownKm, now);
    if (this.craft) this.craft.night = this.buildings.dark;
    if (this.line) this.line.show(this.view === 'flat' ? along : undefined);
    if (this.view === 'flat') return this.lookDown(flight, pose, seconds);
    this.craft?.place(pose, this.view, seconds);
    if (this.view === 'inside') return this.lookFromSeat();
    if (this.view !== 'outside') {
      if (this.craft && this.view !== 'free') this.setAngle(CesiumMath.toRadians(this.craft.lens));
      return;
    }
    const { heading: turned, pitch: looked, raise } = this.glance;
    this.widget.camera.setView({
      destination: Cartesian3.fromDegrees(
        lon,
        lat,
        Math.max(this.floor + 5, height * raise + (1 - Math.min(1, raise)) * this.floor),
      ),
      orientation: new HeadingPitchRoll(
        CesiumMath.toRadians(heading + turned),
        CesiumMath.toRadians(Math.max(-89, pitch + looked - 4 - 9 * Math.min(1, status.height / 11_000))),
        CesiumMath.toRadians(pose.roll),
      ),
    });
  }

  /** Loads the ground that the flight is about to reach. In a short session it travels faster than any real one. */
  private lookAhead(flight: Flight, path: Path, flown: number, now: number) {
    const { ahead } = this;
    if (now - ahead.at < 700) return;
    const speed = ahead.at ? Math.max(0, (flown - ahead.flown) / Math.max(0.1, (now - ahead.at) / 1000)) : 0;
    // At the very beginning: the place where it is.
    const first = ahead.at === 0;
    const known = first || speed < 60;
    [ahead.at, ahead.flown] = [now, flown];
    if (!known) return;
    // What rushes past needs less detail.
    // Neither does what lies far below, half in haze.
    const high = 1 + 0.35 * Math.min(1, statusAt(flight, flown / Math.max(1, distanceKm(flight.from, flight.to))).height / 9000);
    if (this.view !== 'flat') this.scene.globe.maximumScreenSpaceError = this.quality.error * high * (1 + Math.min(1.4, speed / 1.6));
    if (!this.options.online || this.look?.mode !== 'satellite' || this.view === 'flat') return;
    if (ahead.done.size > 4000) ahead.done.clear();
    if (this.view === 'film' && !first && this.scene.globe.tilesLoaded) this.lookAround360(path, flight, flown, Math.min(speed, 1));
    const total = distanceKm(flight.from, flight.to);
    for (const seconds of first ? [0] : [3, 8, 15, 24]) {
      const there = Math.min(total, flown + (first ? 0 : Math.max(speed, 0.03) * seconds));
      const { lon, lat } = path.at(there);
      const above = Math.max(0.35, statusAt(flight, there / total).height / 1000);
      const level = Math.max(7, Math.min(17, Math.round(Math.log2((40_075 * Math.cos(CesiumMath.toRadians(lat))) / (above * 0.75)))));
      for (const [z, radius] of first ? ([[level - 2, 1.5], [level, 2]] as const) : ([[level - 3, 1], [level - 1, 1.4], [level, 1]] as const))
        for (const tile of around(lon, lat, z, radius)) {
          const key = keyOf(tile);
          if (ahead.done.has(key)) continue;
          ahead.done.add(key);
          void work('warm', { ...tile, soon: first }).catch(() => ahead.done.delete(key));
        }
    }
  }
  /** While a film rests on what has arrived, all around is fetched for the shots that follow. */
  private lookAround360(path: Path, flight: Flight, flown: number, speed: number) {
    const { ahead } = this;
    const { lon, lat } = path.at(Math.min(distanceKm(flight.from, flight.to), flown + speed * 14));
    const above = Math.max(0.35, statusAt(flight, flown / Math.max(1, distanceKm(flight.from, flight.to))).height / 1000);
    const level = Math.max(8, Math.min(16, Math.round(Math.log2((40_075 * Math.cos(CesiumMath.toRadians(lat))) / (above * 1.3)))));
    let asked = 0;
    // From coarse to fine, as they are drawn, and a few at a time.
    for (const [z, radius] of [[level - 4, 3], [level - 3, 4], [level - 2, 4], [level - 1, 4], [level, 3]] as const)
      for (const tile of around(lon, lat, z, radius)) {
        const key = keyOf(tile);
        if (ahead.done.has(key)) continue;
        if (++asked > 24) return;
        ahead.done.add(key);
        void work('warm', { ...tile, soon: false }).catch(() => ahead.done.delete(key));
      }
  }
  private readonly ahead = { at: 0, flown: 0, done: new Set<string>() };

  /** As on a map: north is up, and the aircraft is drawn as large as it needs to be. */
  private lookDown(flight: Flight, pose: Pose, seconds: number) {
    const { from, to, mystery } = flight;
    const { clientWidth, clientHeight } = this.scene.canvas;
    // At first the whole route is in view, with room for what lies over the picture. A surprise shows only its beginning.
    const half = mystery ? pose : alongRoute(from, to, 0.5);
    const ends = mystery ? [pose, pose] : [from, to];
    const east = Math.max(...ends.map(({ lon }) => Math.abs(CesiumMath.toDegrees(CesiumMath.negativePiToPi(CesiumMath.toRadians(lon - half.lon)))))) * Math.cos(CesiumMath.toRadians(half.lat)) * 111;
    const north = Math.max(...ends.map(({ lat }) => Math.abs(lat - half.lat))) * 111;
    const tan = Math.tan(CesiumMath.toRadians(FLAT_ANGLE / 2));
    const shape = Math.max(0.4, clientHeight / Math.max(1, clientWidth));
    // The choices for the map cover its right side.
    const aside = clientWidth > 1000 ? 400 : 0;
    const free = (clientWidth - aside - 160) / clientWidth;
    const usual = Math.max(mystery ? 900 : 60, (east * 1.12) / free, (north * 1.45) / shape) * (1000 / tan);
    const height = Math.max(this.floor + 12_000, Math.min(75_000_000, usual * this.glance.raise));
    this.above = this.above === undefined ? height : Math.exp(ease(Math.log(this.above), Math.log(height), seconds, 6));
    // Coming closer leads to the aircraft.
    const close = Math.max(0, Math.min(1, (1 - this.glance.raise) / 0.55));
    const shift = (((aside / 2 - 40) / clientWidth) * 2 * tan * this.above) / 111_000 / Math.max(0.2, Math.cos(CesiumMath.toRadians(half.lat)));
    const lon = half.lon + shift + CesiumMath.toDegrees(CesiumMath.negativePiToPi(CesiumMath.toRadians(pose.lon - half.lon))) * close;
    const lat = Math.max(-84, Math.min(84, half.lat + (pose.lat - half.lat) * close + this.pan.north));
    this.craft?.place({ ...pose, height: Math.max(pose.height, this.floor + 200 + this.above * 0.004), pitch: 0, roll: 0 }, 'flat', seconds);
    this.widget.camera.setView({
      destination: Cartesian3.fromDegrees(lon + this.pan.east, lat, this.above),
      orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
    });
  }
  private above: number | undefined;
  /** The lights of cities on the night side. */
  private lamps: ImageryLayer | undefined;
  private pose: (Pose & Record<string, number | undefined>) | undefined;

  /** For measuring: called with the time of every frame that was drawn. */
  onFrame(then: (now: number) => void): () => void {
    this.scene.requestRenderMode = false;
    return this.scene.postRender.addEventListener(() => then(performance.now()));
  }
  /** Turns the eye to the right, in degrees. */
  turnBy(degrees: number) {
    const { camera } = this.widget;
    camera.setView({
      orientation: {
        heading: camera.heading + CesiumMath.toRadians(degrees),
        pitch: camera.pitch,
        roll: 0,
      },
    });
  }
  get card(): string {
    const gl = this.widget.canvas.getContext('webgl2');
    const names = gl?.getExtension('WEBGL_debug_renderer_info');
    return names ? String(gl?.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '';
  }

  /** For tests: what is on screen, and whether it has arrived. */
  get state() {
    const slices = (this.scene as unknown as { _view: { frustumCommandsList: { near: number; far: number }[] } })._view.frustumCommandsList;
    return {
      craft: this.craft?.ready ?? false,
      pose: this.pose,
      waiting: (() => {
        const { _surface: s } = this.scene.globe as unknown as { _surface: Record<string, unknown[]> };
        return ['_tileLoadQueueHigh', '_tileLoadQueueMedium', '_tileLoadQueueLow'].map((key) => s[key]?.length ?? 0).join('/');
      })(),
      slices: slices.map(({ near, far }) => [near, far]), buildings: this.buildings.count, loaded: this.scene.globe.tilesLoaded, layers: this.scene.imageryLayers.length };
  }

  destroy() {
    this.gone = true;
    this.craft?.destroy();
    this.line?.destroy();
    this.traffic?.destroy();
    clearInterval(this.timer);
    this.scene.preRender.removeEventListener(this.beforeDrawing);
    this.buildings.destroy();
    this.names.destroy();
    this.widget.destroy();
  }
}

function terrain() {
  const side = 33;
  return new CustomHeightmapTerrainProvider({
    width: side,
    height: side,
    tilingScheme: new WebMercatorTilingScheme(),
    callback: (x: number, y: number, z: number) => work('heights', { x, y, z, side }),
  });
}
