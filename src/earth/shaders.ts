/**
 * Sunlight in air, worked out along the line of sight (single scattering: Rayleigh for the
 * blue of the sky, Mie for the haze around the sun). The Earth has a radius of 1. The air is
 * three times as deep as it really is, and three times thinner to make up for it: true to
 * scale it would be a hairline.
 */
const AIR = /* glsl */ `
  uniform vec3 sun, air;
  /** A hue for everything and how much of it. Below zero: stronger colors instead. */
  uniform vec4 tone;
  const float TOP = 1.032;
  const float HR = 0.0040;
  const float HM = 0.0016;
  const vec3 RAYLEIGH = vec3(12.3, 28.7, 70.3);
  /** What the air takes away. Ozone takes mostly green, which is why dusk is not yellow-green. */
  const vec3 LOST = RAYLEIGH + vec3(3.0, 13.0, 0.5);
  const float MIE = 9.0;
  const float G = 0.76;
  const float SUNLIGHT = 17.0;

  /** Near and far crossing of a sphere around the middle. */
  vec2 crossing(vec3 from, vec3 ray, float radius) {
    float b = dot(from, ray);
    float d = b * b - dot(from, from) + radius * radius;
    if (d < 0.0) return vec2(1.0, -1.0);
    d = sqrt(d);
    return vec2(-b - d, -b + d);
  }

  /** How much air lies between a point and space. An approximation of Chapman's function. */
  float depthToSpace(float radius, float mu, float scale) {
    float x = radius / scale;
    float c = sqrt(x * 1.5708);
    float dense = exp(max(1.0 - radius, -0.002) / scale) * scale;
    if (mu >= 0.0) return dense * c / ((c - 1.0) * mu + 1.0);
    float lowest = sqrt(max(1.0 - mu * mu, 0.0)) * x;
    float over = 2.0 * sqrt(lowest * 1.5708) * exp(min(x - lowest, 40.0));
    return dense * max(over - c / ((c - 1.0) * -mu + 1.0), 0.0);
  }

  /** The part of the sunlight that arrives here. */
  vec3 sunlightAt(vec3 place) {
    float radius = length(place);
    float mu = dot(place, sun) / radius;
    // Behind the Earth there is none. Soft, as the sun is not a point.
    float horizon = -sqrt(max(1.0 - 1.0 / (radius * radius), 0.0));
    float seen = smoothstep(horizon - 0.035, horizon + 0.035, mu);
    mu = max(mu, horizon);
    return seen * exp(-LOST * depthToSpace(radius, mu, HR) - MIE * 1.1 * depthToSpace(radius, mu, HM));
  }

  /** Light the air adds between two points. 'through' is what remains of the light behind it. */
  vec3 airlight(vec3 from, vec3 ray, float near, float far, out vec3 through) {
    const int STEPS = 12;
    float stride = (far - near) / float(STEPS);
    vec2 passed = vec2(0.0);
    vec3 blue = vec3(0.0);
    vec3 haze = vec3(0.0);
    for (int i = 0; i < STEPS; i++) {
      vec3 place = from + ray * (near + (float(i) + 0.5) * stride);
      float above = max(length(place) - 1.0, 0.0);
      vec2 dense = vec2(exp(-above / HR), exp(-above / HM)) * stride;
      passed += dense * 0.5;
      vec3 light = sunlightAt(place) * exp(-LOST * passed.x - MIE * 1.1 * passed.y);
      passed += dense * 0.5;
      blue += light * dense.x;
      haze += light * dense.y;
    }
    through = exp(-LOST * passed.x - MIE * 1.1 * passed.y);
    float mu = dot(ray, sun);
    float rayleigh = 0.0597 * (1.0 + mu * mu);
    float mie = 0.0796 * (1.0 - G * G) / pow(max(1.0 + G * G - 2.0 * G * mu, 0.001), 1.5);
    vec3 made = (blue * RAYLEIGH * rayleigh + haze * MIE * mie) * SUNLIGHT;
    // The theme colors the air a little, whatever the physics says.
    vec3 tint = air / max(dot(air, vec3(0.3, 0.5, 0.2)), 0.05);
    return made * mix(vec3(1.0), tint, 0.3);
  }

  /** As film does: bright parts lose contrast instead of clipping. */
  vec3 develop(vec3 light) {
    light *= 0.92;
    vec3 made = clamp((light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14), 0.0, 1.0);
    float gray = dot(made, vec3(0.3, 0.6, 0.1));
    if (tone.a < 0.0) return clamp(mix(vec3(gray), made, 1.0 - tone.a), 0.0, 1.0);
    return clamp(mix(made, gray * tone.rgb, tone.a), 0.0, 1.0);
  }
`;

const place = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPlace;
  void main() {
    vUv = uv;
    vPlace = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const surfaceVertex = place;
export const airVertex = place;

export const surfaceFragment = /* glsl */ `
  uniform sampler2D dayMap, lightMap, waterMap, heightMap, cloudMap;
  uniform float cloudy, drift;
  varying vec2 vUv;
  varying vec3 vPlace;
  ${AIR}

  float cloudAt(vec2 uv) {
    float c = texture2D(cloudMap, vec2(uv.x + drift, uv.y)).r;
    return smoothstep(0.04, 0.92, c) * cloudy;
  }

  void main() {
    vec3 up = normalize(vPlace);
    vec3 view = normalize(cameraPosition - vPlace);
    float height = dot(up, sun);

    float flat_ = max(length(up.xz), 0.02);
    vec3 east = vec3(up.z, 0.0, -up.x) / flat_;
    vec3 north = cross(up, east);
    vec2 sunward = vec2(dot(sun, east) / flat_ / 6.2832, dot(sun, north) / 3.1416);

    // Mountains catch the light on the side that faces the sun.
    vec2 texel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    float hx = texture2D(heightMap, vUv + vec2(texel.x, 0.0)).r - texture2D(heightMap, vUv - vec2(texel.x, 0.0)).r;
    float hy = texture2D(heightMap, vUv + vec2(0.0, texel.y)).r - texture2D(heightMap, vUv - vec2(0.0, texel.y)).r;
    vec3 normal = normalize(up - 1.7 * (east * hx + north * hy));

    float water = texture2D(waterMap, vUv).r;
    vec3 ground = texture2D(dayMap, vUv).rgb;
    float gray = dot(ground, vec3(0.3, 0.6, 0.1));
    ground = max(mix(vec3(gray), ground, 1.18), 0.0);
    // The picture shows the sea floor. From above, open sea is darker than that.
    ground = mix(ground, ground * vec3(0.5, 0.62, 0.72), water);

    float cloud = cloudAt(vUv);
    float shadow = cloudAt(vUv + sunward * 0.0045);
    // Clouds have a bright side and a dark one as well.
    float relief = clamp((cloud - cloudAt(vUv + sunward * 0.0016)) * 1.1, -0.35, 0.35);

    vec3 sunlight = sunlightAt(vPlace * 1.0005) * SUNLIGHT * 0.2;
    // Light from the sky itself reaches into shadows and a little past sunset.
    vec3 skylight = vec3(0.10, 0.17, 0.30) * smoothstep(-0.16, 0.3, height);

    float lit = max(dot(normal, sun), 0.0);
    vec3 color = ground * (sunlight * lit * (1.0 - shadow * 0.62) + skylight);

    // The sea mirrors the sun, broken up by waves, and the sky toward the edge.
    vec3 halfway = normalize(sun + view);
    float facing = max(dot(up, halfway), 0.0);
    float grazing = pow(1.0 - max(dot(up, view), 0.0), 5.0);
    float mirror = pow(facing, 520.0) * 0.5 + pow(facing, 70.0) * 0.06;
    color += water * (1.0 - shadow * 0.8) *
      (sunlight * mirror * (0.6 + 2.0 * grazing) + skylight * grazing * 0.6);

    vec3 white = sunlight * (max(height, 0.0) * 0.82 + 0.03) * (1.0 + relief) + skylight * 0.8;
    color = mix(color, white, cloud * 0.94);

    // Cities, with a soft glow from the smaller copies of the same picture.
    float dark = 1.0 - smoothstep(-0.13, 0.03, height);
    if (dark > 0.0) {
      float lamps = texture2D(lightMap, vUv).r;
      float glow = texture2D(lightMap, vUv, 2.5).r * 0.5 + texture2D(lightMap, vUv, 4.5).r * 0.5;
      vec3 lampColor = mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.80, 0.52), lamps);
      vec3 night = lampColor * lamps * 1.9 + vec3(1.0, 0.45, 0.14) * glow * 0.42;
      // A full moon's worth of blue, so land, sea and clouds can still be told apart.
      vec3 moon = vec3(0.045, 0.068, 0.125);
      night *= 1.0 - cloud * 0.8;
      // Eyes see hardly any color by moonlight. A desert in its own color would look like day.
      vec3 dim = mix(vec3(dot(ground, vec3(0.3, 0.6, 0.1))), ground, 0.2);
      night += mix(dim * moon * 0.9, moon * 0.42, cloud) + vec3(0.0010, 0.0022, 0.0056);
      color += night * dark;
    }

    vec3 ray = -view;
    vec2 span = crossing(cameraPosition, ray, TOP);
    vec3 through;
    vec3 added = airlight(cameraPosition, ray, max(span.x, 0.0), distance(cameraPosition, vPlace), through);
    // City lights would drown at the edge if all of the air counted.
    color = color * mix(vec3(1.0), through, 0.7) + added * mix(0.5, 1.0, grazing);

    gl_FragColor = vec4(develop(color), 1.0);
    #include <colorspace_fragment>
  }
`;

/** The air beside the Earth, against the sky. */
export const airFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPlace;
  ${AIR}
  void main() {
    vec3 ray = normalize(vPlace - cameraPosition);
    vec2 span = crossing(cameraPosition, ray, TOP);
    vec3 closest = cameraPosition - ray * dot(cameraPosition, ray);
    float above = max(length(closest) - 1.0, 0.0);
    float height = dot(normalize(closest), sun);
    vec3 color = vec3(0.0);
    if (span.y > span.x) {
      vec3 through;
      color = airlight(cameraPosition, ray, max(span.x, 0.0), span.y, through);
    }
    // The faint bloom that an eye or a lens adds around something this bright.
    color += mix(vec3(0.25, 0.5, 1.0), air, 0.5) * smoothstep(-0.25, 0.6, height) *
      (exp(-above * 26.0) * 0.085 + exp(-above * 8.0) * 0.025) * (1.0 - smoothstep(0.2, 0.27, above));
    // Airglow: the night side has a thin edge as well.
    color += vec3(0.05, 0.11, 0.17) * exp(-above / 0.0045) * 0.22;
    gl_FragColor = vec4(develop(color), 1.0);
    #include <colorspace_fragment>
    gl_FragColor.a = max(max(gl_FragColor.r, gl_FragColor.g), gl_FragColor.b);
  }
`;
