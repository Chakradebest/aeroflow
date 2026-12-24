/** Names of places and airports, as many as fit without covering each other. */
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  Color,
  HorizontalOrigin,
  LabelCollection,
  LabelStyle,
  PointPrimitiveCollection,
  type Scene,
  SceneTransforms,
  VerticalOrigin,
} from '@cesium/engine';
import { type Airport, loadAirports } from '../data/airports';
import { work } from './pool';
import { around } from './tiles';
import { FINEST } from './vector';

interface Name {
  text: string;
  lon: number;
  lat: number;
  /** Lower goes first. */
  rank: number;
  size: number;
  airport: boolean;
}

const ORDER = ['continent', 'country', 'state', 'city', 'town', 'village', 'suburb', 'neighbourhood'];
const MOST = 45;

export class Names {
  private readonly labels: LabelCollection;
  private readonly points: PointPrimitiveCollection;
  private airports: Airport[] = [];
  private turn = 0;
  places = true;
  private gone = false;
  withAirports = true;

  constructor(private readonly scene: Scene) {
    this.labels = scene.primitives.add(new LabelCollection({ scene }));
    this.points = scene.primitives.add(new PointPrimitiveCollection());
    void loadAirports().then((airports) => {
      this.airports = airports;
    });
  }

  /** `online` decides whether place names may be fetched. Airports are built in. */
  async look(at: { lon: number; lat: number; height: number } | null, online: boolean) {
    const turn = ++this.turn;
    if (!at) return this.show([]);
    const found: Name[] = [];
    if (this.places && online) {
      const z = Math.max(1, Math.min(FINEST, Math.round(Math.log2(40_000_000 / at.height))));
      const tiles = await Promise.all(around(at.lon, at.lat, z, 1).map((tile) => work('places', tile)));
      for (const { kind, name, rank, lon, lat } of tiles.flat()) {
        const order = ORDER.indexOf(kind);
        if (order < 1) continue;
        const size = order < 2 ? 17 : order < 4 ? 15 : 13;
        found.push({ text: name, lon, lat, rank: order * 100 + rank, size, airport: false });
      }
    }
    if (turn !== this.turn) return;
    if (this.withAirports && at.height < 6_000_000) {
      const reach = Math.min(40, (at.height / 111_000) * 2.2 + 0.3);
      const wide = reach / Math.max(0.2, Math.cos((at.lat * Math.PI) / 180));
      for (const { code, name, lon, lat, size } of this.airports) {
        if (size < 2 && at.height > 700_000) continue;
        if (Math.abs(lat - at.lat) > reach || Math.abs(lon - at.lon) > wide) continue;
        const text = at.height < 120_000 ? `${code}  ${name}` : code;
        found.push({ text, lon, lat, rank: 340 - size * 60, size: 13, airport: true });
      }
    }
    this.show(found);
  }

  /** Names that are still on their way have nowhere to go any more. */
  destroy() {
    this.gone = true;
  }

  private show(names: Name[]) {
    if (this.gone) return;
    const { scene } = this;
    this.labels.removeAll();
    this.points.removeAll();
    const taken: [number, number, number, number][] = [];
    const seen = new Set<string>();
    const eye = scene.camera.positionWC;
    let count = 0;
    for (const { text, lon, lat, size, airport } of names.sort((a, b) => a.rank - b.rank)) {
      if (!text || count >= MOST || seen.has(text)) continue;
      const ground = scene.globe.show ? (scene.globe.getHeight(Cartographic.fromDegrees(lon, lat)) ?? 0) : 60;
      const position = Cartesian3.fromDegrees(lon, lat, ground + 12);
      // The other side of the Earth is hidden by the Earth.
      const outward = Cartesian3.normalize(position, new Cartesian3());
      const toEye = Cartesian3.subtract(eye, position, new Cartesian3());
      if (Cartesian3.dot(outward, toEye) <= 0) continue;
      const at = SceneTransforms.worldToWindowCoordinates(scene, position);
      if (!at) continue;
      const wide = (text.length * size * 0.56) / 2 + 8;
      const box: [number, number, number, number] = [at.x - wide, at.y - size * 1.6, at.x + wide, at.y + size * 1.2];
      if (taken.some(([l, t, r, b]) => box[0] < r && box[2] > l && box[1] < b && box[3] > t)) continue;
      taken.push(box);
      seen.add(text);
      count++;
      this.labels.add({
        position,
        text,
        font: `600 ${size}px "Segoe UI Variable Text", "Segoe UI", sans-serif`,
        fillColor: airport ? Color.fromCssColorString('#ffe2a8') : Color.WHITE,
        outlineColor: Color.fromCssColorString('#0b1220').withAlpha(0.85),
        outlineWidth: 4,
        style: LabelStyle.FILL_AND_OUTLINE,
        horizontalOrigin: HorizontalOrigin.CENTER,
        verticalOrigin: airport ? VerticalOrigin.BOTTOM : VerticalOrigin.CENTER,
        pixelOffset: new Cartesian2(0, airport ? -9 : 0),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      });
      if (airport)
        this.points.add({
          position,
          pixelSize: 6,
          color: Color.fromCssColorString('#ffc56e'),
          outlineColor: Color.fromCssColorString('#0b1220'),
          outlineWidth: 1.5,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
    }
    scene.requestRender();
  }
}
