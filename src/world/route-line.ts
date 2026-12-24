/** The route on the flat map: what was flown as a bright line, the rest dashed, and both ends. */
import { along } from '../flight/route';
import type { Flight } from '../ipc';
import {
  Cartesian2,
  Cartesian3,
  Color,
  HorizontalOrigin,
  LabelCollection,
  LabelStyle,
  Material,
  type Polyline,
  PolylineCollection,
  PointPrimitiveCollection,
  type Scene,
} from './cesium';

/** Above every mountain. */
const HEIGHT = 9_500;
const POINTS = 160;

export class RouteLine {
  private readonly lines: PolylineCollection;
  private readonly ends: PointPrimitiveCollection;
  private readonly flown: Polyline;
  private readonly ahead: Polyline;
  private readonly names: LabelCollection;
  private at = -1;

  constructor(
    private readonly scene: Scene,
    private readonly flight: Flight,
  ) {
    this.lines = scene.primitives.add(new PolylineCollection());
    this.ends = scene.primitives.add(new PointPrimitiveCollection());
    const white = Color.WHITE;
    this.ahead = this.lines.add({
      width: 3,
      material: Material.fromType('PolylineDash', { color: white.withAlpha(0.85), gapColor: new Color(0.02, 0.05, 0.12, 0.25), dashLength: 14 }),
    });
    this.flown = this.lines.add({
      width: 5,
      material: Material.fromType('PolylineOutline', { color: Color.fromCssColorString('#ffcf5c'), outlineColor: new Color(0.02, 0.05, 0.12, 0.3), outlineWidth: 1 }),
    });
    for (const { lon, lat } of flight.mystery ? [flight.from] : [flight.from, flight.to])
      this.ends.add({ position: Cartesian3.fromDegrees(lon, lat, HEIGHT), pixelSize: 10, color: white, outlineColor: new Color(0.02, 0.05, 0.12, 0.35), outlineWidth: 3 });
    this.names = scene.primitives.add(new LabelCollection());
    for (const { lon, lat, code } of flight.mystery ? [flight.from] : [flight.from, flight.to])
      this.names.add({
        position: Cartesian3.fromDegrees(lon, lat, HEIGHT),
        text: code,
        font: '600 30px "Segoe UI Variable", "SF Pro Text", system-ui, sans-serif',
        scale: 0.5,
        style: LabelStyle.FILL_AND_OUTLINE,
        outlineWidth: 5,
        pixelOffset: new Cartesian2(0, -20),
        horizontalOrigin: HorizontalOrigin.CENTER,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      });
    this.lines.show = this.ends.show = this.names.show = false;
    this.over(false);
  }

  /** `share` flown, or `undefined` where no line belongs. */
  show(share: number | undefined) {
    this.lines.show = this.ends.show = this.names.show = share !== undefined;
    if (share === undefined || Math.abs(share - this.at) < 0.0004) return;
    this.at = share;
    const { from, to } = this.flight;
    const between = (a: number, b: number) =>
      Array.from({ length: POINTS + 1 }, (_, i) => {
        const { lon, lat } = along(from, to, a + ((b - a) * i) / POINTS);
        return Cartesian3.fromDegrees(lon, lat, HEIGHT);
      });
    this.flown.positions = between(0, Math.max(share, 0.0001));
    if (!this.flight.mystery) this.ahead.positions = between(Math.min(share, 0.9999), 1);
  }

  /** On a bright map the way ahead is dark, on a photograph it is white. */
  over(bright: boolean) {
    const color = bright ? Color.fromCssColorString('#33415c') : Color.WHITE;
    this.ahead.material = Material.fromType('PolylineDash', { color: color.withAlpha(0.9), gapColor: Color.TRANSPARENT, dashLength: 16 });
    this.flown.material = Material.fromType('PolylineOutline', {
      color: Color.fromCssColorString(bright ? '#0a7aff' : '#ffd66b'),
      outlineColor: new Color(0.02, 0.05, 0.12, bright ? 0 : 0.28),
      outlineWidth: 1,
    });
    for (let i = 0; i < this.names.length; i++) {
      const name = this.names.get(i);
      name.fillColor = bright ? Color.fromCssColorString('#1c2636') : Color.WHITE;
      name.outlineColor = bright ? Color.WHITE.withAlpha(0.85) : new Color(0.02, 0.05, 0.12, 0.5);
    }
  }

  destroy() {
    this.scene.primitives.remove(this.names);
    this.scene.primitives.remove(this.lines);
    this.scene.primitives.remove(this.ends);
  }
}
