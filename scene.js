{
const SHADER = `#version 300 es
precision highp float;
out vec4 frag;

uniform vec2 uRes;
uniform vec4 uBody; // yaw, lean, roll, rise
uniform vec3 uHead; // yaw, pitch, tilt
uniform vec2 uGaze; // right, up
uniform vec3 uLid; // how open the top is, how open the bottom is, slant
uniform vec3 uWingL; // out, forward, spread
uniform vec3 uWingR;
uniform vec4 uLamp; // position in the body, brightness
uniform vec4 uLive; // beak open, crest up, tail lift, breath

const vec3 NECK = vec3(0., 1.42, .02);
const vec3 HEAD = vec3(0., 1.92, .14);
const vec3 HIP = vec3(0., .42, 0.);

mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

float ellipsoid(vec3 p, vec3 r) {
  float a = length(p / r), b = length(p / (r * r));
  return a * (a - 1.) / max(b, 1e-4);
}
float capsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 q = p - a, d = b - a;
  return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r;
}
float taper(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 q = p - a, d = b - a;
  float h = clamp(dot(q, d) / dot(d, d), 0., 1.);
  return (length(q - d * h) - mix(r1, r2, h)) * .92;
}
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}

vec3 toStand(vec3 p) {
  p.xz = rot(uBody.x) * p.xz;
  return p;
}
vec3 toBody(vec3 p) {
  p.y -= uBody.w;
  p -= HIP;
  p.yz = rot(uBody.y) * p.yz;
  p.xy = rot(uBody.z) * p.xy;
  return p + HIP;
}
vec3 toHead(vec3 p) {
  p -= NECK;
  p.xy = rot(uHead.z) * p.xy;
  p.yz = rot(uHead.y) * p.yz;
  p.xz = rot(uHead.x) * p.xz;
  return p + NECK;
}

float wing(vec3 p, float side, vec3 w) {
  p.x *= side;
  p -= vec3(.435, 1.38, -.04);
  p.xy = rot(w.x + .16) * p.xy;
  p.yz = rot(.34 - w.y) * p.yz;
  float d = ellipsoid(p - vec3(.05, -.30, 0.), vec3(.115, .46, .35));
  for (int i = 0; i < 3; i++) {
    vec3 q = p - vec3(.05, -.38, -.05);
    q.yz = rot((float(i) - 1.) * (.16 + w.z * .34) + .06) * q.yz;
    d = smin(d, ellipsoid(q - vec3(0., -.44, 0.), vec3(.05, .42 - .06 * float(i), .115)), .03);
  }
  return d;
}

float crest(vec3 h) {
  vec3 p = h - vec3(0., 2.34, .10);
  float d = 9.;
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    vec3 q = p + vec3(0., .05, .09 * f);
    q.xy = rot((f - 1.) * -.34 * (.35 + .65 * uLive.y)) * q.xy;
    q.yz = rot(-mix(1.25 + .10 * f, -.05 + .30 * f, uLive.y)) * q.yz;
    float bend = max(q.y, 0.);
    q.z += bend * bend * .28;
    d = min(d, ellipsoid(q - vec3(0., .30 - .03 * f, 0.), vec3(.075, .33 - .035 * abs(f - 1.), .050)));
  }
  return d;
}

float tail(vec3 p) {
  p -= vec3(0., .74, -.42);
  p.yz = rot(uLive.z - 1.02) * p.yz;
  p.x = abs(p.x);
  float d = ellipsoid(p - vec3(0., .84, 0.), vec3(.125, .86, .035));
  vec3 q = p;
  q.xy = rot(.24) * q.xy;
  return min(d, ellipsoid(q - vec3(.03, .76, .02), vec3(.115, .76, .03)));
}

float legs(vec3 p) {
  p.x = abs(p.x) - .21;
  float d = capsule(p, vec3(0., .50, .02), vec3(.01, .05, .06), .032);
  vec3 q = vec3(abs(p.x - .01), p.y, p.z);
  d = min(d, taper(q, vec3(0., .05, .06), vec3(.12, .028, .27), .032, .022));
  d = min(d, taper(p, vec3(.01, .05, .06), vec3(.01, .028, .32), .032, .022));
  return min(d, taper(p, vec3(.01, .05, .06), vec3(.01, .028, -.10), .032, .022));
}

vec2 beak(vec3 h) {
  float open = uLive.x;
  vec3 p = h - vec3(0., 1.83, .52);
  vec3 u = p;
  u.yz = rot(-open * .16) * u.yz;
  u.y += u.z * u.z * .30;
  float top = taper(u * vec3(1., 1.15, 1.), vec3(0., .045, .0), vec3(0., -.01, .50), .125, .012);
  vec3 l = p;
  l.z += .14;
  l.yz = rot(open * .46) * l.yz;
  float low = taper(l * vec3(1., 1.3, 1.), vec3(0., -.050, .04), vec3(0., -.056, .51), .112, .014);
  float d = min(top, low);
  float glow = ellipsoid(p - vec3(0., -.035 - .045 * open, .03), vec3(.098, .03 + .085 * open, .135));
  return glow < d ? vec2(glow, 8.) : vec2(d, 3.);
}

vec3 eyeCentre(float side) { return HEAD + vec3(side * .285, .075, .315); }
const float EYE = .150;

vec2 near(vec2 a, vec2 b) { return a.x < b.x ? a : b; }

vec2 map(vec3 world) {
  vec3 s = toStand(world);
  vec3 b = toBody(s);
  vec3 h = toHead(b);

  float swell = 1. + uLive.w * .018;
  vec3 t = b - vec3(0., .98, .02);
  t.yz = rot(-.30) * t.yz;
  float body = ellipsoid(t, vec3(.545, .66, .56) * swell);
  body = smin(body, ellipsoid(b - vec3(0., 1.12, .20), vec3(.43, .44, .40) * swell), .25);
  float head = ellipsoid(h - HEAD, vec3(.53, .485, .50));
  head = smin(head, length(h - vec3(0., 1.80, .40)) - .19, .18);
  vec2 r = vec2(smin(body, head, .30), 1.);

  float side = b.x < 0. ? -1. : 1.;
  r = near(r, vec2(wing(b, side, side < 0. ? uWingL : uWingR), 5.));
  r = near(r, vec2(tail(b), 6.));
  r = near(r, vec2(legs(s), 7.));
  r = near(r, vec2(crest(h), 4.));
  r = near(r, beak(h));
  float es = h.x < 0. ? -1. : 1.;
  r = near(r, vec2(length(h - eyeCentre(es)) - EYE, 2.));
  return r;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(1., -1.) * .0012;
  return normalize(
    e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x
  );
}

// Overlapping feathers. x: light escaping from under an edge, y: a tone per feather, z: the quill.
float vane(vec2 q) {
  if (q.y > 1.) return -length(vec2(q.x, (q.y - 1.) * 1.75));
  float w = .54 * sqrt(max(1. - pow(max(q.y - .42, 0.) / .58, 2.), 0.));
  return w - abs(q.x);
}
vec3 feathers(vec2 uv) {
  float row = floor(uv.y);
  float y = uv.y - row;
  float xu = uv.x + .5 * mod(row + 1., 2.), xl = uv.x + .5 * mod(row, 2.);
  float over = vane(vec2(fract(xu) - .5, (2. - y) / 1.75));
  if (over > 0.) return vec3(0., hash(vec2(floor(xu), row + 1.)), smoothstep(.05, .0, abs(fract(xu) - .5)));
  float seam = smoothstep(-.20, -.01, over);
  float quill = smoothstep(.05, .0, abs(fract(xl) - .5)) * (1. - seam);
  return vec3(seam, hash(vec2(floor(xl), row)), quill);
}

const vec3 NIGHT = vec3(.022, .060, .135);
const vec3 TEAL = vec3(.018, .185, .225);
const vec3 VIOLET = vec3(.150, .075, .270);
const vec3 FACE = vec3(.92, .74, .66);
const vec3 ROSE = vec3(1.0, .245, .285);
const vec3 GOLD = vec3(1.0, .74, .30);
const vec3 LIGHT = vec3(1.0, .95, .74);

vec3 lampColour(float d) {
  vec3 c = mix(LIGHT, GOLD, smoothstep(.12, .40, d));
  return mix(c, ROSE, smoothstep(.34, .78, d));
}

vec3 shade(vec3 p, vec3 rd, float mat) {
  vec3 n = normalAt(p);
  vec3 s = toStand(p), b = toBody(s), h = toHead(b);
  vec3 bn = normalize(toBody(toStand(n) + HIP + vec3(0., uBody.w, 0.)) - HIP);
  float facing = max(dot(n, -rd), 0.);
  vec3 key = normalize(vec3(-.45, .75, .65));
  float lamp = uLamp.w;
  float dl = length(b - uLamp.xyz);

  if (mat < 1.5 || (mat > 3.5 && mat < 6.5)) {
    vec3 base;
    float through = 0.;
    vec3 f = vec3(0., .5, 0.);
    if (mat < 1.5) {
      float isHead = smoothstep(1.42, 1.72, b.y);
      float a = atan(b.x, b.z);
      f = feathers(vec2(a * 3.183, b.y * 6.4 + .3));
      base = mix(TEAL, VIOLET, smoothstep(.2, 1.5, abs(a)) * .55 + .25 * (1. - isHead));
      base = mix(base, NIGHT, smoothstep(-.1, -.8, bn.z));
      float front = smoothstep(-.15, .75, bn.z);
      vec3 c = (h - HEAD) / vec3(.53, .485, .50);
      float cheek = min(length((h - eyeCentre(-1.)) * vec3(1., 1.05, .7)), length((h - eyeCentre(1.)) * vec3(1., 1.05, .7)));
      float muzzle = length((h - vec3(0., 1.76, .55)) * vec3(1., 1., .8));
      float mask = smoothstep(.335, .235, smin(cheek, muzzle + .02, .16)) * smoothstep(.05, .35, c.z);
      f = mix(f, vec3(.30, 0., 0.), isHead);
      f.y += .5 * isHead;
      base = mix(base, FACE, mask);
      through = mix(front, .55 * smoothstep(-.2, .5, c.z) + .75 * smoothstep(.1, .9, c.y), isHead) * (1. - mask * .6);
      if (isHead > 0.) through *= mix(1., 1.6, isHead);
      base *= (.78 + .44 * f.y) * (1. + .35 * f.z);
    } else if (mat < 4.5) {
      base = mix(TEAL, VIOLET, .35);
      through = 1.5;
      dl = mix(dl, .52 + .55 * (h.y - 2.3), .75);
    } else if (mat < 5.5) {
      float band = smoothstep(.95, .55, b.y);
      float vane = .5 + .5 * sin((b.z * 1.0 + b.y * .35) * 46.);
      base = mix(mix(TEAL, VIOLET, .55), NIGHT * 1.5, band) * (.82 + .30 * vane * band);
      f = feathers(vec2(b.z * 6.5, b.y * 7.5));
      base *= 1. - (.45 * f.x - .3 * f.z) * (1. - band);
      through = .10;
    } else {
      base = mix(VIOLET, NIGHT, .35) * (.85 + .25 * sin(b.x * 60.));
      through = .06;
    }
    float dif = max(dot(n, key), 0.) * .85 + .15;
    float sky = .5 + .5 * n.y;
    float rim = pow(1. - facing, 3.);
    vec3 col = base * (vec3(1.02, .96, .88) * dif + vec3(.20, .28, .44) * sky);
    col += rim * mix(vec3(.10, .30, .42), vec3(.36, .26, .52), sky) * (.20 + .40 * sky);
    float reach = exp(-dl * dl * 3.0) * (.40 + 1.7 * f.x) * (.35 + .65 * facing);
    vec3 glow = lampColour(dl + .22 * (1. - f.x) * step(mat, 1.5)) * reach * through * lamp;
    col = col * (1. - min(1.1 * reach * through, .85)) + glow * vec3(1.45, 1.25, 1.1);
    if (mat > 4.5) col += lampColour(.6) * lamp * .16 * max(dot(bn, normalize(uLamp.xyz - b)), 0.) * exp(-dl);
    return col;
  }

  if (mat < 2.5) {
    float side = h.x < 0. ? -1. : 1.;
    vec3 e = normalize(h - eyeCentre(side));
    vec3 g = normalize(vec3(side * .20 + uGaze.x, .02 + uGaze.y, 1.));
    float a = acos(clamp(dot(e, g), -1., 1.));
    vec3 iris = mix(ROSE * .8, GOLD, smoothstep(1.02, .80, a)) * (.40 + .30 * lamp);
    vec3 col = mix(vec3(.010, .012, .030), iris, smoothstep(.74, .80, a));
    col = mix(col, vec3(.030, .020, .055), smoothstep(.98, 1.06, a));
    float lid = e.y + uLid.z * e.x * side;
    float top = mix(-.25, 1.02, uLid.x), low = mix(-.25, -1.02, uLid.y);
    float skin = max(smoothstep(top - .02, top + .02, lid), smoothstep(low + .02, low - .02, lid));
    vec3 lidCol = mix(TEAL, VIOLET, .45) * 1.5 * (.45 + .75 * max(dot(n, key), 0.));
    vec3 hr = reflect(rd, n);
    float spark = smoothstep(.955, .972, dot(hr, normalize(vec3(-.42, .62, .66))));
    spark += .45 * smoothstep(.982, .990, dot(hr, normalize(vec3(.42, -.28, .86))));
    float shadow = .55 + .45 * smoothstep(top, top - .5, lid);
    col = col * shadow + spark * vec3(1., .98, .94);
    return mix(col, lidCol, skin);
  }
  if (mat < 3.5) {
    float dif = max(dot(n, key), 0.);
    float spec = pow(max(dot(reflect(rd, n), key), 0.), 26.);
    float inside = exp(-length(h - vec3(0., 1.80, .58)) * 9.) * smoothstep(.03, .4, uLive.x);
    return vec3(.050, .038, .085) * (.5 + 1.5 * dif) + spec * .32 + (1. - facing) * vec3(.03, .05, .09) +
      mix(ROSE, GOLD, .6) * inside * .55 * lamp;
  }
  if (mat < 7.5) {
    return vec3(.070, .045, .105) * (.45 + 1.1 * max(dot(n, key), 0.)) + pow(1. - facing, 3.) * .05;
  }
  return mix(vec3(.16, .012, .045), mix(ROSE, GOLD, .18), smoothstep(1.84, 1.70, h.y)) * (.30 + .30 * lamp);
}

vec3 tone(vec3 c) {
  c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}

void main() {
  float unit = 3.10 / uRes.y;
  vec2 uv = (gl_FragCoord.xy - vec2(.5, 0.) * uRes) * unit - vec2(0., .14);
  vec3 ro = vec3(0., 1.75, 9.);
  vec3 rd = normalize(vec3(uv.x, uv.y, 0.) - ro);

  vec3 oc = ro - vec3(0., 1.35, 0.);
  float bq = dot(oc, rd), disc = bq * bq - dot(oc, oc) + 1.85 * 1.85;
  float best = 9., bestT = 0., mat = 0.;
  bool hit = false;
  if (disc > 0.) {
    float t = -bq - sqrt(disc), end = -bq + sqrt(disc);
    for (int i = 0; i < 84; i++) {
      vec2 m = map(ro + rd * t);
      if (m.x < best) {
        best = m.x;
        bestT = t;
        mat = m.y;
      }
      if (m.x < .0012) {
        hit = true;
        break;
      }
      t += m.x * .86;
      if (t > end) break;
    }
  }

  // The floor holds a soft shadow and a pool of the bird's own light.
  vec4 under = vec4(0.);
  if (rd.y < 0.) {
    vec3 g = ro - rd * (ro.y / rd.y);
    vec2 q = g.xz / vec2(.72, .62);
    float sh = exp(-dot(q, q) * 1.7) * .34;
    under = vec4(vec3(.02, .02, .06) * sh, sh);
  }
  vec3 lampWorld = uLamp.xyz - HIP;
  lampWorld.xy = lampWorld.xy * rot(uBody.z);
  lampWorld.yz = lampWorld.yz * rot(uBody.y);
  lampWorld += HIP + vec3(0., uBody.w, 0.);
  lampWorld.xz = lampWorld.xz * rot(uBody.x);
  vec3 v = lampWorld - ro;
  float near2 = dot(v, v) - pow(dot(v, rd), 2.);
  float halo = exp(-near2 * 1.35) * .13 * uLamp.w * uLamp.w;
  vec2 rim = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy) / uRes.y;
  float fade = smoothstep(0., .20, rim.x);
  halo *= fade * smoothstep(0., .20, rim.y);
  halo = max(halo + (hash(gl_FragCoord.xy) - .5) / 255., 0.) * step(.002, halo);
  under *= fade * smoothstep(0., .05, rim.y);
  under = vec4(vec3(1., .66, .42) * halo, halo) + under * (1. - halo);

  float px = unit * .75;
  float cover = hit ? 1. : clamp(1. - best / px, 0., 1.);
  vec3 col = vec3(0.);
  if (cover > 0.) col = tone(shade(ro + rd * bestT, rd, mat));
  frag = vec4(col * cover, cover) + under * (1. - cover);
}
`;
const SHORE = `#version 300 es
precision highp float;
out vec4 frag;

uniform vec2 uRes;
uniform float uTime;
uniform vec4 uBird; // foot x, foot y, height, all in screen heights; then brightness

const float HORIZON = .64;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + 17.1;
    a *= .5;
  }
  return v;
}

vec3 sky(float up) {
  vec3 c = mix(vec3(.93, .62, .50), vec3(.60, .42, .50), smoothstep(0., .10, up));
  c = mix(c, vec3(.17, .29, .37), smoothstep(.05, .27, up));
  return mix(c, vec3(.066, .145, .185), smoothstep(.20, .50, up));
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  float mid = .5 * uRes.x / uRes.y;
  float x = uv.x - mid;
  float y = uv.y;
  float t = uTime;

  float glowHere = exp(-pow(x + .55, 2.) * .9);
  vec3 col = sky((y - HORIZON) * mix(1.5, 1., glowHere));
  float cloud = fbm(vec2(x * 1.6 + t * .004, y * 9.));
  float bank = smoothstep(.50, .78, cloud) * smoothstep(.0, .08, y - HORIZON) * smoothstep(.36, .12, y - HORIZON);
  col = mix(col, vec3(.36, .33, .43), bank * .55);

  // The shoreline breathes in and out, with a slower swell under it.
  float swell = .012 * sin(t * .55) + .006 * sin(t * .23 + 1.);
  float edge = .335 + swell + .030 * sin(x * 2.1 + .6) + .030 * (fbm(vec2(x * 3.2, t * .05)) - .5) + .02 * x;

  vec3 sand = mix(vec3(.235, .185, .235), vec3(.300, .235, .275), smoothstep(edge, 0., y));
  sand *= .95 + .10 * fbm(uv * vec2(90., 160.));
  sand *= .97 + .06 * hash(floor(gl_FragCoord.xy / max(uRes.y / 900., 1.)));

  if (y < HORIZON) {
    float down = HORIZON - y;
    float z = .055 / (down + .010);
    vec2 q = vec2(x * z * 9., z * 26.);
    float w = fbm(q * vec2(.55, 1.) + vec2(t * .10, t * .55));
    float w2 = noise(q * vec2(1.6, 2.3) - vec2(t * .16, -t * .8));
    float lit = smoothstep(.42, .80, w * .72 + w2 * .32);
    vec3 deep = mix(vec3(.060, .150, .190), vec3(.105, .225, .260), smoothstep(.02, .30, down));
    vec3 mirror = sky(.02 + down * .75);
    float path = exp(-pow(x + .55, 2.) * mix(5., 1.5, smoothstep(0., .3, down)));
    vec3 sea = mix(deep, mirror, .16 + .62 * lit * (.35 + .65 * path) + .30 * smoothstep(.05, 0., down));
    // Two low waves on their way in.
    for (int i = 0; i < 2; i++) {
      float at = fract(t * .045 + float(i) * .5);
      float line = mix(HORIZON - .13, edge + .01, at) + .012 * (noise(vec2(x * 4. + float(i) * 9., t * .2)) - .5);
      float d = y - line;
      float body = smoothstep(.0, .004, d) * smoothstep(.026 * at + .006, .004, d);
      float crest = smoothstep(.0012 + .0075 * at * noise(vec2(x * 8. + 3., float(i) * 7. + t * .15)), 0., abs(d)) * (.35 + .65 * noise(vec2(x * 5., t * .3 + float(i) * 5.)));
      sea = mix(sea, sea * .72, body * .6 * at);
      sea = mix(sea, vec3(.90, .84, .82), crest * at * .55);
    }

    float shallow = smoothstep(.09, 0., y - edge);
    sea = mix(sea, mix(sea, sand, .45), shallow);

    float wet = smoothstep(edge - .115, edge - .01, y + .02 * (fbm(vec2(x * 5., 3.)) - .5));
    vec3 beach = mix(sand, mix(sand * .78, sky(.03 + (edge - y) * 1.1) * .62, .52), wet);

    // Foam: a bright lip, then a net of bubbles left stretched out behind it.
    vec2 fl = vec2(x * 15., (y - edge) * 95.);
    fl += 1.3 * vec2(fbm(fl * .5 + t * .06), fbm(fl * .5 + 9.));
    float net = pow(1. - abs(2. * fbm(fl) - 1.), 6.);
    float reach = .020 + .045 * noise(vec2(x * 2.6 + 4., t * .07));
    float lip = smoothstep(.0055 + .006 * noise(vec2(x * 11., t * .2)), .001, abs(y - edge - .003));
    float behind = smoothstep(edge + reach, edge, y) * step(edge, y);
    float foam = max(lip * (.72 + .28 * noise(vec2(x * 60., y * 200.))), behind * (net * .75 + .10));
    col = mix(beach, sea, smoothstep(-.003, .003, y - edge));
    col = mix(col, vec3(.90, .84, .82), clamp(foam, 0., 1.) * .84);
  }

  // What the bird gives off falls on the sand and the water behind it.
  vec2 b = vec2(uBird.x, uBird.y);
  vec2 g = (vec2(uv.x, y) - b) / uBird.z;
  if (y < HORIZON) {
    float pool = exp(-dot(g * vec2(1., 3.2), g * vec2(1., 3.2)) * 1.6);
    float streak = exp(-pow(g.x * 2.4, 2.)) * smoothstep(.02, -.10, g.y) * smoothstep(-.75, -.05, g.y);
    float on = uBird.w;
    col += vec3(1., .60, .34) * (pool * .30 + streak * .16 * smoothstep(.02, .22, y)) * on * (.35 + col);
  }

  // Ends in the exact sand the notes lie on.
  col = mix(vec3(.302, .239, .278), col, smoothstep(0., .13, y));
  col += (hash(gl_FragCoord.xy + 3.) - .5) / 255.;
  frag = vec4(col, 1.);
}
`;
// Decides what the bird is doing from what it can actually know:
// how loud its voice is right now, and whether a call is open.

const FLOOR = 0.0025;
const HOLD = 0.45;

const safe = (x) => (Number.isFinite(x) && x > 0 ? Math.min(x, 1) : 0);
const ease = (from, to, dt, tau) => to + (from - to) * Math.exp(-dt / tau);

class Mind {
  constructor() {
    this.level = 0;
    this.open = false;
    this.asked = null;
    this.peak = 0.05;
    this.beak = 0;
    this.voice = 0;
    this.speaking = false;
    this.quiet = Infinity;
  }

  /** level: loudness of the voice, 0 to 1. open: whether a call is on. */
  hear(level, open) {
    this.level = safe(level);
    this.open = Boolean(open);
  }

  /** Holds a state for showing it, or null to go back to following the sound. */
  ask(state) {
    this.asked = state;
  }

  step(dt) {
    const level = this.level;
    this.peak = Math.max(level, ease(this.peak, 0.05, dt, 8));
    const under = level > FLOOR ? 20 * Math.log10(level / this.peak) : -99;
    const loud = Math.min(Math.max((under + 27) / 24, 0), 1);

    this.quiet = under > -30 ? 0 : this.quiet + dt;
    this.speaking = this.quiet < HOLD;
    this.beak = ease(this.beak, loud, dt, loud > this.beak ? 0.016 : 0.055);
    this.voice = ease(this.voice, loud, dt, 0.18);
    return this.state;
  }

  get state() {
    if (this.asked && this.asked !== 'talking') return this.asked;
    if (this.speaking || this.asked) return 'talking';
    return this.open ? 'listening' : 'idle';
  }
}

// Turns a state into a living pose: springs move every joint, and small habits
// (blinks, glances, a tail flick) keep it from ever holding perfectly still.

const POSES = {
  idle: {
    turn: 0.5,
    lean: 0.04,
    roll: 0,
    headTurn: -0.32,
    nod: 0.02,
    tilt: 0,
    lookX: 0,
    lookY: 0,
    lidTop: 0.88,
    lidLow: 0.72,
    crest: 0.18,
    tail: 0,
    lampX: 0,
    lampY: 1.04,
    lampZ: 0.34,
    lamp: 0.5,
    outL: 0,
    sweepL: 0,
    fanL: 0,
    outR: 0,
    sweepR: 0,
    fanR: 0,
  },
  listening: {
    turn: 0.36,
    lean: 0.2,
    roll: 0,
    headTurn: -0.24,
    nod: -0.1,
    tilt: -0.32,
    lookX: 0,
    lookY: 0,
    lidTop: 1,
    lidLow: 0.86,
    crest: 1,
    tail: 0.12,
    lampX: 0,
    lampY: 1.12,
    lampZ: 0.38,
    lamp: 1.2,
    outL: 0,
    sweepL: 0,
    fanL: 0,
    outR: 0,
    sweepR: 0,
    fanR: 0,
  },
  thinking: {
    turn: 0.42,
    lean: -0.04,
    roll: 0,
    headTurn: -0.14,
    nod: -0.14,
    tilt: 0.16,
    lookX: 0.3,
    lookY: 0.36,
    lidTop: 0.9,
    lidLow: 0.74,
    crest: 0.55,
    tail: 0.04,
    lampX: 0,
    lampY: 1.94,
    lampZ: 0.24,
    lamp: 1.05,
    outL: 0.56,
    sweepL: 2.26,
    fanL: 0.1,
    outR: 0,
    sweepR: 0,
    fanR: 0,
  },
  talking: {
    turn: 0.44,
    lean: 0.08,
    roll: 0,
    headTurn: -0.16,
    nod: -0.04,
    tilt: 0.05,
    lookX: -0.12,
    lookY: 0,
    lidTop: 0.94,
    lidLow: 0.76,
    crest: 0.6,
    tail: 0.1,
    lampX: 0,
    lampY: 1.3,
    lampZ: 0.36,
    lamp: 1,
    outL: 0.18,
    sweepL: 0.4,
    fanL: 0.4,
    outR: 0.12,
    sweepR: 0.3,
    fanR: 0.3,
  },
};

const STATES = Object.keys(POSES);

// Stiffness and damping. The head snaps like a bird's; the body and light follow.
const QUICK = [260, 25];
const EASY = [70, 13];
const SLOW = [26, 9.5];
const FEEL = {
  headTurn: QUICK,
  nod: QUICK,
  tilt: QUICK,
  lookX: [900, 52],
  lookY: [900, 52],
  lidTop: QUICK,
  lidLow: QUICK,
  crest: [150, 14],
  tail: [170, 13],
  lampX: SLOW,
  lampY: SLOW,
  lampZ: SLOW,
  lamp: SLOW,
  turn: SLOW,
  lean: EASY,
};

class Pose {
  constructor({ random = Math.random, calm = false } = {}) {
    this.random = random;
    this.calm = calm;
    this.at = { ...POSES.idle };
    this.speed = Object.fromEntries(Object.keys(this.at).map((k) => [k, 0]));
    this.time = 0;
    this.state = 'idle';
    this.since = 0;
    this.blinkAt = 1.6;
    this.glanceAt = 2;
    this.flickAt = 5;
    this.glance = { x: 0, y: 0, tilt: 0 };
    this.side = 1;
    this.cursor = null;
  }

  between(a, b) {
    return a + (b - a) * this.random();
  }

  /** The cursor moved: x and y from -1 to 1 around the bird. It may take a look. */
  notice(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const clamp = (v) => Math.min(Math.max(v, -1), 1);
    this.cursor = { x: clamp(x), y: clamp(y), until: this.time + 1.1 };
  }

  habits(state) {
    const t = this.time;
    if (t > this.blinkAt + 0.13) this.blinkAt = t + (this.random() < 0.18 ? 0.16 : this.between(2.2, 6));
    if (this.calm) return;
    if (t > this.glanceAt) {
      const still = this.random() < 0.45;
      this.glance = still
        ? { x: 0, y: 0, tilt: 0 }
        : { x: this.between(-0.5, 0.5), y: this.between(-0.16, 0.2), tilt: this.between(-0.16, 0.16) };
      this.glanceAt = t + (still ? this.between(2.4, 5) : this.between(0.9, 2.2));
      if (state === 'listening' && this.random() < 0.3) this.side = -this.side;
    }
    if (t > this.flickAt) {
      this.speed.tail += 4.5;
      this.flickAt = t + this.between(4, 11);
    }
  }

  target(state, mind) {
    const p = { ...POSES[state] };
    const t = this.time;
    const live = this.calm ? 0 : 1;
    if (state === 'idle') {
      p.headTurn += this.glance.x * 0.8;
      p.nod -= this.glance.y;
      p.tilt += this.glance.tilt;
      p.lookX += this.glance.x * 0.3;
      p.lamp += 0.07 * Math.sin(t * 1.25);
      if (this.cursor && t < this.cursor.until) {
        p.headTurn = -0.32 + this.cursor.x * 0.5;
        p.nod = -this.cursor.y * 0.3;
        p.lookX = this.cursor.x * 0.25;
        p.lookY = this.cursor.y * 0.25;
        p.crest = 0.45;
      }
    } else if (state === 'listening') {
      p.tilt *= this.side;
      p.lamp += 0.05 * Math.sin(t * 1.6);
    } else if (state === 'thinking') {
      p.lampX += live * 0.24 * Math.sin(t * 2.1);
      p.lampZ += live * 0.16 * Math.cos(t * 2.1);
      p.lookX += live * 0.14 * Math.sin(t * 0.9);
      p.sweepL += live * 0.1 * Math.max(Math.sin(t * 5.2), 0) * (Math.sin(t * 0.8) > 0 ? 1 : 0);
    } else {
      const v = mind.voice;
      p.lamp += mind.beak * 0.55;
      p.nod += live * (0.07 * v - 0.05 * mind.beak);
      p.tilt += live * 0.12 * Math.sin(t * 1.3);
      p.headTurn += live * 0.12 * Math.sin(t * 0.83 + 1);
      p.outL += live * v * (0.24 + 0.2 * Math.sin(t * 2.3));
      p.sweepL += live * v * (0.4 + 0.45 * Math.sin(t * 1.7));
      p.outR += live * v * (0.2 + 0.2 * Math.sin(t * 1.9 + 2));
      p.sweepR += live * v * (0.35 + 0.4 * Math.sin(t * 2.2 + 1));
      p.crest += v * 0.3;
    }
    return p;
  }

  step(dt, mind) {
    const state = mind.state;
    if (state !== this.state) {
      this.state = state;
      this.since = 0;
      this.blinkAt = Math.min(this.blinkAt, this.time + 0.02);
    }
    let left = Math.min(Math.max(dt, 0), 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      this.time += h;
      this.since += h;
      this.habits(state);
      const to = this.target(state, mind);
      for (const k in to) {
        const [stiff, damp] = FEEL[k] ?? EASY;
        this.speed[k] += (stiff * (to[k] - this.at[k]) - damp * this.speed[k]) * h;
        this.at[k] += this.speed[k] * h;
      }
    }
    return this.uniforms(mind);
  }

  uniforms(mind) {
    const a = this.at;
    const t = this.time;
    const inBlink = t > this.blinkAt && t < this.blinkAt + 0.13;
    const shut = inBlink ? Math.sin((Math.PI * (t - this.blinkAt)) / 0.13) : 0;
    const breath = Math.sin(t * (this.state === 'idle' ? 1.25 : 1.9));
    const beak = this.state === 'talking' ? mind.beak : 0;
    return {
      uBody: [a.turn, a.lean, a.roll, this.calm ? 0 : 0.006 * breath],
      uHead: [a.headTurn, a.nod, a.tilt],
      uGaze: [a.lookX, a.lookY],
      uLid: [a.lidTop * (1 - shut), a.lidLow, 0],
      uWingL: [a.outL, a.sweepL, a.fanL],
      uWingR: [a.outR, a.sweepR, a.fanR],
      uLamp: [a.lampX, a.lampY, a.lampZ, Math.max(a.lamp, 0)],
      uLive: [beak, a.crest, a.tail, breath],
    };
  }
}

// Draws the bird on a canvas and keeps it moving.

const VERTEX = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const MOST_PIXELS = 1000 * 1190;

function program(gl) {
  const p = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, SHADER],
  ]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** Starts the bird on a canvas, or returns null where the browser can't draw it. */
function wake(canvas, { calm = false, onFrame } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;

  const mind = new Mind();
  const pose = new Pose({ calm });
  let where = null;
  let scale = 1;

  const setUp = () => {
    const p = program(gl);
    if (!p) return false;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const names = ['uRes', 'uBody', 'uHead', 'uGaze', 'uLid', 'uWingL', 'uWingR', 'uLamp', 'uLive'];
    where = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
    return true;
  };
  if (!setUp()) return null;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    where = null;
  });
  canvas.addEventListener('webglcontextrestored', setUp);

  const fit = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    let w = canvas.clientWidth * ratio;
    let h = canvas.clientHeight * ratio;
    const cut = Math.min(1, Math.sqrt(MOST_PIXELS / Math.max(w * h, 1))) * scale;
    w = Math.max(1, Math.round(w * cut));
    h = Math.max(1, Math.round(h * cut));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  };

  let last = 0;
  let slow = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const gap = now - last;
    // At rest, half the frames are enough.
    if (mind.state === 'idle' && gap < 30) return;
    last = now;
    // A Mac that can't keep up gets fewer pixels rather than a stutter.
    slow = gap > 45 && gap < 400 ? slow + 1 : Math.max(slow - 1, 0);
    if (slow > 12 && scale > 0.4) {
      scale *= 0.8;
      slow = 0;
    }
    const dt = Math.min(gap / 1000, 0.1);
    if (onFrame?.(mind) === false) return;
    mind.step(dt);
    const u = pose.step(dt, mind);
    if (!where) return;
    fit();
    gl.uniform2f(where.uRes, canvas.width, canvas.height);
    for (const k in u) gl[`uniform${u[k].length}fv`](where[k], u[k]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  requestAnimationFrame(frame);

  return { mind, pose };
}

// The tide and the bird, moving. If the browser can't draw them, the pictures stay.

const PIXELS = 1100000;

function tide(canvas, light) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return null;
  const p = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'],
    [gl.FRAGMENT_SHADER, SHORE],
  ]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(p, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const [res, time, bird] = ['uRes', 'uTime', 'uBird'].map((n) => gl.getUniformLocation(p, n));

  return (seconds) => {
    const box = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const cut = Math.min(1, Math.sqrt(PIXELS / Math.max(box.width * box.height * ratio * ratio, 1))) * ratio;
    const w = Math.max(1, Math.round(box.width * cut));
    const h = Math.max(1, Math.round(box.height * cut));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(res, w, h);
    gl.uniform1f(time, seconds);
    gl.uniform4f(bird, ...light(box));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

window.settle = ({ shore, bird, still }) => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let inView = true;
  let lamp = 0.5;
  let last = 0;

  bird.hidden = false;
  const awake = wake(bird, { calm, onFrame: () => inView });
  bird.hidden = !awake;
  still.hidden = Boolean(awake);
  if (awake) {
    addEventListener('pointermove', (e) => {
      const r = bird.getBoundingClientRect();
      awake.pose.notice(
        (e.clientX - r.left - r.width / 2) / innerWidth,
        (r.top + r.height * 0.3 - e.clientY) / innerHeight,
      );
    });
  }

  shore.hidden = false;
  const draw = tide(shore, (box) => {
    const r = bird.getBoundingClientRect();
    if (awake) lamp = awake.pose.at.lamp;
    const foot = (box.bottom - r.bottom + r.height * 0.05) / box.height;
    return [
      (r.left + r.width / 2 - box.left) / box.height,
      foot,
      (r.height * 0.8) / box.height,
      awake ? lamp * 1.5 : 0,
    ];
  });
  shore.hidden = !draw;
  if (!draw) return;

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => (inView = e.isIntersecting)).observe(shore);
  }
  shore.addEventListener('webglcontextlost', () => (shore.hidden = true));
  const frame = (now) => {
    requestAnimationFrame(frame);
    // The sea needs no more than 30 pictures a second, and none while it's off screen.
    if (!inView || shore.hidden || now - last < 31) return;
    last = now;
    draw(calm ? 6 : 6 + now / 1000);
  };
  requestAnimationFrame(frame);
};
}
