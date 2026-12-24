/** The route on the flat map: what was flown as a bright line, the rest dashed, and both ends. */
import { along } from '../flight/route';
import type { Flight } from '../ipc';
import {
  Cartesian3,
  Color,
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
      width: 6,
      material: Material.fromType('PolylineOutline', { color: Color.fromCssColorString('#ffcf5c'), outlineColor: new Color(0.02, 0.05, 0.12, 0.65), outlineWidth: 2 }),
    });
    for (const { lon, lat } of flight.mystery ? [flight.from] : [flight.from, flight.to])
      this.ends.add({ position: Cartesian3.fromDegrees(lon, lat, HEIGHT), pixelSize: 11, color: white, outlineColor: Color.fromCssColorString('#0b1220'), outlineWidth: 3 });
    this.lines.show = this.ends.show = false;
  }

  /** `share` flown, or `undefined` where no line belongs. */
  show(share: number | undefined) {
    this.lines.show = this.ends.show = share !== undefined;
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

  destroy() {
    this.scene.primitives.remove(this.lines);
    this.scene.primitives.remove(this.ends);
  }
}
