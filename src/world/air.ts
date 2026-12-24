/**
 * The air between the eye and what it looks at. It is laid over the finished picture, so
 * mountains, sea and buildings fade in the same way. Haze lies low: from cruising height the
 * ground below is clear, and only the horizon is lost in it.
 */
import { Cartesian2, PostProcessStage, type Scene } from './cesium';

const SHADER = /* glsl */ `
  uniform sampler2D colorTexture;
  uniform sampler2D depthTexture;
  uniform float night;
  // Extra strength of color, and of light against dark.
  uniform vec2 grade;
  // Nearest and farthest distance that the picture was drawn with.
  uniform vec2 reach;
  in vec2 v_textureCoordinates;

  // Haze thins out by two thirds for every 1600 m. Clear air, which is blue, reaches higher.
  // (Only this kind of comment: Cesium stumbles over the other kind on a single line.)
  float along(float height, float rise, float away, float scale) {
    // How dense the air is at both ends, and on average in between.
    float a = max(height, 0.0) / scale;
    float b = max(height + rise * away, 0.0) / scale;
    float average = abs(b - a) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
    return away * average;
  }

  vec3 graded(vec3 c) {
    float gray = dot(c, vec3(0.3, 0.6, 0.1));
    float strong = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
    // What has little color gains most, so skies and flags don't scream.
    c = max(mix(vec3(gray), c, 1.0 + grade.x * (1.0 - strong)), 0.0);
    vec3 bent = c * c * (3.0 - 2.0 * c);
    return mix(c, bent, grade.y);
  }

  void main() {
    vec4 color = texture(colorTexture, v_textureCoordinates);
    float depth = texture(depthTexture, v_textureCoordinates).r;
    // Depth is stored as a logarithm, to be exact from a hand's breadth to the horizon.
    float ahead = exp2(depth * log2(reach.y - reach.x + 1.0)) - 1.0 + reach.x;
    vec4 through = czm_inverseProjection * vec4(v_textureCoordinates * 2.0 - 1.0, 0.0, 1.0);
    vec3 eye = through.xyz / -through.z * ahead;
    float away = length(eye);
    vec3 up = normalize(czm_viewerPositionWC);
    float height = czm_eyeHeight;
    // The sky brings its own light, and from space the globe has its own as well.
    if (depth >= 1.0 || height > 300000.0) {
      out_FragColor = vec4(graded(clamp(color.rgb, 0.0, 1.0)), color.a);
      return;
    }
    vec3 ray = normalize(czm_inverseViewRotation * eye);
    float rise = dot(ray, up);
    float haze = 1.0 - exp(-along(height, rise, away, 1600.0) * 0.000022);
    float clear = 1.0 - exp(-along(height, rise, away, 8000.0) * 0.0000060);
    float sunward = pow(max(dot(normalize(eye), czm_lightDirectionEC), 0.0), 6.0);
    vec3 white = mix(vec3(0.76, 0.81, 0.87), vec3(0.98, 0.91, 0.80), sunward * 0.6);
    vec3 blue = vec3(0.50, 0.63, 0.82);
    vec3 dark = vec3(0.035, 0.05, 0.09);
    color.rgb = mix(color.rgb, mix(blue, dark, night), clear * 0.85);
    color.rgb = mix(color.rgb, mix(white, dark, night), haze * 0.92);
    out_FragColor = vec4(graded(clamp(color.rgb, 0.0, 1.0)), color.a);
  }
`;

interface Frustums {
  _view?: { frustumCommandsList?: { near: number; far: number }[] };
}

export const air = (scene: Scene, night: () => number, grade: () => [number, number]) =>
  new PostProcessStage({
    name: 'aeroflow_air',
    fragmentShader: SHADER,
    uniforms: {
      night,
      grade: () => new Cartesian2(...grade()),
      reach: () => {
        // Not described by Cesium: the slices of distance that it draws one after the other.
        const slices = (scene as unknown as Frustums)._view?.frustumCommandsList;
        const near = slices?.at(-1)?.near ?? 1;
        const far = slices?.[0]?.far ?? 5e8;
        return new Cartesian2(near, far);
      },
    },
  });
