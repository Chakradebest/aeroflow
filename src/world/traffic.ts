/** Live aircraft over the landscape, as icons made from the models themselves. */
import { estimate, modelFor } from '../radar/logic';
import type { Contact } from '../radar/types';
import {
  BillboardCollection,
  Cartesian2,
  Cartesian3,
  Color,
  LabelCollection,
  LabelStyle,
  Material,
  Math as CesiumMath,
  NearFarScalar,
  PolylineCollection,
  type Scene,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
} from './cesium';

type Billboard = ReturnType<BillboardCollection['add']>;

/** For types without a model: an arrowhead, which claims nothing about the aircraft. */
function arrow(): HTMLCanvasElement {
  const made = document.createElement('canvas');
  made.width = made.height = 64;
  const pen = made.getContext('2d') as CanvasRenderingContext2D;
  pen.beginPath();
  pen.moveTo(32, 8);
  pen.lineTo(50, 54);
  pen.lineTo(32, 44);
  pen.lineTo(14, 54);
  pen.closePath();
  pen.fillStyle = '#e8edf4';
  pen.strokeStyle = '#0b1220';
  pen.lineWidth = 4;
  pen.lineJoin = 'round';
  pen.stroke();
  pen.fill();
  return made;
}

/** From warm near the ground to cool at cruising height, as on most radars. */
export function heightTint(altitude: number | undefined): string {
  if (altitude === undefined) return '#c9d1dc';
  const share = Math.max(0, Math.min(1, altitude / 12_000));
  return `hsl(${Math.round(35 + share * 175)} 90% 72%)`;
}

export class Traffic {
  private readonly icons: BillboardCollection;
  private readonly labels: LabelCollection;
  private readonly lines: PolylineCollection;
  private readonly shown = new Map<string, { icon: Billboard; contact: Contact }>();
  private readonly clicks: ScreenSpaceEventHandler;
  private readonly plain = arrow();
  private chosen: string | undefined;
  private timer: number;

  constructor(
    private readonly scene: Scene,
    choose: (id: string | undefined) => void,
  ) {
    this.icons = scene.primitives.add(new BillboardCollection({ scene }));
    this.labels = scene.primitives.add(new LabelCollection({ scene }));
    this.lines = scene.primitives.add(new PolylineCollection());
    this.clicks = new ScreenSpaceEventHandler(scene.canvas);
    this.clicks.setInputAction(({ position }: { position: InstanceType<typeof Cartesian2> }) => {
      const hit = scene.pick(position, 18, 18) as { id?: unknown } | undefined;
      choose(typeof hit?.id === 'string' ? hit.id : undefined);
    }, ScreenSpaceEventType.LEFT_CLICK);
    // Between two answers they fly on, as far as that can be known.
    this.timer = window.setInterval(this.move, 500);
  }

  show(contacts: Contact[], chosen: string | undefined, trail: { lat: number; lon: number; altitude: number }[]) {
    const present = new Set(contacts.map(({ id }) => id));
    for (const [id, { icon }] of this.shown)
      if (!present.has(id)) {
        this.icons.remove(icon);
        this.shown.delete(id);
      }
    for (const contact of contacts) {
      const known = this.shown.get(contact.id);
      const icon = known?.icon ?? this.icons.add({ id: contact.id, position: Cartesian3.ZERO, alignedAxis: Cartesian3.UNIT_Z });
      const model = modelFor(contact.type);
      icon.image = model ? `/aircraft/${model}.png` : (this.plain as unknown as string);
      icon.rotation = -CesiumMath.toRadians(contact.track ?? 0);
      icon.scaleByDistance = new NearFarScalar(20_000, model ? 0.26 : 0.6, 6_000_000, model ? 0.07 : 0.16);
      this.shown.set(contact.id, { icon, contact });
    }
    this.chosen = chosen;
    this.lines.removeAll();
    if (trail.length > 1)
      this.lines.add({
        positions: trail.map(({ lat, lon, altitude }) => Cartesian3.fromDegrees(lon, lat, altitude + 50)),
        width: 2.5,
        material: Material.fromType('Color', { color: Color.fromCssColorString('#ffc56e').withAlpha(0.9) }),
      });
    this.move();
  }

  private move = () => {
    const now = Date.now();
    this.labels.removeAll();
    for (const [id, { icon, contact }] of this.shown) {
      const { lat, lon } = estimate(contact, now);
      const position = Cartesian3.fromDegrees(lon, lat, (contact.altitude ?? 0) + 60);
      icon.position = position;
      const chosen = id === this.chosen;
      const old = now - contact.seenAt > 60_000;
      icon.color = Color.fromCssColorString(chosen ? '#ffffff' : heightTint(contact.altitude)).withAlpha(old ? 0.45 : 1);
      icon.scale = chosen ? 1.5 : 1;
      if (chosen || this.shown.size < 40)
        this.labels.add({
          position,
          text: contact.callsign ?? contact.registration ?? contact.id,
          font: '600 13px "Segoe UI Variable Text", "Segoe UI", sans-serif',
          fillColor: Color.WHITE,
          outlineColor: Color.fromCssColorString('#0b1220'),
          outlineWidth: 4,
          style: LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cartesian2(16, -14),
        });
    }
    this.scene.requestRender();
  };

  destroy() {
    clearInterval(this.timer);
    this.clicks.destroy();
  }
}
