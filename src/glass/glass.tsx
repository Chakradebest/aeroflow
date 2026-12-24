import {
  type ComponentPropsWithRef,
  type CSSProperties,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { CHROMIUM } from '../lib/platform';
import { usePreferences, useTheme } from '../lib/state';
import { TONE } from '../theme/themes';
import { lensMap } from './lens';

/** At full strength: the pixels by which the edge shifts what is behind it. */
const REACH = 90;
/** Widest curved edge, in pixels. */
const EDGE = 44;
/** Blue bends this much more than green, and red less. This colors the rim. */
const SPLIT = 0.16;
/** Splitting means bending three times over. Panes with more pixels than this bend once. */
const SPLIT_UP_TO = 60_000;
/** Strongest blur, in pixels. themes.ts uses the same for frosted glass. */
const MOST_FROST = 26;
/** Larger maps are drawn at half size: they are smooth, and stretching them doesn't show. */
const LARGE = 160_000;

/** A pane of glass floating over the Earth. */
export function Glass({
  className = '',
  children,
  style,
  ref,
  ...props
}: ComponentPropsWithRef<'div'>) {
  const pane = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => pane.current as HTMLDivElement);
  const { surface: wanted, refraction, blur } = usePreferences();
  // Only Chromium can bend what is behind an element. Elsewhere the glass is frosted.
  const surface = wanted === 'liquid' && !CHROMIUM ? 'frosted' : wanted;
  const id = `lens${useId().replace(/\W/g, '')}`;
  const [lens, setLens] = useState<{ width: number; height: number; map: string }>();

  useLayoutEffect(() => {
    const element = pane.current;
    if (!element || surface !== 'liquid' || refraction === 0) return setLens(undefined);
    let waiting = 0;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      if (width < 4 || height < 4) return;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      setLens((known) =>
        known?.width === width && known.height === height
          ? known
          : { width, height, map: draw(width, height, radius) },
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
  }, [surface, refraction]);

  const reach = lens
    ? Math.min((refraction / 100) * REACH, Math.min(lens.width, lens.height) * 0.7)
    : 0;
  return (
    <div
      ref={pane}
      className={`glass ${className}`}
      style={{ ...style, ...(lens && { '--lens': `url(#${id})` }) } as CSSProperties}
      {...props}
    >
      {lens && (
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
            <feImage
              href={lens.map}
              x="0"
              y="0"
              width={lens.width}
              height={lens.height}
              preserveAspectRatio="none"
              result="map"
            />
            <feGaussianBlur in="SourceGraphic" stdDeviation={(blur / 100) * MOST_FROST} result="soft" />
            {lens.width * lens.height > SPLIT_UP_TO ? (
              <feDisplacementMap
                in="soft"
                in2="map"
                scale={reach}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            ) : (
              <>
                <Bent channel="red" scale={reach * (1 - SPLIT)} />
                <Bent channel="green" scale={reach} />
                <Bent channel="blue" scale={reach * (1 + SPLIT)} />
                <feBlend in="red" in2="green" mode="screen" result="warm" />
                <feBlend in="warm" in2="blue" mode="screen" />
              </>
            )}
            <Tone />
          </filter>
        </svg>
      )}
      {children}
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
      <feDisplacementMap
        in="soft"
        in2="map"
        scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
        result={`${channel}-bent`}
      />
      <feColorMatrix in={`${channel}-bent`} type="matrix" values={ONLY[channel]} result={channel} />
    </>
  );
}

/** Evens out what is behind the glass, which is what keeps text on it readable. */
function Tone() {
  const { slope, lift } = useTheme().light ? TONE.light : TONE.dark;
  return (
    <>
      <feColorMatrix type="saturate" values="1.5" />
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

function draw(width: number, height: number, radius: number): string {
  const share = width * height > LARGE ? 0.5 : 1;
  const [w, h] = [Math.round(width * share), Math.round(height * share)];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const edge = Math.min(EDGE, Math.min(width, height) / 2.1) * share;
  context.putImageData(new ImageData(lensMap(w, h, radius * share, edge), w, h), 0, 0);
  return canvas.toDataURL();
}
