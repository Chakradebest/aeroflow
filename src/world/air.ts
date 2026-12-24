/**
 * Everything between the eye and what it looks at, laid over the finished picture: haze, clouds with their
 * shadows, the glitter of the sun on water, and how a camera would record it all.
 *
 * Clouds are volumes. Every pixel walks through the layer, gathers how dense it is, and asks at each step
 * how much sunlight still arrives there. Where they are is made up; it isn't today's weather.
 * (Only double slashes in the shader: Cesium stumbles over the other kind of comment on a single line.)
 */
import {
  Cartesian2,
  Cartesian3,
  Cartesian4,
  Matrix4,
  PostProcessStage,
  PostProcessStageComposite,
  PostProcessStageSampleMode,
  Sampler,
  type Scene,
  Texture,
  TextureMagnificationFilter,
  TextureMinificationFilter,
  TextureWrap,
  Transforms,
} from './cesium';

type Point = InstanceType<typeof Cartesian3>;

/** What both passes need to know, and the shapes of the clouds. */
const COMMON = /* glsl */ `
  uniform sampler2D colorTexture;
  uniform sampler2D depthTexture;
  uniform sampler2D noises;
  uniform float night;
  // Extra strength of color, and of light against dark.
  uniform vec2 grade;
  // Nearest and farthest distance that the picture was drawn with.
  uniform vec2 reach;
  // Where the eye is over the noise, in meters east and north. Then how much cloud, and steps through it.
  uniform vec4 drift;
  uniform vec3 eastWC;
  uniform vec3 northWC;
  // Height of the water or land below.
  uniform float floor_;
  in vec2 v_textureCoordinates;

  const float EARTH = 6371000.0;
  const float LOW = 1700.0;
  const float HIGH = 3300.0;

  // Haze thins out by two thirds for every 1600 m. Clear air, which is blue, reaches higher.
  float along(float height, float rise, float away, float scale) {
    // How dense the air is at both ends, and on average in between.
    float a = max(height, 0.0) / scale;
    float b = max(height + rise * away + away * away / (2.0 * EARTH), 0.0) / scale;
    float average = abs(b - a) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
    return away * average;
  }

  // Smooth noise in space, from slices of one picture.
  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 uv = i.xy + vec2(37.0, 239.0) * i.z + f.xy;
    vec2 two = textureLod(noises, (uv + 0.5) / 256.0, 0.0).yx;
    return mix(two.x, two.y, f.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return textureLod(noises, (i + f + 0.5) / 256.0, 0.0).x;
  }

  // How much of the sky is covered here: fields of cloud with gaps between them.
  float cover(vec2 p) {
    float broad = noise2(p / 25600.0) * 0.55 + noise2(p / 9600.0 + 17.0) * 0.45;
    float heaps = noise2(p / 3200.0 + 5.0) * 0.62 + noise2(p / 1600.0 + 41.0) * 0.38;
    return smoothstep(1.10 - drift.z, 1.46 - drift.z, broad * 0.85 + heaps * 0.62);
  }
  float dense(vec3 p, float height, float detail) {
    float up = (height - LOW) / (HIGH - LOW);
    if (up <= 0.0 || up >= 1.0) return 0.0;
    float c = cover(p.xy);
    if (c <= 0.01) return 0.0;
    // Flat below, heaped above, and taller where there is more of it.
    float shape = smoothstep(0.0, 0.10, up) * (1.0 - smoothstep(0.25 + 0.6 * c, 0.40 + 0.6 * c, up));
    float d = c * shape;
    if (d <= 0.02) return 0.0;
    vec3 w = p + (noise3(p / 900.0) - 0.5) * vec3(520.0, 380.0, 160.0);
    float curl = noise3(w / 512.0) * 0.50 + noise3(w / 228.0 + 7.0) * 0.30;
    if (detail > 0.3) curl += noise3(p / 80.0 + 3.0) * 0.12;
    if (detail > 0.7) curl += noise3(p / 32.0) * 0.05;
    else curl += 0.025;
    // Firm at the foot, frayed toward the top.
    return clamp((d - (1.0 - curl) * mix(0.55, 0.86, up)) * 2.2, 0.0, 1.0);
  }

  float phase(float mu, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.0796; }

  // Distance to a height above the ground, over the curve of the Earth. Two crossings.
  vec2 crossing(float height, float rise, float level) {
    float b = rise + 1e-6;
    float a = (1.0 - rise * rise) / (2.0 * EARTH);
    float c = height - level;
    float root = b * b - 4.0 * a * c;
    if (root < 0.0) return vec2(-1.0);
    root = sqrt(root);
    float far = (-b + root) / (2.0 * a);
    float near = (-b - root) / (2.0 * a);
    return vec2(near, far);
  }

  vec3 graded(vec3 c) {
    // As film does: shadows have a toe, and bright parts roll off instead of clipping.
    c = max(c, 0.0);
    float gray = dot(c, vec3(0.3, 0.6, 0.1));
    float strong = max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b);
    c = max(mix(vec3(gray), c, 1.0 + grade.x * (1.0 - strong)), 0.0);
    vec3 bent = c * c * (3.0 - 2.0 * min(c, 1.0));
    c = mix(c, bent, grade.y);
    return c;
  }

`;

/** Where this dot of the picture looks, how far, and the light there. */
const SETUP = /* glsl */ `    float depth = texture(depthTexture, v_textureCoordinates).r;
    // Depth is stored as a logarithm, to be exact from a hand's breadth to the horizon.
    float ahead = exp2(depth * log2(reach.y - reach.x + 1.0)) - 1.0 + reach.x;
    vec4 through = czm_inverseProjection * vec4(v_textureCoordinates * 2.0 - 1.0, 0.0, 1.0);
    vec3 sight = through.xyz / -through.z;
    float away = length(sight * ahead);
    vec3 up = normalize(czm_viewerPositionWC);
    float height = czm_eyeHeight;
    bool sky = depth >= 1.0;
    vec3 ray = normalize(czm_inverseViewRotation * sight);
    vec3 sun = normalize(czm_inverseViewRotation * czm_lightDirectionEC);
    float rise = dot(ray, up);
    float high = dot(sun, up);
    float mu = dot(ray, sun);
    vec2 flat_ = vec2(dot(ray, eastWC), dot(ray, northWC));
    vec2 sunFlat = vec2(dot(sun, eastWC), dot(sun, northWC));
    float day = 1.0 - night;

    // Warm when it stands low.
    vec3 sunlight = mix(vec3(1.0, 0.58, 0.30), vec3(1.0, 0.95, 0.87), smoothstep(0.02, 0.45, high));
    vec3 dark = vec3(0.060, 0.082, 0.140);
    vec3 skyBlue = mix(vec3(0.42, 0.56, 0.78), dark, night);
    float sunward = pow(max(mu, 0.0), 6.0);
    vec3 white = mix(mix(vec3(0.70, 0.77, 0.86), sunlight, 0.18 + sunward * 0.5), dark, night);

`;

/** The clouds alone, at half the size. Disorder between dots hides the strides, and the next pass smooths it away. */
const CLOUDS = /* glsl */ `${COMMON}
  void main() {
    vec4 made = vec4(0.0);
${SETUP}
    if (drift.z > 0.0) {
      vec2 bottom = crossing(height, rise, LOW);
      vec2 top = crossing(height, rise, HIGH);
      float from = 0.0;
      float to = -1.0;
      if (height < LOW) { if (bottom.y > 0.0) { from = bottom.y; to = top.y; } }
      else if (height > HIGH) {
        if (top.x > 0.0) { from = top.x; to = bottom.x > 0.0 ? bottom.x : top.y; }
      }
      else { to = rise < 0.0 && bottom.x > 0.0 ? bottom.x : top.y; }
      float end = sky ? 260000.0 : away;
      to = min(to, end);
      if (to > from && from < 220000.0) {
        // Long strides through clear air, and short ones once a cloud is met.
        float count = drift.w;
        // Each dot of four by four begins at a depth of its own. Averaged over the sixteen, no stride shows.
        ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
        int mixed = cell.x ^ cell.y;
        int order = ((mixed & 1) << 3) | ((cell.y & 1) << 2) | (mixed & 2) | ((cell.y & 2) >> 1);
        float start = (float(order) + 0.5) / 16.0;
        // Strides grow with distance, as everything looks smaller there.
        float grow = 2.5 / count;
        float t = from + max(110.0, from * grow) * start;
        float coarse = 110.0;
        float fine = 34.0;
        bool near_ = false;
        float empty = 0.0;
        float before = 0.0;
        float left = 1.0;
        vec3 light = vec3(0.0);
        float seen = 0.0;
        float forward = mix(phase(mu, 0.72), phase(mu, -0.15), 0.45) * 6.0;
        float detail = 1.0 - smoothstep(9000.0, 60000.0, from);
        // On its way up or down an aircraft crosses the clouds. Pilots see gray then. Here the sky opens around it,
        // since a long flight takes minutes for it, and there would be no land to look at.
        float amid = smoothstep(LOW - 1100.0, LOW - 300.0, height) * (1.0 - smoothstep(HIGH + 300.0, HIGH + 1300.0, height));
        float flatness = length(flat_);
        #define SHUT(far) (amid * (0.30 + 0.70 * (1.0 - smoothstep(2500.0, 9000.0, (far) * flatness))))
        for (int i = 0; i < 128; i++) {
          if (float(i) >= count || t > to || left < 0.02) break;
          if (!near_) { coarse = max(110.0, t * grow); fine = coarse * 0.24; }
          float level = height + rise * t + t * t * (1.0 - rise * rise) / (2.0 * EARTH);
          vec3 p = vec3(drift.xy + flat_ * t, level);
          float d = max(0.0, dense(p, level, detail) - SHUT(t));
          if (d > 0.0 && !near_) {
            // Back to where exactly it begins.
            near_ = true;
            empty = 0.0;
            float clear = max(from, t - coarse);
            float inside = t;
            for (int k = 0; k < 5; k++) {
              float half_ = (clear + inside) * 0.5;
              float level_ = height + rise * half_ + half_ * half_ * (1.0 - rise * rise) / (2.0 * EARTH);
              if (dense(vec3(drift.xy + flat_ * half_, level_), level_, detail) > SHUT(half_)) inside = half_; else clear = half_;
            }
            t = inside;
            before = 0.0;
            continue;
          }
          float stride = near_ ? fine : coarse;
          if (d > 0.0) {
            empty = 0.0;
            // How much cloud lies toward the sun.
            float over = 0.0;
            float step_ = 60.0;
            float gone_ = 0.0;
            for (int j = 0; j < 4; j++) {
              gone_ += step_;
              vec3 q = p + vec3(sunFlat, high) * gone_;
              over += dense(q, q.z, 0.0) * step_;
              step_ *= 1.7;
            }
            float arrives = exp(-over * 0.0085) * 0.78 + exp(-over * 0.0018) * 0.22;
            // Edges turned to the sun are darker than what lies just inside.
            float powder = 1.0 - 0.45 * exp(-d * 7.0);
            float open = clamp((level - LOW) / (HIGH - LOW), 0.0, 1.0);
            vec3 around = mix(vec3(0.46, 0.54, 0.66), vec3(0.74, 0.82, 0.93), open);
            vec3 lit = sunlight * arrives * powder * (0.72 + forward * 0.40) + around * 0.38;
            // Thin edges glow when the sun is behind them.
            lit += sunlight * pow(max(mu, 0.0), 8.0) * exp(-over * 0.006) * (1.0 - d) * 0.8;
            // The shoulder of film (ACES), so that white keeps its shape.
            lit = clamp(lit * (2.51 * lit + 0.03) / (lit * (2.43 * lit + 0.59) + 0.14), 0.0, 1.0) * 1.06;
            lit = mix(lit, lit * vec3(0.10, 0.13, 0.20), night);
            float gone = 1.0 - exp(-(d + before) * 0.5 * stride * 0.0095);
            light += left * gone * lit;
            seen += left * gone * t;
            left *= 1.0 - gone;
            before = d;
          } else if (near_) {
            before = 0.0;
            empty += stride;
            if (empty > coarse * 1.4) near_ = false;
          }
          t += stride;
        }
        float covered = 1.0 - left;
        if (covered > 0.001) {
          float mean = seen / covered;
          float veil = 1.0 - exp(-along(height, rise, mean, 5200.0) * 0.0000115);
          vec3 cloud = mix(light / covered, white, veil * 0.92);
          float fades = 1.0 - smoothstep(120000.0, 220000.0, mean);
          made = vec4(cloud, 1.0) * covered * fades;
        }
      }
    }
    out_FragColor = made;
  }
`;

/** Everything else, with the clouds laid in between. */
const SHADER = /* glsl */ `${COMMON}
  uniform sampler2D cloudTexture;
  // Lamps of the aircraft and the openings of its engines, from the eye, and how strong each is.
  uniform vec4 lamp0, lamp1, lamp2, lamp3, lamp4, lamp5, lamp6, lamp7, lamp8, lamp9;
  uniform vec4 trail0, trail1, trail2, trail3;
  uniform vec3 ahead_;

  // What a lamp does in a lens: a bright point, a halo, and a faint wide glare.
  vec3 lampGlow(vec4 lamp, vec3 color, vec3 ray, float pixel) {
    if (lamp.w <= 0.0) return vec3(0.0);
    float far = length(lamp.xyz);
    vec3 dir = lamp.xyz / far;
    float off = length(ray - dir);
    if (off > pixel * 260.0) return vec3(0.0);
    // Hidden behind a wing or the fuselage it shows nothing.
    vec4 at = czm_projection * vec4(czm_viewRotation * lamp.xyz, 1.0);
    vec2 spot = at.xy / at.w * 0.5 + 0.5;
    float deep = texture(depthTexture, clamp(spot, 0.001, 0.999)).r;
    float here = -(czm_viewRotation * lamp.xyz).z;
    float seen = exp2(deep * log2(reach.y - reach.x + 1.0)) - 1.0 + reach.x;
    float free = deep >= 1.0 ? 1.0 : smoothstep(here - 2.2, here - 1.2, seen);
    float size = pixel * 1.5 + 0.10 / far;
    float strong = lamp.w * free;
    float a = off / size;
    return (color * (exp(-a * 0.42) * 0.55 + 0.050 / (1.0 + a * a * 0.010)) + mix(color, vec3(1.0), 0.75) * exp(-a * a * 0.8)) * strong;
  }

  // How much of the light a trail of ice behind one engine takes away: thin at first, wider and softer far behind.
  float trailCover(vec4 trail, vec3 ray, float away, bool sky) {
    if (trail.w <= 0.0) return 0.0;
    vec3 back = -ahead_;
    float b = dot(ray, back);
    float bent = max(1.0 - b * b, 0.0004);
    float d = -dot(ray, trail.xyz);
    float e = -dot(back, trail.xyz);
    float s = clamp((e - b * d) / bent, 0.0, 16000.0);
    vec3 at = trail.xyz + back * s;
    float t = max(dot(ray, at), 0.0);
    if (!sky && t > away) return 0.0;
    float wide = 0.75 + 0.085 * pow(s, 0.74);
    float puff = noise2(vec2(s / (7.0 + s * 0.02), wide)) * 0.7 + noise2(vec2(s / (24.0 + s * 0.05), 9.0)) * 0.6;
    float near2 = length(ray * t - at) / (wide * (0.78 + 0.42 * puff));
    // Water only freezes some way behind the engine.
    float begins = smoothstep(18.0, 70.0, s);
    float much = exp(-near2 * near2 * 1.6) * begins * (1.0 - smoothstep(6000.0, 16000.0, s)) / sqrt(max(sqrt(bent), 0.10));
    return (1.0 - exp(-much * (0.85 + 0.55 * puff))) * trail.w;
  }

  // Smoothed, but never across the edge of something close by.
  vec4 clouds(float away) {
    vec2 one = 2.0 / czm_viewport.zw;
    vec4 sum = vec4(0.0);
    float all_ = 0.0001;
    for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) {
      vec2 at = v_textureCoordinates + (vec2(float(x), float(y)) - 1.5) * one;
      float there = exp2(texture(depthTexture, at).r * log2(reach.y - reach.x + 1.0)) - 1.0 + reach.x;
      float same = (there < 1200.0) == (away < 1200.0) ? 1.0 : 0.0;
      sum += texture(cloudTexture, at) * same;
      all_ += same;
    }
    return sum / all_;
  }

  void main() {
    vec4 color = texture(colorTexture, v_textureCoordinates);
    // No lens draws every dot apart from its neighbor. What is crisp to the last dot looks like a drawing.
    vec2 dot_ = 1.0 / czm_viewport.zw;
    vec3 beside = (texture(colorTexture, v_textureCoordinates + vec2(dot_.x, 0.0)).rgb + texture(colorTexture, v_textureCoordinates - vec2(dot_.x, 0.0)).rgb
      + texture(colorTexture, v_textureCoordinates + vec2(0.0, dot_.y)).rgb + texture(colorTexture, v_textureCoordinates - vec2(0.0, dot_.y)).rgb) * 0.25;
    vec3 across = (texture(colorTexture, v_textureCoordinates + dot_).rgb + texture(colorTexture, v_textureCoordinates - dot_).rgb
      + texture(colorTexture, v_textureCoordinates + vec2(dot_.x, -dot_.y)).rgb + texture(colorTexture, v_textureCoordinates + vec2(-dot_.x, dot_.y)).rgb) * 0.25;
    color.rgb = color.rgb * 0.40 + beside * 0.38 + across * 0.22;
${SETUP}
    // From space the globe has its own air.
    if (height > 300000.0) {
      out_FragColor = vec4(graded(color.rgb), color.a);
      return;
    }
    if (sky) {
      // Deep blue overhead and pale at the horizon. The higher the eye, the less air is left above it.
      float dip = sqrt(max(height, 0.0) * 2.0 / EARTH);
      float e = max(rise + dip, 0.0);
      float thin = clamp(height / 13000.0, 0.0, 1.0);
      vec3 low = mix(vec3(0.70, 0.81, 0.92), sunlight, 0.10 + 0.55 * sunward * (1.0 - smoothstep(0.0, 0.5, high)));
      vec3 middle = mix(vec3(0.34, 0.57, 0.86), vec3(0.24, 0.46, 0.79), thin);
      vec3 zenith = mix(vec3(0.13, 0.32, 0.66), vec3(0.045, 0.14, 0.40), thin);
      vec3 blue = mix(low, middle, 1.0 - exp(-e * mix(4.5, 8.0, thin)));
      blue = mix(blue, zenith, 1.0 - exp(-e * mix(0.9, 1.7, thin)));
      // The colors of dusk lie low, and strongest where the sun went down.
      float dusk = exp(-pow((high + 0.015) / 0.13, 2.0));
      float side = 0.30 + 0.70 * pow(0.5 + 0.5 * dot(normalize(flat_ + 1e-5), normalize(sunFlat + 1e-5)), 2.0);
      vec3 ember = mix(vec3(1.0, 0.52, 0.24), vec3(0.78, 0.46, 0.52), smoothstep(0.02, 0.22, e));
      vec3 dim = mix(vec3(0.085, 0.112, 0.180), vec3(0.014, 0.022, 0.050), 1.0 - exp(-e * 3.2));
      vec3 q = ray * 190.0;
      vec3 cell = floor(q + 0.5);
      float luck = fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      float star = step(0.986, luck) * smoothstep(0.30, 0.0, length(q - cell)) * (0.3 + 0.7 * fract(luck * 917.0));
      dim += vec3(0.80, 0.87, 1.0) * star * smoothstep(0.03, 0.25, e);
      blue = mix(blue * mix(1.0, 0.72, dusk), dim, night);
      color.rgb = mix(blue, ember, dusk * side * exp(-e * 5.5) * 0.92);
    }
    if (!sky) {
      // A low sun colors everything. By night only what shines by itself keeps its color.
      color.rgb *= mix(vec3(1.0), sunlight * 1.10, (1.0 - smoothstep(0.03, 0.34, high)) * day * 0.36);
      float shines = smoothstep(0.30, 0.62, max(color.r, max(color.g, color.b)));
      color.rgb *= mix(vec3(1.0), vec3(1.45, 1.70, 2.15), night * (1.0 - shines));
      vec2 ground = drift.xy + flat_ * away;
      float below = height + rise * away + away * away / (2.0 * EARTH);
      // Shadows of the clouds, cast along the sunlight.
      if (drift.z > 0.0 && below < LOW) {
        vec2 fallen = ground + sunFlat / max(high, 0.12) * (LOW + 350.0 - below);
        float shade = cover(fallen) * smoothstep(120000.0, 40000.0, away);
        color.rgb *= mix(vec3(1.0), vec3(0.50, 0.56, 0.66), shade * day * 0.85);
      }
      // Water mirrors sky and sun. It is told by its color, as no source says where it is.
      float wet = smoothstep(0.02, 0.09, color.b - color.r) * smoothstep(0.0, 0.05, color.b - color.g * 0.82) * (1.0 - smoothstep(0.30, 0.5, color.g));
      // Close by, blue paint and blue shadows aren't water: there it has to lie as low as the ground does.
      float flat2 = 1.0 - smoothstep(1.0, 3.0, below - floor_);
      wet *= max(flat2, smoothstep(5000.0, 9000.0, height - floor_)) * step(-30.0, below - floor_);
      if (wet > 0.0 && below < 1200.0) {
        float calm = smoothstep(20000.0, 1500.0, away);
        vec2 ripple = (vec2(noise2(ground / 9.0), noise2(ground / 9.0 + 31.0)) - 0.5) * 0.10 * calm + (vec2(noise2(ground / 140.0), noise2(ground / 140.0 + 11.0)) - 0.5) * 0.07;
        vec3 face = normalize(up + eastWC * ripple.x + northWC * ripple.y);
        float glance = pow(1.0 - max(dot(-ray, face), 0.0), 5.0);
        // Photos of the sea differ from square to square. Its own color doesn't, but for shallows and long swells.
        float swell = noise2(ground / 2600.0) * 0.6 + noise2(ground / 700.0) * 0.4;
        vec3 sea = mix(vec3(0.030, 0.095, 0.175), vec3(0.050, 0.150, 0.235), swell) * mix(1.0, 0.12, night);
        float shallow = smoothstep(0.24, 0.42, color.g);
        color.rgb = mix(color.rgb, sea, wet * 0.82 * (1.0 - shallow));
        color.rgb = mix(color.rgb, skyBlue * 0.92, wet * clamp(0.03 + glance, 0.0, 0.8));
        vec3 halfway = normalize(sun - ray);
        float facing = max(dot(face, halfway), 0.0);
        color.rgb += sunlight * wet * day * (pow(facing, 420.0) * 1.1 + pow(facing, 60.0) * 0.13);
      }
    }

    // The haze and the clear blue air.
    float reachAir = sky ? 0.0 : away;
    float haze = 1.0 - exp(-along(height, rise, reachAir, 1600.0) * 0.000021);
    float clear = 1.0 - exp(-along(height, rise, reachAir, 8000.0) * 0.0000068);
    color.rgb = mix(color.rgb, skyBlue, clear * 0.86);
    color.rgb = mix(color.rgb, white, haze * 0.92);

    if (drift.z > 0.0) {
      vec4 cloud = clouds(away);
      color.rgb = color.rgb * (1.0 - cloud.a) + cloud.rgb;
    }
    // Trails of ice behind the engines, in cold air.
    float kept = (1.0 - trailCover(trail0, ray, away, sky)) * (1.0 - trailCover(trail1, ray, away, sky)) * (1.0 - trailCover(trail2, ray, away, sky)) * (1.0 - trailCover(trail3, ray, away, sky));
    vec3 ice = mix(mix(vec3(0.80, 0.86, 0.94), sunlight, 0.55 + 0.3 * sunward), vec3(0.13, 0.16, 0.24), night);
    color.rgb = mix(ice, color.rgb, kept);

    // Landing lights reach the ground ahead.
    if (!sky && night > 0.0 && lamp8.w + lamp9.w > 0.0) {
      vec3 beam = ray * away - (lamp8.xyz + lamp9.xyz) * 0.5;
      float long_ = length(beam);
      float cone = smoothstep(0.90, 0.985, dot(beam / max(long_, 1.0), normalize(ahead_ - up * 0.10)));
      color.rgb += (color.rgb * 3.2 + 0.02) * vec3(1.0, 0.95, 0.86) * cone * night / (1.0 + long_ * long_ / 9000.0) * smoothstep(12.0, 40.0, long_)
        // Its own nose stands in front of the lamps, not in their light.
        * (1.0 - smoothstep(0.8, 2.6, height + rise * away - floor_ - max(0.0, long_ - 55.0) * 2.0));
    }
    float pixel = length(dFdx(ray));
    vec3 red = vec3(1.0, 0.07, 0.03), green = vec3(0.04, 1.0, 0.30), white2 = vec3(0.88, 0.94, 1.0);
    color.rgb += lampGlow(lamp0, red, ray, pixel) + lampGlow(lamp1, green, ray, pixel) + lampGlow(lamp2, white2, ray, pixel)
      + lampGlow(lamp3, white2, ray, pixel) + lampGlow(lamp4, white2, ray, pixel) + lampGlow(lamp5, white2, ray, pixel)
      + lampGlow(lamp6, red, ray, pixel) + lampGlow(lamp7, red, ray, pixel)
      + lampGlow(lamp8, vec3(1.0, 0.95, 0.85), ray, pixel) + lampGlow(lamp9, vec3(1.0, 0.95, 0.85), ray, pixel);

    // Light scattered in the lens around the sun.
    color.rgb += sunlight * day * (pow(max(mu, 0.0), 900.0) * 0.5 + pow(max(mu, 0.0), 32.0) * 0.07) * (sky ? 1.0 : 0.35);

    // Lamps, metal in the sun and bright clouds bleed a little into what surrounds them, as in any lens.
    vec3 bleed = vec3(0.0);
    for (int i = 0; i < 14; i++) {
      float turn = float(i) * 2.39996;
      float far_ = sqrt(float(i) + 0.6) * 3.4;
      vec3 near2 = texture(colorTexture, v_textureCoordinates + vec2(cos(turn), sin(turn)) * far_ / czm_viewport.zw).rgb;
      bleed += near2 * smoothstep(0.93, 1.0, max(near2.r, max(near2.g, near2.b))) * exp(-float(i) * 0.13);
    }
    color.rgb += bleed * 0.026 * (1.0 + night * 1.6);

    color.rgb = graded(color.rgb);
    // A lens is a little darker toward its corners, and no sensor is free of grain.
    vec2 off = v_textureCoordinates - 0.5;
    color.rgb *= 1.0 - dot(off, off) * 0.13;
    float grain = fract(sin(dot(gl_FragCoord.xy + fract(czm_frameNumber * 0.137) * 91.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    color.rgb += grain * 0.005;
    out_FragColor = vec4(clamp(color.rgb, 0.0, 1.0), color.a);
  }
`;

/** All in the directions of the Earth. The fourth number says how strong it is. */
export interface Outside {
  ahead: InstanceType<typeof Cartesian3>;
  /** Left and right wing tip, tail; strobes left, right, tail; beacons above, below; landing lights left, right. */
  lamps: InstanceType<typeof Cartesian4>[];
  trails: InstanceType<typeof Cartesian4>[];
}

interface Frustums {
  _view?: { frustumCommandsList?: { near: number; far: number }[] };
}

/** 256 by 256 random values. The second channel is the first, shifted, so that one look gives two slices. */
function noise(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  const image = pen.createImageData(256, 256);
  // Always the same clouds, wherever the sequence begins.
  let seed = 20_261_224;
  const values = Array.from({ length: 65_536 }, () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * 256);
  });
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const i = y * 256 + x;
      image.data[i * 4] = values[i] as number;
      image.data[i * 4 + 1] = values[((y - 239 + 256) % 256) * 256 + ((x - 37 + 256) % 256)] as number;
      image.data[i * 4 + 3] = 255;
    }
  pen.putImageData(image, 0, 0);
  return canvas;
}

export interface AirLook {
  night: () => number;
  /** The aircraft's lamps and trails, seen from the eye. */
  outside: () => Outside;
  grade: () => [number, number];
  /** How much of the sky clouds cover, from 0 to 1. */
  clouds: () => number;
  /** Height of the lowest ground around, in meters. */
  floor: () => number;
  /** Steps through the clouds. More is finer and slower. */
  steps: number;
}

/** After so many meters the noise repeats, at every size that is used. */
const REPEATS = 256 * 25_600;

export function air(scene: Scene, look: AirLook): PostProcessStageComposite {
  const noises = new Texture({
    context: (scene as unknown as { context: unknown }).context,
    source: noise(),
    sampler: new Sampler({
      wrapS: TextureWrap.REPEAT,
      wrapT: TextureWrap.REPEAT,
      minificationFilter: TextureMinificationFilter.LINEAR,
      magnificationFilter: TextureMagnificationFilter.LINEAR,
    }),
  });
  // Moves along with the eye, in steps small enough to stay exact.
  const at = { east: 0, north: 0 };
  const [east, north] = [new Cartesian3(1, 0, 0), new Cartesian3(0, 1, 0)];
  let before: Point | undefined;
  let frame = -1;
  const follow = () => {
    const now = (scene as unknown as { frameState: { frameNumber: number } }).frameState.frameNumber;
    if (now === frame) return;
    frame = now;
    const eye = scene.camera.positionWC;
    const local = Transforms.eastNorthUpToFixedFrame(eye);
    const axis = (index: number, result: Point) => {
      const column = Matrix4.getColumn(local, index, new Cartesian4());
      return Cartesian3.fromElements(column.x, column.y, column.z, result);
    };
    axis(0, east);
    axis(1, north);
    if (before) {
      const moved = Cartesian3.subtract(eye, before, new Cartesian3());
      at.east = (at.east + Cartesian3.dot(moved, east)) % REPEATS;
      at.north = (at.north + Cartesian3.dot(moved, north)) % REPEATS;
    }
    before = Cartesian3.clone(eye);
  };
  const uniforms = {
    noises: () => noises,
    night: look.night,
    grade: () => new Cartesian2(...look.grade()),
    drift: () => {
      follow();
      return new Cartesian4(at.east, at.north, look.clouds(), look.steps);
    },
    eastWC: () => east,
    northWC: () => north,
    floor_: look.floor,
    reach: () => {
      // Not described by Cesium: the slices of distance that it draws one after the other.
      const slices = (scene as unknown as Frustums)._view?.frustumCommandsList;
      const near = slices?.at(-1)?.near ?? 1;
      const far = slices?.[0]?.far ?? 5e8;
      return new Cartesian2(near, far);
    },
  };
  const clouds = new PostProcessStage({
    name: 'aeroflow_clouds',
    fragmentShader: CLOUDS,
    textureScale: 0.5,
    sampleMode: PostProcessStageSampleMode.LINEAR,
    uniforms,
  });
  const all = new PostProcessStage({
    name: 'aeroflow_air',
    fragmentShader: SHADER,
    uniforms: {
      ...uniforms,
      cloudTexture: 'aeroflow_clouds',
      ahead_: () => look.outside().ahead,
      ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`lamp${i}`, () => look.outside().lamps[i]])),
      ...Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`trail${i}`, () => look.outside().trails[i]])),
    },
  });
  return new PostProcessStageComposite({ name: 'aeroflow_sky', stages: [clouds, all], inputPreviousStageTexture: false });
}
