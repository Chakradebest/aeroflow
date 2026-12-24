import {
  type ComponentPropsWithRef,
  type CSSProperties,
  type RefObject,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { CHROMIUM } from '../lib/platform';
import { usePreferences, useTheme } from '../lib/state';
import { TONE } from '../theme/themes';
import { bend, MOST_BENT } from './bend';
import { type LensShape, lensMap } from './lens';

/** At full strength: the pixels by which the edge shifts what is behind it. */
const REACH = 130;
/** Widest curved edge, in pixels, for the thickest glass. */
const EDGE = 76;
/** At most this much more for blue and less for red. This colors the rim. */
const SPLIT = 0.35;
/** Splitting means bending three times over. Panes with more pixels than this bend once. */
const SPLIT_UP_TO = 90_000;
/** Panes with more pixels than this don't bend into view: that would cost too much of each frame. */
const ARRIVE_UP_TO = 260_000;
/** Strongest blur, in pixels. themes.ts uses the same for frosted glass. */
const MOST_FROST = 26;
/** Larger maps are drawn at half size: they are smooth, and stretching them doesn't show. */
const LARGE = 160_000;

type Lens = LensShape & { map: string };

interface Optics {
  /** Widest the bending edge may be, in pixels. */
  rim?: number;
  zoom?: number;
  /** A drop over letters bends little, never splits colors and stays sharp, or it would shred them. */
  overLabels?: boolean;
}

/** Measures an element and gives it a lens. `undefined` where glass can't bend. */
function useLens(pane: RefObject<HTMLDivElement | null>, { rim = EDGE, zoom = 1, overLabels = false }: Optics = {}) {
  const preferences = usePreferences();
  // Only Chromium can bend what is behind an element. Elsewhere the glass is frosted.
  const liquid = preferences.surface === 'liquid' && CHROMIUM;
  const refraction = (preferences.refraction / 100) * (overLabels ? 0.45 : 1);
  const depth = preferences.glassDepth / 100;
  const splay = preferences.glassSplay / 100;
  const split = overLabels ? 0 : (preferences.glassDispersion / 100) * SPLIT;
  const id = `lens${useId().replace(/\W/g, '')}`;
  const [lens, setLens] = useState<Lens>();

  useLayoutEffect(() => {
    const element = pane.current;
    if (!element || !liquid) return setLens(undefined);
    let waiting = 0;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      if (width < 4 || height < 4) return;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      const edge = Math.max(2, Math.min(EDGE * depth, rim, Math.min(width, height) / 2.1));
      // Bends less on small panes: past the far side there is nothing to show.
      const reach = Math.min(refraction * REACH, (Math.min(width, height) * 0.92 * Math.min(1, refraction * 1.3)) / (1 + split) / MOST_BENT);
      setLens((known) =>
        known?.width === width && known.height === height && known.radius === radius && known.edge === edge && known.splay === splay && known.reach === reach
          ? known
          : { width, height, radius, edge, splay, zoom, reach, map: draw({ width, height, radius, edge, splay, zoom, reach: reach / 2 }) },
      );
    };
    measure();
    // While a pane is being resized, its old map stretches along.
    const observer = new ResizeObserver(() => {
      clearTimeout(waiting);
      waiting = window.setTimeout(measure, 90);
    });
    observer.observe(element);
    return () => {
      clearTimeout(waiting);
      observer.disconnect();
    };
  }, [pane, liquid, refraction, depth, splay, split, rim, zoom]);

  // Light starts to bend as the pane arrives.
  const arrived = lens !== undefined;
  useLayoutEffect(() => {
    const element = pane.current;
    if (arrived && element && !overLabels && element.offsetWidth * element.offsetHeight < ARRIVE_UP_TO) bend(element, 0, 1);
  }, [arrived, pane, overLabels]);

  const large = lens && lens.width * lens.height > SPLIT_UP_TO;
  return {
    style: (lens ? { '--lens': `url(#${id})` } : {}) as CSSProperties,
    optics: lens && (
      <svg aria-hidden="true" className="glass-optics">
        <filter
          id={id}
          filterUnits="userSpaceOnUse"
          primitiveUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
          x="0"
          y="0"
          width={lens.width}
          height={lens.height}
        >
          <feImage href={lens.map} x="0" y="0" width={lens.width} height={lens.height} preserveAspectRatio="none" result="map" />
          <feGaussianBlur in="SourceGraphic" stdDeviation={overLabels ? 0 : (preferences.blur / 100) * MOST_FROST} result="soft" />
          {large || split === 0 ? (
            <feDisplacementMap in="soft" in2="map" scale={lens.reach} data-scale={lens.reach} xChannelSelector="R" yChannelSelector="G" />
          ) : (
            <>
              <Bent channel="red" scale={(lens.reach ?? 0) * (1 - split)} />
              <Bent channel="green" scale={lens.reach ?? 0} />
              <Bent channel="blue" scale={(lens.reach ?? 0) * (1 + split)} />
              <feBlend in="red" in2="green" mode="screen" result="warm" />
              <feBlend in="warm" in2="blue" mode="screen" />
            </>
          )}
          {!overLabels && <Tone />}
        </filter>
      </svg>
    ),
  };
}

interface GlassProps extends ComponentPropsWithRef<'div'> {
  /** What is written on it, which decides how clear it may be: `labels` has no quiet text, `icons` no text at all. */
  holds?: 'text' | 'labels' | 'icons';
}

/** A pane of glass floating over the Earth. */
export function Glass({ className = '', holds = 'text', children, style, ref, ...props }: GlassProps) {
  const pane = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => pane.current as HTMLDivElement);
  const lens = useLens(pane);
  return (
    <div ref={pane} className={`glass ${className}`} data-holds={holds} style={{ ...style, ...lens.style }} {...props}>
      {lens.optics}
      {children}
    </div>
  );
}

/** A drop of glass that marks or moves something: plain at rest, a clear lens while `data-lifted`. */
export function Drop({ className = '', style, ref, zoom = 1.06, rim = 8, ...props }: ComponentPropsWithRef<'div'> & Optics) {
  const drop = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => drop.current as HTMLDivElement);
  const lens = useLens(drop, { zoom, rim, overLabels: true });
  return (
    <div ref={drop} aria-hidden="true" className={`drop ${className}`} style={{ ...style, ...lens.style }} {...props}>
      {lens.optics}
    </div>
  );
}

const ONLY = {
  red: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
  green: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
  blue: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
} as const;

function Bent({ channel, scale }: { channel: keyof typeof ONLY; scale: number }) {
  return (
    <>
      <feDisplacementMap in="soft" in2="map" scale={scale} data-scale={scale} xChannelSelector="R" yChannelSelector="G" result={`${channel}-bent`} />
      <feColorMatrix in={`${channel}-bent`} type="matrix" values={ONLY[channel]} result={channel} />
    </>
  );
}

/** Evens out what is behind the glass, which is what keeps text on it readable. */
function Tone() {
  const { slope, lift } = useTheme().light ? TONE.light : TONE.dark;
  return (
    <>
      <feColorMatrix type="saturate" values="1.8" />
      <feComponentTransfer>
        <feFuncR type="linear" slope={slope} intercept={lift} />
        <feFuncG type="linear" slope={slope} intercept={lift} />
        <feFuncB type="linear" slope={slope} intercept={lift} />
      </feComponentTransfer>
    </>
  );
}

/** The same evening out for frosted glass, which has no lens of its own. */
export function FrostedTone() {
  return (
    <svg aria-hidden="true" className="glass-optics">
      <filter id="tone" colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
        <Tone />
      </filter>
    </svg>
  );
}

function draw({ width, height, radius, edge, reach = 1, ...shape }: LensShape): string {
  const share = width * height > LARGE ? 0.5 : 1;
  const [w, h] = [Math.round(width * share), Math.round(height * share)];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const pixels = lensMap({ ...shape, width: w, height: h, radius: radius * share, edge: edge * share, reach: reach * share });
  context.putImageData(new ImageData(pixels, w, h), 0, 0);
  return canvas.toDataURL();
}
