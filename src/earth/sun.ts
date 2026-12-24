/** Where the sun stands straight overhead, in degrees. Good to about half a degree. */
export function subsolarPoint(at: Date): { lat: number; lon: number } {
  const rad = Math.PI / 180;
  // Low-precision solar position from the Astronomical Almanac.
  const days = at.getTime() / 86_400_000 + 2440587.5 - 2451545;
  const meanLon = 280.46 + 0.9856474 * days;
  const anomaly = (357.528 + 0.9856003 * days) * rad;
  const lon = (meanLon + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * rad;
  const tilt = (23.439 - 4e-7 * days) * rad;
  const lat = Math.asin(Math.sin(tilt) * Math.sin(lon)) / rad;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(lon), Math.cos(lon)) / rad;
  const sidereal = 280.46061837 + 360.98564736629 * days;
  return { lat, lon: wrap(ascension - sidereal) };
}

/** Into -180 to 180. */
export const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** On a unit sphere whose texture has its left edge at 180° west. */
export function toVector(lat: number, lon: number): [number, number, number] {
  const rad = Math.PI / 180;
  const flat = Math.cos(lat * rad);
  return [flat * Math.cos(lon * rad), Math.sin(lat * rad), -flat * Math.sin(lon * rad)];
}
