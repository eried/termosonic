// The 3D scene. Wall: camera picture with a relief of sound or heat. Floor: the last seconds, as a landscape.
// Every height and colour comes from measured data. Seen from the front the relief is flat, so positions are exact.
import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { PALETTES, SIZE, table } from "./palettes.js";
import { DEPTH, FOV } from "./fit.js";

const W = 4, H = 3;
export const half = v => THREE.DataUtils.toHalfFloat(v); // for floor rows
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = k => k * k * (3 - 2 * k), GLIDE = 0.42, still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const RAMPS = /* glsl */`
  uniform sampler2D uLut;
  vec3 ramp(float t) { return texture2D(uLut, vec2(clamp(t, 0., 1.) * ${(1 - 1 / SIZE).toFixed(6)} + ${(0.5 / SIZE).toFixed(6)}, .5)).rgb; }`;
const SAMPLE = /* glsl */`
  uniform highp sampler2D uData;
  uniform highp vec2 uSize, uSpan;
  float cell(ivec2 p) { return texelFetch(uData, clamp(p, ivec2(0), ivec2(uSize) - 1), 0).r; }
  vec4 weights(float x) { return .5 * vec4(x*(-1.+x*(2.-x)), 2.+x*x*(-5.+3.*x), x*(1.+x*(4.-3.*x)), x*x*(-1.+x)); }
  float cubic(vec2 uv) {
    vec2 s = uv * uSize - .5; ivec2 i = ivec2(floor(s)); vec4 a = weights(fract(s.x)), b = weights(fract(s.y));
    float sum = 0.;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) sum += a[x] * b[y] * cell(i + ivec2(x - 1, y - 1));
    return sum;
  }
  float level(float v) { return clamp((v - uSpan.x) / (uSpan.y - uSpan.x), 0., 1.); }`;

const RELIEF_VERTEX = /* glsl */`
  ${SAMPLE}
  uniform float uHeight;
  varying vec2 vUv; varying float vT, vRaw, vSoft, vSteep; varying vec3 vNormal2; varying vec3 vView;
  float value(vec2 uv) {
    #ifdef SMOOTH
    return cubic(uv);
    #else
    vec2 s = uv * uSize - .5; ivec2 i = ivec2(floor(s)); vec2 f = fract(s);
    return mix(mix(cell(i), cell(i + ivec2(1,0)), f.x), mix(cell(i + ivec2(0,1)), cell(i + ivec2(1,1)), f.x), f.y);
    #endif
  }
  // The height comes from a calmer picture than the colour, so that noise does not fray the hills.
  float calm(vec2 uv) {
    #ifdef SMOOTH
    return cubic(uv);
    #else
    float sum = 0.;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) sum += cell(ivec2(uv * uSize) + ivec2(x, y)) * float((3 - abs(x)) * (3 - abs(y))) / 81.;
    return sum;
    #endif
  }
  void main() {
    vec2 q = vec2(uv.x, 1. - uv.y), e = 1. / uSize;
    vUv = q; vRaw = value(q); vT = level(vRaw); vSoft = calm(q);
    float dx = level(calm(q + vec2(e.x, 0.))) - level(calm(q - vec2(e.x, 0.)));
    float dy = level(calm(q + vec2(0., e.y))) - level(calm(q - vec2(0., e.y)));
    vec2 rise = vec2(dx / (2. * e.x * ${W}.), dy / (2. * e.y * ${H}.)) * uHeight;
    vNormal2 = normalize(normalMatrix * vec3(-rise.x, rise.y, 1.));
    vSteep = length(rise);
    vec4 p = modelViewMatrix * vec4(position.xy, position.z + level(vSoft) * uHeight, 1.);
    vView = -p.xyz;
    gl_Position = projectionMatrix * p;
  }`;

const RELIEF_FRAGMENT = /* glsl */`
  ${SAMPLE}
  uniform float uOpacity, uContour, uTime; uniform bool uGlow, uFine; uniform vec3 uSource; uniform vec2 uAlarm;
  uniform int uStyle, uMix; uniform vec3 uWarm, uLoud; uniform bool uCut; uniform sampler2D uMask, uPair;
  varying vec2 vUv; varying float vT, vRaw, vSoft, vSteep; varying vec3 vNormal2; varying vec3 vView;
  ${RAMPS}
  void main() {
    float raw = uFine ? cubic(vUv) : vRaw, t = uFine ? level(raw) : vT;
    vec3 n = normalize(vNormal2), v = normalize(vView);
    float light = .62 + .38 * max(0., dot(n, normalize(vec3(-.35, .6, .75)))), rim = pow(1. - abs(dot(n, v)), 2.5);
    vec3 c = ramp(t) * mix(1., light * 1.15, uGlow ? .45 : .75) + rim * .22 * ramp(min(1., t + .25));
    float q = (uGlow ? raw : vSoft) / uContour, line = 1. - smoothstep(.6, 1.6, abs(fract(q - .5) - .5) / max(fwidth(q), 1e-5));
    float a = uGlow ? smoothstep(.02, .5, vT) * uOpacity : uOpacity;
    if (uGlow || uStyle == 0) c = mix(c, uGlow ? vec3(1.) : vec3(0.), line * (uGlow ? .5 : .16));
    if (uMix > 0) { // sound and heat as one. 1: through the palette, 2: one colour for each
      float seen = t;
      if (uMix == 2) { vec2 p = texture2D(uPair, vUv).rg; seen = max(p.r, p.g); c = (p.r * uWarm + p.g * uLoud) * mix(1., light * 1.15, .6) + rim * .1; }
      c = mix(c, vec3(0.), line * .12);
      a *= smoothstep(.03, .4, seen);
      if (uCut) a *= 1. - smoothstep(4., 8., vSteep);
      if (a < .01) discard;
    } else if (!uGlow) {
      if (uStyle == 2) { a *= line; c = ramp(min(1., t + .2)) * 1.25; }                                             // lines
      if (uStyle == 3) { vec2 d = fract(vUv * uSize / 3.) - .5; a *= 1. - smoothstep(.2 + .2 * t, .3 + .2 * t, length(d)); c = ramp(t) * 1.3; } // dots
      if (uStyle == 4) { a *= .16 + .84 * clamp(rim * 1.6 + pow(t, 3.), 0., 1.); c = ramp(min(1., t + .15)) * (.8 + rim); } // glass
      a *= texture2D(uMask, vUv).r;
      if (uCut) a *= 1. - smoothstep(4., 8., vSteep); // the cliff between warm and cold is not a surface
      if (a < .02) discard;
    }
    if (raw > uAlarm.y || raw < uAlarm.x) c = mix(c, vec3(1., .16, .12), .45 + .3 * sin(uTime * 9.));
    if (uGlow) {
      a = max(a, line * smoothstep(.01, .12, vT) * .75 * uOpacity);
      if (uSource.z > 0.) {
        float d = length((vUv - uSource.xy) * vec2(${W}., ${H}.)), r = fract(uTime * .7) * 1.3;
        float ring = (1. - smoothstep(0., .03, abs(d - r))) * (1. - r / 1.3) * uSource.z;
        c = mix(c, vec3(.75, .95, 1.), ring); a = max(a, ring * .8);
      }
      if (a < .01) discard;
    }
    gl_FragColor = vec4(c, a);
  }`;

const FLOOR_VERTEX = /* glsl */`
  uniform sampler2D uData; uniform float uNow, uCols, uSpanCols, uHeight; uniform vec2 uMap;
  varying vec2 vUv; varying float vT, vIn; varying vec3 vPos;
  uniform vec2 uSoft; // half a step across and along, to round off saw teeth
  float one(vec2 q) { return clamp(texture2D(uData, vec2(q.x, (uNow - q.y * uSpanCols) / uCols)).r * uMap.x + uMap.y, 0., 1.); }
  float at(vec2 q) { return uSoft.x == 0. ? one(q) : (2. * one(q) + one(q + uSoft) + one(q - uSoft) + one(q + uSoft * vec2(1., -1.)) + one(q + uSoft * vec2(-1., 1.)) + one(q + uSoft * vec2(2., 0.)) + one(q - uSoft * vec2(2., 0.))) / 8.; }
  void main() {
    vec2 q = vec2(uv.x, 1. - uv.y);
    float col = uNow - q.y * uSpanCols;
    vUv = q; vIn = step(0., col) * step(col, uCols); vT = at(q) * vIn;
    vec4 p = modelViewMatrix * vec4(position.x, vT * uHeight, position.z, 1.);
    vPos = p.xyz; gl_Position = projectionMatrix * p;
  }`;

const FLOOR_FRAGMENT = /* glsl */`
  uniform vec2 uBand, uGrid, uKeep; uniform float uNow, uShow;
  varying vec2 vUv; varying float vT, vIn; varying vec3 vPos;
  ${RAMPS}
  float grid(float x) { return 1. - smoothstep(.5, 1.5, abs(fract(x - .5) - .5) / max(fwidth(x), 1e-5)); }
  void main() {
    vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
    float inside = step(uBand.x, vUv.x) * step(vUv.x, uBand.y), edge = max(1. - abs(vUv.x - uBand.x) / fwidth(vUv.x) / 1.6, 1. - abs(vUv.x - uBand.y) / fwidth(vUv.x) / 1.6);
    vec3 c = ramp(vT * 1.02) * (.6 + .55 * max(0., dot(n, normalize(vec3(-.4, .75, .5)))));
    c *= mix(.42, 1.15, inside);
    c = mix(c, vec3(.35, .42, .5), .28 * max(grid(vUv.x * uGrid.x), grid((uNow - vUv.y * uGrid.y))));
    c = mix(c, vec3(.9, .97, 1.), clamp(edge, 0., 1.) * .8 * step(.001, uBand.x) );
    float w = fwidth(vT) + 1e-4;
    float a = vIn * uShow * (1. - smoothstep(.7, 1., vUv.y)) * smoothstep(-w, w, vT - uKeep.x) * smoothstep(-w, w, uKeep.y - vT);
    if (a < .01) discard;
    gl_FragColor = vec4(c, a);
  }`;

const data = (w, h, type, array) => {
  const t = new THREE.DataTexture(array, w, h, THREE.RedFormat, type);
  if (type === THREE.HalfFloatType) t.internalFormat = "R16F";
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setClearColor(0x090b0e);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 80);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 0.35, maxDistance: 22, maxPolarAngle: 1.62, zoomToCursor: true, rotateSpeed: 0.75, zoomSpeed: 0.9 });
    this.controls.addEventListener("start", () => { this.move = null; });
    this.wall = new THREE.Group();
    this.scene.add(this.wall);
    this.ray = new THREE.Raycaster();
    this.turn = 0; this.height = 1; this.raise = 1; this.view = "3d"; this.move = null; this.layers = {}; this.focus = "sound";
    this.look = { picture: 1, heat: 0.92, sound: 0.85, floor: 1, spread: 0 }; this.at = 0.5; this.mixing = false; this.cut = {}; this.lift = { heat: 0, sound: 0, mix: 0 }; this.held = {};
    this.luts = {};
    for (const [n, p] of [["sound", "Ocean"], ["heat", "Iron"], ["floor", "Iron"], ["mix", "Dusk"]]) {
      const t = this.luts[n] = new THREE.DataTexture(table(PALETTES[p]), SIZE, 1, THREE.RGBAFormat);
      t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    }
    this.shade = { uPicture: { value: null }, uDim: { value: 0.72 }, uHas: { value: false } };
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.ShaderMaterial({ uniforms: this.shade,
      vertexShader: "varying vec2 vUv; void main() { vUv = vec2(uv.x, 1. - uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: `uniform sampler2D uPicture; uniform float uDim; uniform bool uHas; varying vec2 vUv;
        float grid(float x) { return 1. - smoothstep(.5, 1.5, abs(fract(x - .5) - .5) / max(fwidth(x), 1e-5)); }
        void main() { vec3 c = uHas ? texture2D(uPicture, vUv).rgb * uDim : vec3(.055, .065, .08) + .05 * max(grid(vUv.x * 8.), grid(vUv.y * 6.));
          gl_FragColor = vec4(gl_FrontFacing ? c : c * .35, 1.); }`, side: THREE.DoubleSide }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(picture.geometry), new THREE.LineBasicMaterial({ color: 0x55606c }));
    this.wall.add(picture, edge);
    this.picture = picture; this.edge = edge;
    picture.matrixAutoUpdate = edge.matrixAutoUpdate = false;
  }

  relief(name, cols, rows, sx, sy, smooth, glow) {
    const old = this.layers[name];
    if (old) { this.wall.remove(old.mesh); old.mesh.geometry.dispose(); old.mesh.material.dispose(); old.texture.dispose(); old.mask.dispose(); old.pair.dispose(); }
    const values = new Float32Array(cols * rows), texture = data(cols, rows, THREE.FloatType, values), mask = data(cols, rows, THREE.UnsignedByteType, new Uint8Array(cols * rows).fill(255));
    const pair = new THREE.DataTexture(new Uint8Array(name === "mix" ? cols * rows * 2 : 2), name === "mix" ? cols : 1, name === "mix" ? rows : 1, THREE.RGFormat);
    mask.minFilter = mask.magFilter = pair.minFilter = pair.magFilter = THREE.LinearFilter; pair.unpackAlignment = 1; pair.needsUpdate = true;
    const uniforms = { uData: { value: texture }, uSize: { value: new THREE.Vector2(cols, rows) }, uSpan: { value: new THREE.Vector2(0, 1) }, uHeight: { value: 1 },
      uOpacity: { value: 1 }, uContour: { value: 1 }, uLut: { value: this.luts[name] }, uFine: { value: false }, uStyle: { value: 0 }, uCut: { value: true }, uMask: { value: mask }, uPair: { value: pair }, uMix: { value: name === "mix" ? 1 : 0 }, uWarm: { value: new THREE.Vector3(1, .56, .12) }, uLoud: { value: new THREE.Vector3(.12, .5, 1) }, uAlarm: { value: new THREE.Vector2(-1e9, 1e9) }, uGlow: { value: glow }, uTime: { value: 0 }, uSource: { value: new THREE.Vector3() } };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H, sx, sy), new THREE.ShaderMaterial({ uniforms, vertexShader: RELIEF_VERTEX, fragmentShader: RELIEF_FRAGMENT,
      defines: smooth ? { SMOOTH: 1 } : {}, transparent: true, depthWrite: !glow, side: THREE.DoubleSide }));
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = glow ? 2 : 1;
    mesh.frustumCulled = false;
    this.wall.add(mesh);
    return this.layers[name] = { mesh, uniforms, values, texture, mask, pair, cols, rows, size: 1, place: [1, 0, 0, 0, 1, 0, 0, 0, 1], tall: glow ? 1.15 : 0.95 };
  }

  remove(name) {
    const l = this.layers[name];
    if (!l) return;
    (name === "floor" ? this.scene : this.wall).remove(l.mesh);
    if (name !== "floor") l.mesh.geometry.dispose();
    l.mesh.material.dispose(); l.texture.dispose(); l.mask?.dispose(); l.pair?.dispose();
    delete this.layers[name];
    if (name === "floor") this.gone();
  }
  // The floor of the other kind comes: this one sinks and fades first, then the new one rises.
  leave() {
    const l = this.layers.floor, up = this.risen(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (l && !up && !still) { // back again before it rose at all: the one before it goes on sinking
      this.scene.remove(l.mesh); l.mesh.material.dispose(); l.texture.dispose(); delete this.layers.floor;
      return;
    }
    this.gone();
    if (!l) return;
    if (still) { this.remove("floor"); return; }
    const lut = l.uniforms.uLut.value.clone(); // the colours of the floor are about to change
    lut.source = new THREE.TextureSource({ ...lut.image, data: lut.image.data.slice() }); lut.needsUpdate = true;
    l.uniforms.uLut.value = lut;
    this.leaving = { ...l, lut, at: (1 - up) / 2 }; // from the height it has now
    delete this.layers.floor;
  }
  risen() { return this.leaving ? Math.max(0, 2 * this.leaving.at - 1) : 1; }
  gone() {
    const l = this.leaving;
    if (!l) return;
    this.scene.remove(l.mesh); l.mesh.material.dispose(); l.texture.dispose(); l.lut.dispose();
    this.leaving = null;
  }

  // values: one row of `bins` per step in time, 8 bit (0 to 1) or half floats (any unit, see uMap).
  floor(values, bins, cols, spanCols, ramp, height) {
    if (this.layers.floor) this.remove("floor");
    const texture = data(bins, cols, values instanceof Uint16Array ? THREE.HalfFloatType : THREE.UnsignedByteType, values);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    const uniforms = { uData: { value: texture }, uNow: { value: 0 }, uCols: { value: cols }, uSpanCols: { value: spanCols }, uHeight: { value: height }, uMap: { value: new THREE.Vector2(1, 0) },
      uBand: { value: new THREE.Vector2(0, 1) }, uGrid: { value: new THREE.Vector2(10, 8) }, uShow: { value: 1 }, uKeep: { value: new THREE.Vector2(-9, 9) }, uSoft: { value: new THREE.Vector2() }, uLut: { value: ramp } };
    const g = this.sheet ??= new THREE.PlaneGeometry(W, DEPTH, 255, 260).rotateX(-Math.PI / 2).scale(1, 1, -1); // "now" is at the foot of the wall; kept, it takes long to make
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: FLOOR_VERTEX, fragmentShader: FLOOR_FRAGMENT, transparent: true, side: THREE.DoubleSide }));
    mesh.position.set(0, 0, DEPTH / 2 + 0.05);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    mesh.renderOrder = 3;
    return this.layers.floor = { mesh, uniforms, texture, tall: height };
  }

  setColours(name, bytes) { this.luts[name].image.data.set(bytes); this.luts[name].needsUpdate = true; }

  setPicture(bitmap) {
    let t = this.shade.uPicture.value;
    if (bitmap && (!t || t.image.width !== bitmap.width || t.image.height !== bitmap.height)) {
      t?.dispose();
      t = this.shade.uPicture.value = new THREE.Texture(bitmap);
      t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    }
    if (bitmap) { t.image = bitmap; t.needsUpdate = true; }
    this.shade.uHas.value = !!bitmap;
  }

  get wide() { return this.turn % 2 ? H : W; }
  get high() { return this.turn % 2 ? W : H; }

  // glide: the picture moves to its new place instead of jumping there, when only the room around it changed.
  resize(w, h, top, bottom, left, right, ratio = Math.min(devicePixelRatio || 1, 2), keep = false, glide = false) {
    glide &&= this.w === w && this.h === h && !!this.off && !still();
    const was = this.lean, off = [(right - left) / 2, (bottom - top) / 2]; // centre the scene in the space the controls leave free
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    Object.assign(this, { w, h, off, free: { top, w: Math.max(80, w - left - right), h: Math.max(80, h - top - bottom) } });
    this.camera.aspect = w / h;
    this.slide = glide && (was[0] !== off[0] || was[1] !== off[1]) ? { from: was, at: 0 } : null;
    this.shift(this.slide ? was : off);
    if (!keep) this.go(this.view, !glide, GLIDE);
  }
  get lean() { const s = this.slide, e = s ? ease(s.at) : 1; return s ? s.from.map((a, i) => a + (this.off[i] - a) * e) : this.off ?? [0, 0]; }
  shift([x, y]) { this.camera.setViewOffset(this.w, this.h, x, y, this.w, this.h); this.camera.updateProjectionMatrix(); }

  // The camera as plain numbers, for keyframes: where it looks, and where it stands from there.
  get pose() { const o = this.controls.target, p = this.camera.position; return { look: o.toArray(), from: p.clone().sub(o).toArray() }; }
  set pose({ look, from }) {
    this.move = null;
    this.controls.target.fromArray(look);
    this.camera.position.fromArray(from).add(this.controls.target);
    this.controls.enableDamping = false; this.controls.update(); this.controls.enableDamping = true; // drops what is left of a drag
  }

  // Fly straight to a place on a layer, as near as `size` (parts of its width) asks for.
  zoomTo(u, v, name, size = 0.3) {
    const m = this.layers[name]?.mesh;
    if (!m) return;
    const target = m.localToWorld(new THREE.Vector3((u - 0.5) * W, (0.5 - v) * H, 0)), dir = this.camera.position.clone().sub(this.controls.target).normalize().add(new THREE.Vector3(0, 0, 1.2)).normalize(); // more from the front, where places match
    const dist = Math.max(0.6, size * W * this.layers[name].size * 0.8 / Math.tan(FOV * Math.PI / 360));
    this.move = { to: { target, position: target.clone().addScaledVector(dir, dist) }, from: { position: this.camera.position.clone(), target: this.controls.target.clone() }, at: 0 };
  }

  // Keys held down: turn, tilt, zoom, side and up, each -1, 0 or 1.
  steer(dt) {
    const { turn = 0, tilt = 0, zoom = 0, side = 0, up = 0 } = this.held;
    if (!turn && !tilt && !zoom && !side && !up) return false;
    this.move = null;
    const c = this.controls, s = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(c.target)), e = this.camera.matrix.elements, step = s.radius * 0.7 * dt;
    s.theta += turn * 1.5 * dt; s.phi = clamp(s.phi - tilt * 1.1 * dt, 0.05, c.maxPolarAngle); s.radius = clamp(s.radius * Math.exp(-zoom * 1.4 * dt), c.minDistance, c.maxDistance);
    for (const [k, at] of [[side, 0], [up, 4]]) c.target.add(new THREE.Vector3(e[at], e[at + 1], e[at + 2]).multiplyScalar(k * step));
    this.camera.position.setFromSpherical(s).add(c.target);
    return true;
  }

  // How far back the whole scene needs the camera in a picture of this shape, against other shapes.
  reach(aspect) { return Math.max(this.high + 1.5, (this.wide + 1.9) / aspect); }
  // Fly to "front", "3d" or "top" (the floor as a map: what was when). "floor" is low over the floor, for videos.
  go(view, now = false, time = 0.8) {
    this.view = view;
    const t = Math.tan(FOV * Math.PI / 360), part = [this.free.w / this.w, this.free.h / this.h], h = this.high;
    const fit = (w, tall) => Math.max(tall / 2 / t / part[1], w / 2 / t / this.camera.aspect / part[0]);
    const poses = {
      front: [[0, h / 2, 0], [0, 0, 1], fit(this.wide, h)],
      "3d": [[0, h * 0.34, 0.9], [0.55, 0.4, 1], fit(this.wide + 1.9, h + 1.5) + 1.2],
      floor: [[0, 0.5, 1.9], [-0.3, 0.75, 1], fit(this.wide + 0.8, 3.4) + 1.9],
      top: [[0, 0, DEPTH / 2], [0, 1, 0.001], fit(this.wide + 1.4, DEPTH + 0.7)],
    }, [target, dir, dist] = poses[view];
    const to = { target: new THREE.Vector3(...target) };
    to.position = new THREE.Vector3(...dir).normalize().multiplyScalar(dist).add(to.target);
    if (now || still()) {
      this.camera.position.copy(to.position); this.controls.target.copy(to.target); this.controls.update(); this.move = null;
    } else this.move = { to, from: { position: this.camera.position.clone(), target: this.controls.target.clone() }, at: 0, time };
  }

  // For lining pictures up: dragging moves the view instead of turning it.
  flat(on) { Object.assign(this.controls, { enableRotate: !on, screenSpacePanning: true }); this.controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE; this.controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE; }

  setTurn(turn) { this.turn = turn; this.go(this.view); }

  // Returns true while the picture is still moving.
  render(dt) {
    if (this.move) {
      const m = this.move, k = m.at = Math.min(1, m.at + dt / (m.time ?? 0.8)), e = ease(k);
      // Turn around the target instead of cutting through the scene.
      const a = m.from.position.clone().sub(m.from.target), b = m.to.position.clone().sub(m.to.target);
      const s = new THREE.Spherical().setFromVector3(a), u = new THREE.Spherical().setFromVector3(b);
      let d = u.theta - s.theta;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      s.set(s.radius + (u.radius - s.radius) * e, s.phi + (u.phi - s.phi) * e, s.theta + d * e);
      this.controls.target.lerpVectors(m.from.target, m.to.target, e);
      this.camera.position.setFromSpherical(s).add(this.controls.target);
      if (k === 1) this.move = null;
    }
    if (this.slide) { const s = this.slide; s.at = Math.min(1, s.at + dt / GLIDE); this.shift(this.lean); if (s.at === 1) this.slide = null; }
    const steered = this.steer(dt);
    let moving = this.controls.update() || !!this.move || !!this.slide || steered;
    this.wall.position.y = this.high / 2;
    this.wall.rotation.z = -this.turn * Math.PI / 2;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize(), x = clamp((Math.acos(clamp(dir.z, -1, 1)) - 0.04) / 0.4, 0, 1);
    this.raise = x * x * (3 - 2 * x);
    // Only the layer in focus rises. The other one stays flat, and sound is always seen through heat.
    // Seen from the front there is no height and no distance between the layers, so places match.
    const { look, blend } = this, away = look.spread * this.raise, front = blend > 0.5 ? "mix" : this.focus === "mix" ? "heat" : this.focus;
    ["heat", "sound", "mix"].forEach((n, i) => {
      const l = this.layers[n];
      if (!l) return;
      const to = n === front ? 1 : 0, d = to - this.lift[n];
      this.lift[n] = Math.abs(d) < 0.004 ? to : this.lift[n] + d * (1 - Math.exp(-dt * 7));
      if (this.lift[n] !== to) moving = true;
      l.uniforms.uHeight.value = this.lift[n] * l.tall * l.size * this.height * this.raise; // a smaller picture has lower hills
      const under = i === 1 && this.shown("heat") > 0.01 ? this.layers.heat.uniforms.uHeight.value * Math.min(1, away * 2) : 0; // stay clear of the hills behind
      this.put(l, [0.012, 0.02, 0.012][i] + under + away * (this.layers.heat && i === 1 ? 2 : 1));
      l.uniforms.uOpacity.value = (n === "mix" ? 0.95 * blend : this.shown(n) * (1 - blend));
      l.mesh.visible = l.uniforms.uOpacity.value > 0.01;
    });
    if (this.layers.sound) this.layers.sound.mesh.material.depthTest = this.focus === "sound" || away > 0.05;
    this.shade.uDim.value = 0.78 * look.picture;
    this.picture.visible = look.picture > 0.01;
    const f = this.layers.floor;
    const old = this.leaving, show = (l, x) => { l.uniforms.uShow.value = this.raise * look.floor * x; l.uniforms.uHeight.value = l.tall * x * (2 - x); l.mesh.visible = l.uniforms.uShow.value > 0.01; };
    if (old) { old.at = Math.min(1, old.at + dt / 0.45); moving = true; show(old, Math.max(0, 1 - 2 * old.at)); }
    if (f) show(f, this.risen());
    if (old?.at === 1) this.gone();
    this.gl.render(this.scene, this.camera);
    return moving;
  }

  // Where a picture lies on the wall, as a matrix in parts of its width, y down. size: how large it is there.
  setPlace(name, place, size = 1) {
    if (name === "camera") { for (const mesh of [this.picture, this.edge]) this.put({ mesh, place }, 0); return; }
    for (const n of name === "heat" ? ["heat", "mix"] : [name]) { const l = this.layers[n]; if (l) { l.place = place; l.size = size; this.put(l, l.z ?? 0.012); } }
  }
  // Puts a layer on the wall, z in front of it. With pulled corners the last row is not 0 0 0 1; every point is divided by it.
  put(l, z) {
    const [a, b, c, d, e, f, g, h, i] = l.place; // in parts of the width, y down
    l.z = z;
    l.mesh.matrix.set(a, -b, 0, c * W, -d, e, 0, -f * W, g / W * z, -h / W * z, 1, i * z, g / W, -h / W, 0, i);
    l.mesh.matrixWorldNeedsUpdate = true;
  }
  // How much of heat or sound is seen, from the slider and from its own strength. `cut`: left out at this moment, in Edit.
  shown(name) { return this.layers[name] && !this.cut[name] ? this.look[name] * Math.min(1, 2 * (name === "heat" ? this.at : 1 - this.at)) : 0; }
  // How much of the picture that a formula makes of both. It comes in on the way from one end to the other.
  get blend() { return this.mixing && this.layers.mix && !this.cut.heat && !this.cut.sound ? Math.min(1, Math.min(this.at, 1 - this.at) / 0.2) : 0; }
  // With both as one picture, places on heat lie on that picture.
  layer(name) { return this.blend > 0.5 && name === "heat" ? this.layers.mix : this.layers[name]; }
  zoomBy(k) { // nearer (k over 1) or farther
    const c = this.controls, d = this.camera.position.clone().sub(c.target), r = clamp(d.length() / k, c.minDistance, c.maxDistance);
    this.move = { to: { target: c.target.clone(), position: c.target.clone().add(d.setLength(r)) }, from: { position: this.camera.position.clone(), target: c.target.clone() }, at: 0.4 };
  }

  levelAt(u, v, l) {
    if (!l) return 0;
    const c = clamp(Math.floor(u * l.cols), 0, l.cols - 1), r = clamp(Math.floor(v * l.rows), 0, l.rows - 1), s = l.uniforms.uSpan.value;
    return clamp((l.values[r * l.cols + c] - s.x) / (s.y - s.x), 0, 1) || 0;
  }

  // Place on the wall (u, v from the top left of the sensor picture) to a place on the screen.
  onScreen(u, v, name) {
    const l = this.layer(name), z = this.levelAt(u, v, l) * l.uniforms.uHeight.value;
    l.mesh.updateWorldMatrix(true, false);
    return this.toScreen(l.mesh.localToWorld(new THREE.Vector3((u - 0.5) * W, (0.5 - v) * H, z + 0.008)));
  }
  wallOnScreen(x, y) { this.wall.updateWorldMatrix(true, false); return this.toScreen(this.wall.localToWorld(new THREE.Vector3(x * W, -y * W, 0.02))); } // parts of its width from the middle, y down
  floorOnScreen(x, age) { return this.toScreen(new THREE.Vector3((x - 0.5) * W, 0, 0.05 + age * DEPTH)); }
  toScreen(p) {
    p.project(this.camera);
    return { x: (p.x + 1) / 2 * this.w, y: (1 - p.y) / 2 * this.h, behind: p.z > 1 };
  }

  // Place on the screen to the flat wall, in parts of its width from the middle, y down.
  onWall(x, y) {
    this.ray.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.camera);
    const o = this.wall.worldToLocal(this.ray.ray.origin.clone()), d = this.wall.worldToLocal(this.ray.ray.origin.clone().add(this.ray.ray.direction)).sub(o), k = -o.z / d.z;
    return { x: (o.x + d.x * k) / W, y: -(o.y + d.y * k) / W };
  }

  // Place on the screen to a place on the relief, or null.
  pick(x, y, name = this.focus) {
    this.ray.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.camera);
    const l = this.layers[name];
    if (!l) return null;
    // Two points of the ray close to the picture, seen from the picture. Far away its pulled corners would fold space.
    const from = this.wall.worldToLocal(this.ray.ray.origin.clone()), way = this.wall.worldToLocal(this.ray.ray.origin.clone().add(this.ray.ray.direction)).sub(from), tall = l.uniforms.uHeight.value, n = 80;
    if (Math.abs(way.z) < 1e-4) return null;
    const near = z => { const k = (z - from.z) / way.z; return k > 0 ? l.mesh.worldToLocal(this.wall.localToWorld(from.clone().addScaledVector(way, k))) : null; }, o = near(l.z + Math.max(0.05, tall)) , foot = near(l.z);
    if (!o || !foot) return null;
    const p = foot.clone().sub(o);
    for (let i = 0; i <= n; i++) {
      const z = tall * (1 - i / n), k = (z - o.z) / p.z, u = (o.x + p.x * k) / W + 0.5, v = 0.5 - (o.y + p.y * k) / H;
      if (u >= 0 && v >= 0 && u < 1 && v < 1 && (i === n || this.levelAt(u, v, l) * tall >= z)) return { u, v };
    }
    return null;
  }
}
