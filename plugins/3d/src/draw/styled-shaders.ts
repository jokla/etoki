/** The shaders of styled.ts. All that chance decides here depends only on where a pixel is, so frames repeat. */
export const FULL = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const PLACED = 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export const SEEN = {
  vertex: `
    uniform mat4 lightMatrix; uniform vec3 lightFrom; uniform float skip;
    out vec3 facing; out vec3 facingWorld; out vec4 inLight; out vec3 toEye; out vec2 place;
    void main() {
      place = uv; vec4 world = modelMatrix * vec4(position, 1.0); vec4 seen = viewMatrix * world;
      facing = normalMatrix * normal; facingWorld = normalize(transpose(inverse(mat3(modelMatrix))) * normal); toEye = -seen.xyz - vec3(0.0, 0.0, skip);
      inLight = lightMatrix * vec4(world.xyz + facingWorld * 0.006, 1.0);
      gl_Position = projectionMatrix * seen;
    }`,
  fragment: `
    precision highp float;
    layout(location = 0) out vec4 where; layout(location = 1) out vec4 lit;
    #ifdef PICTURES
    layout(location = 2) out vec4 shown;
    #endif
    uniform sampler2D shadowMap, picture; uniform vec3 lightFrom; uniform float id, shade, away, skip, soft;
    in vec3 facing; in vec3 facingWorld; in vec4 inLight; in vec3 toEye; in vec2 place;
    void main() {
      vec3 n = normalize(facing), w = normalize(facingWorld), e = skip > 0.0 ? vec3(0.0, 0.0, 1.0) : normalize(toEye);
      if (dot(n, e) < 0.0) { n = -n; w = -w; }
      // Further than the light sees is as far as it sees, which is where it found nothing: not in shadow, unless something is in between.
      float open_ = 0.0; vec3 s = vec3(inLight.xy, min(inLight.z, 1.0));
      if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0) open_ = 1.0;
      else {
        // Where the corners and the middle agree, so does what is between them: most of a picture.
        for (int i = -2; i <= 2; i += 2) for (int j = -2; j <= 2; j += 2) open_ += step(s.z - 0.0022, texture(shadowMap, s.xy + vec2(i, j) * soft / 2048.0).r);
        if (open_ > 0.5 && open_ < 8.5) { open_ = 0.0; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) open_ += step(s.z - 0.0022, texture(shadowMap, s.xy + vec2(i, j) * soft / 2048.0).r); open_ /= 25.0; } else open_ = step(4.5, open_);
      }
      // How far it is, in shares of how far the camera counts as standing: 1 is what it looks at.
      where = vec4(n.xy, id, (skip > 0.0 ? toEye.z : length(toEye)) / away);
      lit = vec4(max(0.0, dot(w, lightFrom)), shade, w.y * 0.5 + 0.5, open_);
      #ifdef PICTURES
      shown = vec4(0.0);
      #endif
      #ifdef PICTURE
      shown = vec4(texture(picture, place).rgb, 1.0);
      #endif
    }`,
};

export const DRAWING = `
precision highp float;
out vec4 result;
uniform sampler2D seen, lit, shown, hiddenLines, table;
uniform vec2 origin, whole, line, offset;
uniform float px, fine, steps, contrast, own, fill, wobble, twice, lineTone, hatch, dots, wash, glass, drop, grain, hiddenShare, floorShare, arrive, share;
uniform bool floorHard, floorPlain;
uniform vec3 paper, ink, accent, floorColour, dotInk;

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 p) { return noise(p) * 0.55 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1 + 3.0) * 0.15; }
vec2 stray(vec2 p, float k) { return vec2(cloud(p * 0.011 + k), cloud(p * 0.011 + k + 40.0)) - 0.5; }

vec4 at(vec2 p) { return texelFetch(seen, clamp(ivec2(p * fine), ivec2(0), textureSize(seen, 0) - 1), 0); }
vec4 litAt(vec2 p) { return texelFetch(lit, clamp(ivec2(p * fine), ivec2(0), textureSize(lit, 0) - 1), 0); }
vec4 of(float id, int k) { return texelFetch(table, ivec2(k, int(id + 0.5)), 0); }
mat2 turn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

/** Pencil strokes side by side: how much of a point they cover, when they cover this share of the whole. */
float strokes(vec2 p, float angle, float gap, float cover) {
  vec2 q = turn(angle) * p; q.y += (cloud(q * vec2(0.012, 0.02)) - 0.5) * gap * 1.3;
  float row = floor(q.y / gap), y = fract(q.y / gap) - 0.5; float r = hash(vec2(row, 3.0));
  float wide = cover * (0.38 + 0.2 * r + 0.16 * noise(vec2(q.x * 0.03, row * 7.0)));
  // Strokes are lifted and set down again.
  float lift = smoothstep(0.02, 0.1, abs(fract(q.x / (gap * (26.0 + 16.0 * r)) + r * 9.0) - 0.5));
  return (1.0 - smoothstep(wide - 0.09, wide + 0.05, abs(y + (r - 0.5) * 0.2))) * mix(1.0, lift, step(cover, 0.8)) * step(0.02, cover);
}
/** Dots in a grid turned by 15 degrees, of a size that covers this share. */
float screen(vec2 p, float pitch, float cover) { vec2 q = turn(0.26) * p / pitch; q.x += mod(floor(q.y), 2.0) * 0.5; vec2 c = fract(q) - 0.5; float r = sqrt(max(0.0, cover)) * 0.64; return 1.0 - smoothstep(r - 0.07, r + 0.07, length(c)); }
/** What is drawn when, from the upper left to the lower right, as a hand would. */
float drawn(vec2 p, float late) { if (arrive >= 1.0) return 1.0; vec2 s = (p + origin) / whole; float when = (s.x * 0.6 + (1.0 - s.y) * 0.4) * 0.6 + cloud(p / px * 0.012) * 0.25; return smoothstep(0.0, 0.05, (arrive - late) / (1.0 - 0.45) - when); }

vec4 over(vec4 under, vec3 c, float a) { return vec4(c * a + under.rgb * (1.0 - a), a + under.a * (1.0 - a)); }

vec4 colourAt(vec2 p) {
  vec2 q = p + (wobble > 0.0 ? stray(p / px, 9.0) * wobble * 1.6 * px : vec2(0)) + offset * px;
  vec4 a = at(q), l = litAt(q); float id = a.z; vec4 c = vec4(0);
  if (id < 0.5) {
    // Light that glass gives off, around it.
    if (glass > 0.0) { float near_ = 0.0; vec3 glow = vec3(0); for (int i = 0; i < 10; i++) { float t = float(i) * 0.628; for (int k = 1; k <= 3; k++) { float id2 = at(p + vec2(cos(t), sin(t)) * float(k) * 13.0 * px).z; if (id2 > 1.5) { near_ += 1.0; glow += of(id2, 1).rgb; } } } if (near_ > 0.0) c = over(c, glow / near_, near_ / 30.0 * 0.5 * glass); }
    return c;
  }
  if (id < 1.5) {
    float dark = (1.0 - l.a) * floorShare; vec2 s = (p + origin) / whole; vec2 e = smoothstep(vec2(0), vec2(0.07), min(s, 1.0 - s)); dark *= e.x * e.y; if (dark <= 0.003) return c;
    vec2 u = (p + origin) / px;
    if (!floorPlain && hatch > 0.0) return over(c, floorColour, strokes(u, 0.35, 11.0, dark) * 0.62 * drawn(p, 0.45));
    if (!floorPlain && dots > 0.0) return over(c, floorColour, screen(u, 10.5, dark));
    if (floorHard) return over(c, floorColour, smoothstep(0.34, 0.66, (1.0 - l.a)) * floorShare * e.x * e.y);
    return over(c, floorColour, dark);
  }
  #ifdef PICTURES
  // A picture on a Part is shown as it is.
  vec4 screen_ = texelFetch(shown, clamp(ivec2(p * fine), ivec2(0), textureSize(shown, 0) - 1), 0); if (screen_.a > 0.5) return vec4(screen_.rgb, 1.0);
  #endif
  vec4 hi = of(id, 0), mid = of(id, 1), lo = of(id, 2), pin = of(id, 3); float nz = sqrt(max(0.0, 1.0 - dot(a.xy, a.xy)));
  // Paper lies on paper: what is nearer throws a short shadow away from the light.
  float under = 0.0; if (drop > 0.0) { for (int i = 1; i <= 6; i++) { vec4 b = at(q + vec2(-0.62, 0.78) * float(i) * drop / 6.0 * px); if (b.z > 1.5 && b.w < a.w - 0.02) under += 1.0 - float(i) / 9.0; } under = min(1.0, under / 3.4); }
  float light = clamp(0.24 * l.b + 0.86 * l.r * l.a, 0.0, 1.0); light = clamp(0.5 + (light - 0.5) * contrast + (l.g - 0.5) * own, 0.0, 1.0) * (1.0 - 0.6 * under);
  float tone = light; if (steps > 0.5) { float x = light * steps; tone = min(1.0, (floor(x) + smoothstep(0.44, 0.56, fract(x))) / steps); }
  vec3 full = tone < 0.5 ? mix(lo.rgb, mid.rgb, tone * 2.0) : mix(mid.rgb, hi.rgb, tone * 2.0 - 1.0);
  // Fastened to the Part, and as large on it whatever the distance.
  vec2 u = (p - pin.xy) / px;
  float face = l.b > 0.8 ? 0.0 : a.x > 0.25 ? 0.42 : a.x < -0.25 ? -0.38 : 0.12;
  vec3 col = mix(paper, full, fill); float solid = 1.0;
  if (hatch > 0.0) {
    float dark = 1.0 - light; float a1 = strokes(u, 0.72 + face, 9.5, clamp(0.5 + dark * 0.75, 0.0, 1.15)); float a2 = strokes(u + 31.0, 1.35 + face, 8.5, smoothstep(0.5, 0.95, dark) * 0.95); float now = drawn(p, 0.35);
    col = mix(paper, mix(col, mid.rgb, a1 * hatch), now); col = mix(col, mix(lo.rgb, ink, 0.25), a2 * hatch * 0.75 * drawn(p, 0.45));
  }
  if (dots > 0.0) col = mix(col, col * dotInk, screen(u, 10.5, clamp((0.8 - light) * 1.05, 0.0, 0.9)) * dots);
  if (wash > 0.0) {
    float rim = 0.0; for (int i = 0; i < 8; i++) { float t = float(i) * 0.785; if (abs(at(q + vec2(cos(t), sin(t)) * 7.0 * px).z - id) > 0.5) rim += 0.125; }
    float pool = cloud(u * 0.006 + id * 3.7); float dry = cloud(u * 0.05 + id); float amount = clamp(0.3 + (1.0 - light) * 0.8 + (pool - 0.5) * 0.42 + (dry - 0.5) * 0.12 + rim * 0.45, 0.0, 1.0); col = mix(col, mix(paper, mix(mid.rgb, lo.rgb, smoothstep(0.6, 1.0, amount)), amount), wash * smoothstep(0.0, 0.3, arrive * 1.6 - pool)); col = mix(paper, col, smoothstep(0.0, 0.35, arrive * 1.5 - pool));
  }
  if (glass > 0.0) { float edge = pow(1.0 - nz, 2.0); vec3 n = vec3(a.xy, nz); float shine = pow(max(0.0, dot(n, normalize(vec3(-0.45, 0.6, 0.75)))), 26.0) + 0.35 * pow(max(0.0, dot(n, normalize(vec3(0.7, -0.25, 0.6)))), 18.0); vec3 g = mix(lo.rgb * 0.75, mid.rgb, 0.2 + 0.55 * light) + mid.rgb * edge * 0.9 + vec3(shine * 0.75) + hi.rgb * smoothstep(0.55, 0.95, 1.0 - nz) * 0.35; col = mix(col, g, glass); solid = mix(1.0, clamp(0.72 + edge * 0.5 + shine, 0.0, 1.0), glass); }
  if (hi.a > 0.0 && glass > 0.0) col += mid.rgb * 0.25 * hi.a;
  if (grain > 0.0) col = mix(col, col * 0.86, step(0.72, noise((p + origin) / px * 0.9)) * grain);
  if (hiddenShare > 0.0) col = mix(col, mid.rgb, texelFetch(hiddenLines, ivec2(p), 0).r * hiddenShare);
  return over(c, col, solid);
}

/** The lines through a point: where Parts end (first) and where they bend (second), and whose they are. */
vec2 linesAt(vec2 p, float width, float inner, out float whose) {
  vec4 a = at(p); vec4 la = litAt(p); whose = a.z; float nearest = a.z > 1.5 ? a.w : 1e3; vec2 found = vec2(0); vec3 n = vec3(a.xy, sqrt(max(0.0, 1.0 - dot(a.xy, a.xy))));
  for (int i = 0; i < 8; i++) {
    float t = float(i) * 0.7854 + 0.2; vec2 d = vec2(cos(t), sin(t)); vec4 b = at(p + d * width);
    // Within a Part, such as at the rim of a hole, a line is hardly wider than along its other edges.
    bool either = a.z > 1.5 || b.z > 1.5; bool same = abs(a.z - b.z) < 0.5; float jump = same && inner > 0.0 ? abs(a.w - at(p + d * min(width, inner * 1.5)).w) : 0.0;
    if (either && (!same || jump > 0.035)) { found.x = 1.0; if (b.z > 1.5 && b.w < nearest) { nearest = b.w; whose = b.z; } }
    if (inner > 0.0 && a.z > 1.5) { vec4 e = at(p + d * inner); if (abs(e.z - a.z) < 0.5) { vec3 m = vec3(e.xy, sqrt(max(0.0, 1.0 - dot(e.xy, e.xy)))); if (dot(n, m) < 0.82 || abs(litAt(p + d * inner).g - la.g) > 0.05 || abs(a.w - e.w) > 0.012) found.y += 0.34; } }
  }
  found.y = min(1.0, found.y); return found;
}

void main() {
  vec2 p = gl_FragCoord.xy; vec4 sum = vec4(0);
  // Most of a picture is paper, or the middle of a face, where no line can come. Those need one look, not four.
  float far_ = (max(line.x, line.y) * 0.75 + wobble * 1.5 + 2.5) * px + 1.0; vec4 a = at(p), la = litAt(p); bool even = true; bool paperOnly = a.z < 0.5; vec3 n = vec3(a.xy, sqrt(max(0.0, 1.0 - dot(a.xy, a.xy))));
  for (int i = 0; i < 16 && even; i++) {
    float t = float(i) * 0.7854 + (i > 7 ? 0.39 : 0.0); vec2 q = p + vec2(cos(t), sin(t)) * far_ * (i > 7 ? 0.5 : 1.0); vec4 b = at(q); if (abs(b.z - a.z) > 0.5) { even = false; break; }
    if (a.z > 1.5 && (dot(n, vec3(b.xy, sqrt(max(0.0, 1.0 - dot(b.xy, b.xy))))) < 0.975 || abs(b.w - a.w) > 0.02 || abs(litAt(q).g - la.g) > 0.03)) { even = false; break; }
  }
  bool glowing = glass > 0.0; if (even && paperOnly && !glowing) { float ringed = 0.0; for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236; vec4 b = at(p + vec2(cos(t), sin(t)) * 6.0 * px); if (b.z > 1.5) ringed = 1.0; } if (ringed < 0.5) { result = vec4(0); return; } }
  if (even) sum = colourAt(p) * 4.0;
  else for (int k = 0; k < 4; k++) {
    vec2 s = p + (vec2(k & 1, k >> 1) - 0.5) * 0.5; vec4 c = colourAt(s);
    if (line.x > 0.0 || line.y > 0.0) for (int again = 0; again < 2; again++) {
      if (again == 1 && twice <= 0.0) break;
      float press = wobble > 0.0 ? 0.72 + 0.56 * cloud((s + origin) / px * 0.017 + float(again) * 17.0) : 1.0; float whose;
      vec2 f = linesAt(s + stray((s + origin) / px, float(again) * 23.0) * wobble * (again == 0 ? 1.0 : 2.6) * px, line.x * 0.5 * px * press * (again == 0 ? 1.0 : 0.55), line.y * 0.5 * px * press * (again == 0 ? 1.0 : 0.6), whose);
      float hi = whose > 1.5 ? of(whose, 0).a : 0.0; vec3 tint = whose > 1.5 ? mix(ink, of(whose, 1).rgb, lineTone) : ink; float a = max(f.x, f.y * 0.85) * (again == 0 ? 1.0 : twice) * drawn(s, 0.0);
      if (line.x <= 0.0) a = f.y * 0.85; c = over(c, mix(tint, accent, hi), a);
    }
    sum += c;
  }
  // A highlighted Part is ringed, as in everything that is drawn flat.
  sum *= 0.25; float ring = 0.0; vec4 here = at(p); if (here.z < 1.5 || of(here.z, 0).a < 0.01) for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236; vec4 b = at(p + vec2(cos(t), sin(t)) * 6.0 * px); if (b.z > 1.5 && b.w < here.w + (here.z < 1.5 ? 9.0 : 0.0)) ring = max(ring, of(b.z, 0).a); }
  sum = over(sum, accent, ring);
  result = sum * share;
}`;
