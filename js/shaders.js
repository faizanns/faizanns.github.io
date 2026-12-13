// Shaders for render.js, WebGL2 / GLSL ES 3.00.
//
// SURFACE  robot and props: one lamp with soft shadows, a painted studio for the reflections, occlusion from baked
//          per-vertex values plus spheres that stand in for the moving limbs
// FLOOR    only darkens what is behind the canvas, so the page itself is the studio backdrop
// LINE     lines of constant pixel width for the debug view

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`;

// The whole robot is one mesh. Every vertex knows its link and is moved by that link's pose.
export const SURFACE_VS = `${HEAD}
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aAO;
layout(location = 2) in uint aId;    // low 6 bits: link, high 2 bits: material
layout(location = 3) in vec4 aOct;   // normal, folded onto an octahedron: coarse, then finer digits

uniform mat4 uVP;
uniform vec4 uLink[156];             // 52 poses as 3 x 4 matrices, row by row
uniform uint uSkip[52];              // spheres that must not shade this link
uniform float uScale;
uniform int uMat;                    // material of a prop, or -1 to use the one of the vertex

out vec3 vP, vN, vL, vLN;            // position and normal, in the world and in the link
out float vAO;
flat out int vMat;
flat out uint vSkip;

void main() {
  int l = int(aId & 63u), k = l * 3;
  vec4 p = vec4(aPos * uScale, 1.);
  vec2 f = aOct.xy + aOct.zw / 127.;
  vec3 n = vec3(f, 1. - abs(f.x) - abs(f.y));
  if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.);

  vP = vec3(dot(uLink[k], p), dot(uLink[k + 1], p), dot(uLink[k + 2], p));
  vN = vec3(dot(uLink[k].xyz, n), dot(uLink[k + 1].xyz, n), dot(uLink[k + 2].xyz, n));
  vL = p.xyz;
  vLN = n;
  vAO = aAO;
  vSkip = uSkip[l];
  vMat = uMat >= 0 ? uMat : int(aId >> 6u);
  gl_Position = uVP * vec4(vP, 1.);
}`;

// Shared by surface and floor: soft shadows and occlusion by spheres
const LIGHT = `
uniform mat4 uSunVP;
uniform vec3 uSun;
uniform sampler2DShadow uShadow;     // the same shadow map twice: compared and filtered ...
uniform sampler2D uDepth;            // ... and as plain depth
uniform float uTexel, uSpan, uWide;  // size of a texel, depth range and width of the shadow map in metres
uniform vec4 uBall[32];
uniform int uBalls;

const vec2 TAP[16] = vec2[16](
  vec2(-.942, -.399), vec2( .946, -.769), vec2(-.094, -.929), vec2( .345,  .294),
  vec2(-.916,  .458), vec2(-.815, -.879), vec2(-.383,  .277), vec2( .975,  .756),
  vec2( .443, -.975), vec2( .537, -.474), vec2(-.265, -.418), vec2( .792,  .191),
  vec2(-.242,  .997), vec2(-.814,  .914), vec2( .200,  .786), vec2( .143, -.141)
);

float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

// Percentage-closer soft shadows: look for blockers, estimate the penumbra from their distance, then filter.
// The sampling pattern is turned by a different angle in every pixel.
float shadow(vec3 P, vec3 N, float soft) {
  vec4 s = uSunVP * vec4(P + N * .004, 1.);
  vec3 c = s.xyz * .5 + .5;
  if (any(lessThan(c, vec3(0.))) || any(greaterThan(c, vec3(1.)))) return 1.;

  float a = noise(gl_FragCoord.xy) * 6.2832, ca = cos(a), sa = sin(a);
  mat2 rot = mat2(ca, sa, -sa, ca);
  float z = c.z - .0009, search = soft * uTexel * 22., sum = 0., n = 0.;
  for (int i = 0; i < 16; i++) {
    float d = texture(uDepth, c.xy + rot * TAP[i] * search).r;
    if (d < z) { sum += d; n++; }
  }
  if (n < .5) return 1.;

  float gap = (z - sum / n) * uSpan, r = clamp(gap * .11 * soft, .0018, .06) / uWide, lit = 0.;
  for (int i = 0; i < 16; i++) lit += texture(uShadow, vec3(c.xy + rot * TAP[i] * r, z));
  return lit / 16.;
}

// How much of the sky above P stays open next to the spheres. Exact for a sphere cut by the horizon of N.
float spheres(vec3 P, vec3 N, uint skip) {
  float open = 1.;
  for (int i = 0; i < uBalls; i++) {
    if (((skip >> uint(i)) & 1u) == 1u) continue;
    vec3 d = uBall[i].xyz - P;
    float r = uBall[i].w, l2 = dot(d, d), l = sqrt(l2), nl = dot(N, d) / l, h2 = l2 / (r * r);
    float o = clamp(nl, 0., 1.) / max(h2, 1.), k = 1. - h2 * nl * nl;
    if (k > 0. && h2 > 1.) {
      float edge = sqrt((h2 - 1.) / max(1. - nl * nl, 1e-4));
      o = nl * acos(clamp(-nl * edge, -1., 1.)) - sqrt(k * (h2 - 1.));
      o = max(o / h2 + atan(sqrt(k / (h2 - 1.))), 0.) / 3.14159;
    }
    open *= 1. - min(o, 1.);
  }
  return open;
}
`;

export const SURFACE_FS = `${HEAD}
in vec3 vP, vN, vL, vLN;
in float vAO;
flat in int vMat;
flat in uint vSkip;

uniform vec3 uEye, uKey;             // camera and lamp
uniform float uSide, uFill;          // -1 mirrors the studio; how solid glass looks from the front
uniform float uTagHalf, uTagLayer;   // half the size of a printed tag, and which one (-1: one per face)
uniform sampler2DArray uTags;
uniform vec4 uTint, uGlass;          // colour and roughness of a prop; colour and amount of glass
${LIGHT}
out vec4 o;

// Light from a rectangular soft box in direction k, seen in direction d
float box(vec3 d, vec3 k, vec3 u, vec2 size, float soft) {
  float f = dot(d, k);
  if (f <= .02) return 0.;
  vec2 p = abs(vec2(dot(d, u), dot(d, cross(k, u))) / f);
  vec2 e = smoothstep(size + soft, size - soft, p);
  return e.x * e.y;
}

// What the plastic reflects: a big soft box front left, a tall strip behind right, a bright ceiling, a dark floor line
vec3 studio(vec3 d, float rough) {
  d.y *= uSide;
  float s = .06 + rough * .8;
  vec3 front = normalize(vec3(.55, -.70, .50)), back = normalize(vec3(-.40, .88, .18));
  vec3 c = mix(vec3(.05, .052, .06), vec3(.34, .36, .39), smoothstep(-.5, .9, d.z));
  c += 2.6 * vec3(1., .985, .96) * box(d, front, normalize(vec3(.70, .55, 0.)), vec2(.50, .46), s);
  c += 2.4 * vec3(.92, .96, 1.) * box(d, back, vec3(0., 0., 1.), vec2(1.1, .15), s);
  c += .9 * smoothstep(.78, .99, d.z);
  return c;
}

// The visor is a dark mirror that leans forward: it also shows the pale floor and a tall light beside the camera
vec3 visor(vec3 d) {
  d.y *= uSide;
  vec3 tall = normalize(vec3(.56, -.80, -.14));
  return vec3(.90, .96, 1.) * (2.1 * box(d, tall, vec3(0., 0., 1.), vec2(.58, .12), .09) + .5 * smoothstep(0., -.7, d.z));
}

void main() {
  vec3 N = normalize(gl_FrontFacing ? vN : -vN), V = normalize(uEye - vP);
  vec3 K = uKey - vP, L = normalize(K), H = normalize(L + V);
  float fall = 6.2 / dot(K, K);      // the key is a real lamp: closer parts are brighter

  vec3 base;
  float rough, f0 = .04, gloss = 1.;
  if (vMat == 0) { base = vec3(.80, .81, .825); rough = .38; }                // white shells
  else if (vMat == 1) { base = vec3(.010, .0105, .012); rough = .36; }        // black parts
  else if (vMat == 2) { base = vec3(.030, .032, .036); rough = .40; }         // hands and logo
  else if (vMat == 3) { base = vec3(.004, .0045, .006); rough = .06; }        // visor
  else if (vMat == 4) {                                                       // printed AprilTags in a coloured frame
    vec3 a = abs(vLN);
    vec2 uv;
    float id;
    if (a.x > .8) { uv = vec2(vLN.x > 0. ? vL.y : -vL.y, vL.z); id = vLN.x > 0. ? 0. : 1.; }
    else if (a.y > .8) { uv = vec2(vLN.y > 0. ? -vL.x : vL.x, vL.z); id = vLN.y > 0. ? 2. : 3.; }
    else { uv = vec2(vL.y, vLN.z > 0. ? -vL.x : vL.x); id = vLN.z > 0. ? 4. : 5.; }
    uv /= uTagHalf;
    float e = max(abs(uv.x), abs(uv.y)), w = fwidth(e) * .7;
    float plate = smoothstep(1. + w, 1. - w, e) * step(.97, max(a.x, max(a.y, a.z)));
    float ink = texture(uTags, vec3(uv.x * .5 + .5, .5 - uv.y * .5, uTagLayer < 0. ? id : uTagLayer)).r;
    base = mix(uTint.rgb, mix(vec3(.012), vec3(.84), ink), plate);
    rough = mix(uTint.a, .7, plate);
    gloss = 1. - .85 * plate;
  }
  else { base = uTint.rgb; rough = uTint.a; }

  float nv = max(dot(N, V), 1e-3), raw = dot(N, L), nl = clamp((raw + .18) / 1.18, 0., 1.);
  float ao = pow(vAO, 1.25) * mix(1., spheres(vP, N, vSkip), .9);
  float sh = raw > -.18 ? mix(shadow(vP, N, 1.), 1., smoothstep(0., -.18, raw)) : 1.;

  // Diffuse light: sky, lamp, rim. Several bounces between white surfaces lift the occlusion.
  vec3 sky = mix(vec3(.115, .115, .125), vec3(.33, .345, .37), N.z * .5 + .5);
  vec3 many = max(vec3(ao), ((ao * (2.04 * base - .33) + (-4.79 * base + .64)) * ao + (2.76 * base + .69)) * ao);
  vec3 lamp = vec3(1., .972, .935) * .92 * fall * nl * nl * mix(sh, 1., .04);
  vec3 rim = vec3(.80, .88, 1.) * .42 * smoothstep(-.1, 1., dot(N, normalize(vec3(-.45, .86 * uSide, .25)))) * ao;
  vec3 col = base * (sky * many + lamp + rim) * (1. - .30 * pow(1. - nv, 3.));

  // Reflections of the studio, and the highlight of the lamp
  vec3 R = reflect(-V, N);
  float fresnel = f0 + (1. - f0) * pow(1. - nv, 5.) * (1. - rough * .9) * gloss;
  float open = clamp(pow(nv + ao, 2.) - 1. + ao, 0., 1.);
  float a2 = rough * rough * rough * rough, nh = max(dot(N, H), 0.), dd = nh * nh * (a2 - 1.) + 1.;
  vec3 mirror = studio(R, rough) + (vMat == 3 ? visor(R) : vec3(0.));
  col += mirror * fresnel * open + vec3(1., .975, .94) * a2 / (3.14159 * dd * dd) * .03 * nl * sh;

  // Filmic curve, then sRGB
  col *= 1.28;
  col = col * (col * 2.51 + .03) / (col * (col * 2.43 + .59) + .14);
  col = mix(col * 12.92, 1.055 * pow(max(col, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, col));

  // Glass: only the outline of a part stays solid
  float glass = uFill + .80 * pow(1. - nv, 1.7), alpha = mix(1., min(glass, 1.), uGlass.a);
  col = mix(col, uGlass.rgb * (.35 + .65 * vAO), uGlass.a);
  o = vec4(col * alpha, alpha);
}`;

export const FLOOR_VS = `${HEAD}
layout(location = 0) in vec2 aPos;
uniform mat4 uVP;
uniform vec3 uCentre;
uniform float uSize;
out vec3 vP;

void main() {
  vP = vec3(aPos * uSize + uCentre.xy, uCentre.z);
  gl_Position = uVP * vec4(vP, 1.);
}`;

export const FLOOR_FS = `${HEAD}
in vec3 vP;
uniform vec3 uCentre;
uniform float uSize, uDark;
${LIGHT}
out vec4 o;

void main() {
  vec3 up = vec3(0., 0., 1.);
  float far = length(vP.xy - uCentre.xy) / uSize, edge = smoothstep(1., .35, far);
  float sh = shadow(vP, up, 2.2), ao = spheres(vP, up, 0u);
  float lit = mix(mix(.70, 1., smoothstep(.1, .8, far)), 1., sh) * mix(.30, 1., ao);
  float a = (1. - lit) * edge * uDark;
  o = vec4(vec3(.045, .055, .075) * a, a);
}`;

export const DEPTH_FS = `${HEAD}
void main() {}`;

// Two triangles per line, as wide as needed on screen. Dashes are measured in pixels along the line.
export const LINE_VS = `${HEAD}
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 aA;
layout(location = 2) in vec3 aB;
layout(location = 3) in vec4 aCol;
layout(location = 4) in vec2 aWD;    // width and dash length
uniform mat4 uVP;
uniform vec2 uPx;
out vec4 vCol;
out vec3 vT;
flat out float vW;

void main() {
  vec4 a = uVP * vec4(aA, 1.), b = uVP * vec4(aB, 1.);
  vec2 sa = a.xy / a.w * uPx, sb = b.xy / b.w * uPx, d = sb - sa;
  float len = max(length(d), 1e-4), w = aWD.x * .5 + 1.;
  d /= len;

  vec4 p = aCorner.x < .5 ? a : b;
  p.xy += (vec2(-d.y, d.x) * aCorner.y + d * (aCorner.x * 2. - 1.)) * w / uPx * p.w;
  gl_Position = p;
  vCol = aCol;
  vW = aWD.x * .5;
  vT = vec3(aCorner.x < .5 ? -w : len + w, aCorner.y * w, aWD.y);
}`;

export const LINE_FS = `${HEAD}
in vec4 vCol;
in vec3 vT;
flat in float vW;
uniform float uOpacity;
out vec4 o;

void main() {
  float a = clamp(vW + .5 - abs(vT.y), 0., 1.);
  if (vT.z > 0.) a *= clamp(abs(fract(vT.x / vT.z) - .5) * vT.z - vT.z * .22 + .5, 0., 1.);
  a *= vCol.a * uOpacity;
  o = vec4(vCol.rgb * a, a);
}`;
