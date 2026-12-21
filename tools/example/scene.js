// The pump room of the built-in example. Everything in it is made here, nothing is photographed or measured.
// It is drawn twice from the same place: as a camera sees it, and as temperatures. render.py serves this page and keeps what it makes.
import * as THREE from "../../web/vendor/three.module.js";

const W = 640, H = 480, SHOTS = 12, SAMPLES = +(new URLSearchParams(location.search).get("samples") || 160), TW = 256, TH = 192;
const SPOKES = 6, LEAK = { u: 0.7, v: 0.3 }, BEARING = { u: 0.53, v: 0.68 };
const say = text => { document.title = text; document.getElementById("say").textContent = text; };
let seed = 5;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ---------- textures out of noise ----------
const lattice = Float32Array.from({ length: 65536 }, rnd), cell = (x, y) => lattice[(y & 255) * 256 + (x & 255)];
function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (cell(i, j) * (1 - u) + cell(i + 1, j) * u) * (1 - v) + (cell(i, j + 1) * (1 - u) + cell(i + 1, j + 1) * u) * v; }
const fbm = (x, y, n = 5) => { let s = 0, k = 0.5, f = 1; for (let i = 0; i < n; i++, k /= 2, f *= 2) s += k * noise(x * f + 17 * i, y * f + 5 * i); return s; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function texture(size, f, colour = true, repeat = null) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"), d = g.createImageData(size, size);
  for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) { const v = f(x / size, y / size); for (let k = 0; k < 3; k++) d.data[p + k] = 255 * clamp(Array.isArray(v) ? v[k] : v); d.data[p + 3] = 255; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (colour) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.repeat.set(...repeat);
  return t;
}
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

// painted brick, with dirt rising from the floor
const brick = (u, v) => { const rows = 62, r = Math.floor(v * rows), x = u * 21 + (r % 2) * 0.5, fx = x % 1, fy = v * rows % 1, edge = Math.min(fx * 2.9, (1 - fx) * 2.9, fy, 1 - fy); return step(0.04, 0.17, edge + 0.05 * (noise(u * 250, v * 250) - 0.5)); };
const wallMap = texture(2048, (u, v) => {
  const b = brick(u, v), tone = 0.9 + 0.1 * cell(Math.floor(u * 21 + (Math.floor(v * 62) % 2) * 0.5) + 3, Math.floor(v * 62) + 9), dirt = step(0.45, 0.8, fbm(u * 7, v * 5)) * 0.18 + step(0.62, 1, v) * 0.22 * (0.5 + fbm(u * 12, v * 4));
  const paint = v > 0.565 ? [0.36, 0.45, 0.45] : [0.75, 0.74, 0.69]; // the lower part of the wall in another colour, as in many plants
  return mix(mix(paint.map(x => x * tone), [0.3, 0.28, 0.25], dirt), [0.3, 0.3, 0.29], (1 - b) * 0.22);
});
const wallBump = texture(2048, (u, v) => brick(u, v) * 0.75 + 0.25 * fbm(u * 60, v * 60), false);
const floorMap = texture(1024, (u, v) => { const n = fbm(u * 9, v * 9), oil = step(0.56, 0.66, fbm(u * 3.1 + 4, v * 3.1 + 1.7)); return mix(mix([0.4, 0.41, 0.41], [0.5, 0.5, 0.48], n), [0.13, 0.12, 0.11], 0.65 * oil); });
const floorRough = texture(512, (u, v) => 0.75 - 0.5 * step(0.56, 0.66, fbm(u * 3.1 + 4, v * 3.1 + 1.7)) + 0.15 * fbm(u * 40, v * 40), false);
const concrete = texture(512, (u, v) => { const n = fbm(u * 14, v * 14); return mix([0.5, 0.49, 0.46], [0.63, 0.62, 0.58], n).map(x => x * (0.9 + 0.2 * noise(u * 200, v * 200))); });
const cast = texture(512, (u, v) => fbm(u * 70, v * 70, 3), false), scratched = texture(512, (u, v) => 0.25 + 0.3 * fbm(u * 5, v * 160, 4), false);
const worn = (c, k = 0.16) => texture(512, (u, v) => mix(c, c.map(x => x * 0.35 + 0.04), k * step(0.5, 0.72, fbm(u * 8 + c[0] * 30, v * 8)) + 0.5 * step(0.7, 0.78, fbm(u * 26 + 8, v * 26))));

const paint = (c, o = {}) => new THREE.MeshStandardMaterial({ map: worn(c), bumpMap: cast, bumpScale: 0.5, roughness: 0.46, metalness: 0.1, ...o });
const steel = (o = {}) => new THREE.MeshStandardMaterial({ color: "#b9bcbd", metalness: 1, roughness: 0.34, roughnessMap: scratched, ...o });
const MAT = {
  wall: new THREE.MeshStandardMaterial({ map: wallMap, bumpMap: wallBump, bumpScale: 1.6, roughness: 0.82 }), floor: new THREE.MeshStandardMaterial({ map: floorMap, roughnessMap: floorRough, roughness: 1 }),
  concrete: new THREE.MeshStandardMaterial({ map: concrete, bumpMap: cast, bumpScale: 1.5, roughness: 0.92 }), motor: paint([0.12, 0.33, 0.42]), frame: paint([0.2, 0.22, 0.23], { roughness: 0.6 }),
  housing: paint([0.36, 0.39, 0.4], { roughness: 0.5, bumpScale: 0.6 }), pipe: new THREE.MeshStandardMaterial({ map: texture(512, (u, v) => mix([0.2, 0.4, 0.6], [0.15, 0.31, 0.47], 0.6 * step(0.45, 0.75, fbm(u * 6, v * 6))), true, [1, 14]), roughness: 0.33, metalness: 0.1 }), flange: paint([0.4, 0.43, 0.45], { metalness: 0.6, roughness: 0.42 }),
  steel: steel(), bolt: steel({ color: "#8f9294", roughness: 0.42 }), dark: new THREE.MeshStandardMaterial({ color: "#1b1c1d", roughness: 0.6 }), rubber: new THREE.MeshStandardMaterial({ color: "#c4501c", roughness: 0.7 }),
  wheel: paint([0.5, 0.17, 0.12], { roughness: 0.5 }), rim: steel({ roughness: 0.3 }), red: paint([0.62, 0.08, 0.06]), yellow: paint([0.85, 0.62, 0.06]), white: new THREE.MeshStandardMaterial({ color: "#e9e8e2", roughness: 0.5 }),
  glass: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.05, transparent: true, opacity: 0.13 }), brass: steel({ color: "#cfae74", roughness: 0.42, roughnessMap: null }), zinc: steel({ color: "#a9adae", roughness: 0.5 }),
};

// ---------- things ----------
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 20);
camera.position.set(-0.34, 1.2, 2.95); camera.lookAt(0.06, 0.7, 0.12); camera.updateMatrixWorld();
// The place in the room that is seen at (u, v), at the depth z.
const at = ({ u, v }, z) => { const p = new THREE.Vector3(2 * u - 1, 1 - 2 * v, 0.5).unproject(camera), d = p.sub(camera.position); return camera.position.clone().addScaledVector(d, (z - camera.position.z) / d.z); };
const Z = 0.42, hub = at(BEARING, Z + 0.06), AXIS = hub.y, BX = hub.x, PIPE = 0.15, joint = at(LEAK, PIPE + 0.06), PX = joint.x, PY = joint.y;
// heat: { t: °C, kind: what else changes it, see the shader below }
function add(geometry, material, x, y, z, heat, turn = null, parent = scene) {
  const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); if (turn) m.rotation.set(...turn);
  m.castShadow = m.receiveShadow = true; m.userData.heat = { t: 21.5, kind: 0, ...heat }; parent.add(m); return m;
}
// A box whose edges catch the light.
function block(w, h, d, r = 0.006) {
  const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
  s.moveTo(-a, -b - r); s.lineTo(a, -b - r); s.absarc(a, -b, r, -Math.PI / 2, 0); s.lineTo(a + r, b); s.absarc(a, b, r, 0, Math.PI / 2); s.lineTo(-a, b + r); s.absarc(-a, b, r, Math.PI / 2, Math.PI); s.lineTo(-a - r, -b); s.absarc(-a, -b, r, Math.PI, 1.5 * Math.PI);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: 0, bevelThickness: 0, curveSegments: 5 }); g.translate(0, 0, -d / 2 + r);
  const e = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelOffset: -r, bevelThickness: r, bevelSegments: 3, curveSegments: 5 }); e.translate(0, 0, -d / 2 + r);
  const uv = e.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 2);
  g.dispose(); return e;
}
const rod = (r, l, n = 48, r2 = r) => new THREE.CylinderGeometry(r, r2, l, n), ALONG = [0, 0, Math.PI / 2], FACING = [Math.PI / 2, 0, 0];
const lathe = points => new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), 64);
// A hexagon head with a washer. way: the rotation that turns "up" to where it points.
function bolt(x, y, z, size, way, heat, parent = scene) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(...way); parent.add(g);
  add(rod(size * 1.5, size * 0.3, 24), MAT.zinc, 0, size * 0.15, 0, heat, null, g); add(rod(size, size * 1.1, 6), MAT.bolt, 0, size * 0.8, 0, heat, [0, x * 37, 0], g); add(rod(size * 0.55, size * 0.6, 16), MAT.bolt, 0, size * 1.6, 0, heat, null, g);
}

add(new THREE.PlaneGeometry(5, 5), MAT.wall, 0.2, 1.1, 0, { t: 22.7, kind: 1 });
add(new THREE.PlaneGeometry(6, 6), MAT.floor, 0, 0, 2.5, { t: 20.6, kind: 1 }, [-Math.PI / 2, 0, 0]);
add(block(5, 0.1, 0.018), MAT.frame, 0.2, 0.05, 0.009, { t: 21 });

// the base
add(block(2.05, 0.12, 0.62, 0.012), MAT.concrete, 0.02, 0.06, Z, { t: 21.2, kind: 2 });
for (const z of [-0.15, 0.15]) { add(block(1.25, 0.012, 0.075, 0.003), MAT.frame, -0.22, 0.186, Z + z, { t: 22.5, kind: 2 }); add(block(1.25, 0.06, 0.012, 0.003), MAT.frame, -0.22, 0.15, Z + z, { t: 22.2, kind: 2 }); add(block(1.25, 0.012, 0.075, 0.003), MAT.frame, -0.22, 0.126, Z + z, { t: 21.8, kind: 2 }); }
for (const x of [-0.8, 0.34]) { add(block(0.03, 0.066, 0.3), MAT.frame, x, 0.156, Z, { t: 22.3, kind: 2 }); for (const z of [-0.2, 0.2]) bolt(x, 0.12, Z + z * 1.15, 0.012, [0, 0, 0], { t: 21.5 }); }

// the motor
const MX = -0.56, R = AXIS - 0.275;
add(rod(R, 0.4), MAT.motor, MX, AXIS, Z, { t: 41, kind: 3 }, ALONG);
for (let i = 0; i < 44; i++) { const a = i / 44 * 2 * Math.PI + 0.07; if (Math.sin(a) < -0.83) continue; add(block(0.37, 0.028, 0.0055, 0.0015), MAT.motor, MX, AXIS + Math.sin(a) * (R + 0.013), Z + Math.cos(a) * (R + 0.013), { t: 41, kind: 3 }, [Math.PI / 2 - (a - Math.PI / 2) - Math.PI / 2 - Math.PI / 2, 0, 0]); }
add(lathe([[0, 0], [0.05, 0], [0.055, 0.018], [R * 0.75, 0.03], [R + 0.018, 0.044], [R + 0.022, 0.085], [R, 0.087]]), MAT.motor, MX + 0.285, AXIS, Z, { t: 39, kind: 3 }, ALONG);
add(lathe([[R + 0.008, 0], [R + 0.03, 0.002], [R + 0.03, 0.1], [R + 0.018, 0.125], [R * 0.7, 0.135], [0, 0.135]]), MAT.motor, MX - 0.195, AXIS, Z, { t: 27.5 }, ALONG);
for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * Math.PI + 0.2; bolt(MX + 0.253, AXIS + Math.sin(a) * (R + 0.002), Z + Math.cos(a) * (R + 0.002), 0.0065, [0, 0, -Math.PI / 2], { t: 37 }); }
add(block(0.17, 0.085, 0.13, 0.01), MAT.motor, MX + 0.02, AXIS + R + 0.045, Z + 0.05, { t: 31 }); add(block(0.176, 0.014, 0.136, 0.005), MAT.motor, MX + 0.02, AXIS + R + 0.094, Z + 0.05, { t: 29 });
for (const x of [-0.07, 0.07]) for (const z of [-0.05, 0.05]) bolt(MX + 0.02 + x, AXIS + R + 0.1, Z + 0.05 + z, 0.0045, [0, 0, 0], { t: 28 });
add(new THREE.TorusGeometry(0.022, 0.006, 12, 32), MAT.bolt, MX + 0.15, AXIS + R + 0.035, Z, { t: 34 });
for (const x of [-0.14, 0.14]) for (const z of [-0.145, 0.145]) { add(block(0.06, 0.03, 0.07), MAT.motor, MX + x, 0.208, Z + z, { t: 31, kind: 2 }); add(block(0.045, 0.11, 0.028), MAT.motor, MX + x, 0.262, Z + z * 0.9, { t: 35, kind: 2 }, [z > 0 ? -0.35 : 0.35, 0, 0]); bolt(MX + x, 0.223, Z + z * 1.1, 0.009, [0, 0, 0], { t: 28 }); }
{ // the plate with its numbers, too small to read
  const c = document.createElement("canvas"); c.width = 256; c.height = 160; const g = c.getContext("2d"); g.fillStyle = "#c3c6c6"; g.fillRect(0, 0, 256, 160); g.fillStyle = "#23282b"; g.fillRect(10, 10, 236, 26); g.fillStyle = "#4b5154";
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) g.fillRect(14 + x * 80, 50 + y * 21, 25 + 45 * rnd(), 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const a = 0.42;
  add(block(0.11, 0.07, 0.03, 0.003), MAT.motor, MX - 0.02, AXIS + Math.sin(a) * (R + 0.014), Z + Math.cos(a) * (R + 0.014), { t: 37 }, [-a, 0, 0]);
  add(new THREE.PlaneGeometry(0.1, 0.0625), new THREE.MeshStandardMaterial({ map: t, metalness: 0.7, roughness: 0.4 }), MX - 0.02, AXIS + Math.sin(a) * (R + 0.0305), Z + Math.cos(a) * (R + 0.0305), { t: 34 }, [-a, 0, 0]);
}

// shaft, coupling, bearing, wheel
const WX = BX + 0.43, turning = [];
const onShaft = x => { const g = new THREE.Group(); g.position.set(x, AXIS, Z); scene.add(g); turning.push(g); return g; };
add(rod(0.021, 0.9), MAT.steel, BX + 0.06, AXIS, Z, { t: 25, kind: 4 }, ALONG);
{ const c = onShaft((MX + 0.3 + BX) / 2 - 0.01);
  for (const s of [-1, 1]) { add(rod(0.062, 0.04), MAT.flange, s * 0.032, 0, 0, { t: 29, kind: 4 }, ALONG, c); add(rod(0.038, 0.035), MAT.flange, s * 0.068, 0, 0, { t: 29, kind: 4 }, ALONG, c); }
  add(rod(0.057, 0.026), MAT.rubber, 0, 0, 0, { t: 31 }, ALONG, c);
  for (let i = 0; i < SPOKES; i++) { const a = i / SPOKES * 2 * Math.PI; bolt(0.052, Math.sin(a) * 0.048, Math.cos(a) * 0.048, 0.0065, [0, 0, -Math.PI / 2], { t: 28 }, c); } }
{ const heat = { t: 29.5, kind: 5 };
  add(block(0.085, 0.05, 0.3, 0.008), MAT.housing, BX, 0.217, Z, { t: 26, kind: 5 });
  add(block(0.075, AXIS - 0.23, 0.15, 0.012), MAT.housing, BX, (AXIS + 0.23) / 2, Z, heat); add(rod(0.09, 0.08), MAT.housing, BX, AXIS, Z, heat, ALONG);
  for (const s of [-1, 1]) { add(rod(0.066, 0.012), MAT.housing, BX + s * 0.046, AXIS, Z, heat, ALONG); add(rod(0.04, 0.012), MAT.dark, BX + s * 0.055, AXIS, Z, { t: 30, kind: 5 }, ALONG); add(rod(0.032, 0.022), MAT.steel, BX + s * 0.07, AXIS, Z, { t: 27, kind: 4 }, ALONG); }
  add(block(0.09, 0.016, 0.2, 0.004), MAT.housing, BX, AXIS + 0.002, Z, heat); for (const z of [-0.088, 0.088]) { bolt(BX, AXIS + 0.01, Z + z, 0.0105, [0, 0, 0], { t: 28, kind: 5 }); bolt(BX, 0.242, Z + z * 1.45, 0.012, [0, 0, 0], { t: 25, kind: 5 }); }
  add(rod(0.006, 0.022, 16), MAT.brass, BX, AXIS + 0.098, Z, { t: 28, kind: 5 }); add(new THREE.SphereGeometry(0.0055, 16, 12), MAT.brass, BX, AXIS + 0.112, Z, { t: 27, kind: 5 }); }
{ const w = onShaft(WX), r = 0.235;
  add(lathe([[r - 0.03, -0.035], [r, -0.035], [r + 0.003, -0.03], [r + 0.003, 0.03], [r, 0.035], [r - 0.03, 0.035], [r - 0.03, -0.035]]), MAT.rim, 0, 0, 0, { t: 22.6 }, ALONG, w); add(new THREE.TorusGeometry(r - 0.032, 0.012, 16, 96), MAT.wheel, 0, 0, 0, { t: 22.4 }, [0, Math.PI / 2, 0], w);
  add(rod(0.05, 0.1), MAT.wheel, 0, 0, 0, { t: 24, kind: 4 }, ALONG, w); add(rod(0.03, 0.12), MAT.steel, 0, 0, 0, { t: 24 }, ALONG, w);
  for (let i = 0; i < SPOKES; i++) { const a = i / SPOKES * 2 * Math.PI; add(rod(0.011, r - 0.07, 20, 0.016), MAT.wheel, 0, Math.sin(a) * (r / 2 + 0.002), Math.cos(a) * (r / 2 + 0.002), { t: 22.8 }, [Math.PI / 2 - a, 0, 0], w); } }

// the compressed air pipe, with a joint, a valve and a gauge
const r0 = 0.048, pipe = { t: 18.6, kind: 6 };
add(rod(r0, 5), MAT.pipe, 0.2, PY, PIPE, pipe, ALONG);
for (const s of [-1, 1]) { add(rod(0.088, 0.02), MAT.flange, PX + s * 0.013, PY, PIPE, pipe, ALONG); add(rod(0.058, 0.03, 48), MAT.flange, PX + s * 0.036, PY, PIPE, pipe, ALONG); }
add(rod(0.078, 0.007), MAT.rubber, PX, PY, PIPE, pipe, ALONG);
for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * Math.PI + Math.PI / 8, y = PY + Math.sin(a) * 0.071, z = PIPE + Math.cos(a) * 0.071; bolt(PX + 0.023, y, z, 0.0085, [0, 0, -Math.PI / 2], pipe); bolt(PX - 0.023, y, z, 0.0085, [0, 0, Math.PI / 2], pipe); }
for (const x of [-0.95, 0.12, 1.12]) { add(new THREE.TorusGeometry(r0 + 0.004, 0.006, 12, 48), MAT.zinc, x, PY, PIPE, { t: 19.6 }, [0, Math.PI / 2, 0]); add(rod(0.007, PIPE, 16), MAT.zinc, x, PY - r0 - 0.012, PIPE / 2, { t: 20.4 }, FACING); add(block(0.05, 0.09, 0.008, 0.003), MAT.zinc, x, PY - r0 - 0.012, 0.004, { t: 21.8 }); }
{ const x = -0.42; // a ball valve
  add(block(0.11, 0.12, 0.12, 0.02), MAT.brass, x, PY, PIPE, pipe); for (const s of [-1, 1]) add(rod(0.064, 0.036, 6), MAT.brass, x + s * 0.07, PY, PIPE, pipe, ALONG);
  add(rod(0.015, 0.06, 24), MAT.steel, x, PY + 0.08, PIPE, { t: 19.5 }); add(block(0.21, 0.011, 0.028, 0.004), MAT.red, x + 0.075, PY + 0.112, PIPE, { t: 21.3 }); }
{ const x = 0.31, y = PY + 0.2, z = PIPE; // a gauge
  add(rod(0.011, 0.12, 24), MAT.brass, x, PY + 0.09, z, { t: 19.8 }); add(rod(0.066, 0.034), MAT.dark, x, y, z, { t: 21.9 }, FACING); add(new THREE.TorusGeometry(0.063, 0.006, 16, 64), MAT.steel, x, y, z + 0.018, { t: 21.9 });
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#f1f0ea"; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.strokeStyle = "#202223"; g.fillStyle = "#202223"; g.font = "600 24px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 0; i <= 50; i++) { const a = 2.356 + i / 50 * 4.712, l = i % 10 ? 8 : 18; g.lineWidth = i % 10 ? 2 : 4; g.beginPath(); g.moveTo(Math.cos(a) * 112, Math.sin(a) * 112); g.lineTo(Math.cos(a) * (112 - l), Math.sin(a) * (112 - l)); g.stroke(); if (i % 10 === 0) g.fillText(i / 5, Math.cos(a) * 76, Math.sin(a) * 76); }
  g.font = "500 20px sans-serif"; g.fillText("bar", 0, 52); g.rotate(2.356 + 0.61 * 4.712); g.beginPath(); g.moveTo(-26, -4); g.lineTo(92, -1.5); g.lineTo(92, 1.5); g.lineTo(-26, 4); g.fill(); g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; add(new THREE.CircleGeometry(0.06, 64), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), x, y, z + 0.0178, { t: 21.9 }); add(new THREE.CircleGeometry(0.06, 64), MAT.glass, x, y, z + 0.022, { t: 21.9 }).castShadow = false; }

// power: a box on the wall and a cable to the motor
const bx = -0.86, by = 0.93;
add(block(0.2, 0.27, 0.1, 0.008), MAT.white, bx, by, 0.05, { t: 24.6 }); add(rod(0.024, 0.02, 32), MAT.dark, bx + 0.045, by + 0.06, 0.108, { t: 24 }, FACING); add(rod(0.017, 0.03, 32), MAT.red, bx + 0.045, by + 0.06, 0.122, { t: 24 }, FACING); add(rod(0.012, 0.016, 24), new THREE.MeshStandardMaterial({ color: "#2c9a4b", emissive: "#2fd063", emissiveIntensity: 0.9, roughness: 0.4 }), bx - 0.045, by + 0.06, 0.106, { t: 26 }, FACING);
{ const s = new THREE.Shape(); s.moveTo(-0.04, -0.034); s.lineTo(0.04, -0.034); s.lineTo(0, 0.036); s.closePath(); add(new THREE.ShapeGeometry(s), MAT.yellow, bx, by - 0.05, 0.1015, { t: 24.4 }); const f = new THREE.Shape(); f.moveTo(0.008, 0.016); f.lineTo(-0.011, -0.006); f.lineTo(-0.001, -0.006); f.lineTo(-0.007, -0.025); f.lineTo(0.011, -0.001); f.lineTo(0.001, -0.001); f.closePath(); add(new THREE.ShapeGeometry(f), MAT.dark, bx, by - 0.05, 0.1025, { t: 24.4 }); }
const cable = new THREE.CatmullRomCurve3([[bx, by - 0.13, 0.05], [bx + 0.005, by - 0.22, 0.055], [bx + 0.07, by - 0.3, 0.16], [MX - 0.11, AXIS + R + 0.07, Z - 0.02], [MX - 0.05, AXIS + R + 0.045, Z + 0.05]].map(p => new THREE.Vector3(...p)));
add(new THREE.TubeGeometry(cable, 90, 0.011, 16), MAT.dark, 0, 0, 0, { t: 25.5 });
add(rod(0.016, 0.03, 6), MAT.brass, bx, by - 0.145, 0.05, { t: 24 });
for (const x of [bx - 0.06, bx + 0.07]) add(rod(0.011, 1.6, 24), MAT.zinc, x, by + 0.93, 0.03, { t: 22.6 });

// ---------- light ----------
const gl = new THREE.WebGLRenderer({ canvas: document.getElementById("c"), preserveDrawingBuffer: true });
gl.setPixelRatio(1); gl.setSize(W, H); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
{ // what shiny things mirror: a dim hall with lamps and a window
  const room = new THREE.Scene(), wall = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.2, 0.2), side: THREE.BackSide })); room.add(wall);
  const lamp = (w, h, x, y, z, c, turn) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(...turn); room.add(m); };
  for (const x of [-1.8, 0.6, 2.6]) lamp(0.25, 3.2, x, 1.9, 1, [11, 11, 10], FACING); lamp(1.8, 1.5, -3.9, 0.5, 1.5, [7, 8, 9.5], [0, Math.PI / 2, 0]); lamp(8, 8, 0, -1.9, 0, [0.1, 0.1, 0.1], FACING);
  scene.environment = new THREE.PMREMGenerator(gl).fromScene(room, 0.02).texture; scene.environmentIntensity = 0.42;
}
const lampOf = (size, map) => { const l = new THREE.DirectionalLight("#fff", 1); l.castShadow = true; l.shadow.mapSize.set(map, map); Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.1, far: 9 }); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.004; l.target.position.set(0, 0.6, 0.4); scene.add(l, l.target); return l; };
const key = lampOf(1.9, 2048), sky = lampOf(2.2, 1024);

const target = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
const one = target(W, H), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), over = new THREE.Scene(); over.add(quad);
gl.toneMapping = THREE.NoToneMapping;

// One picture: the mean of many, each with the lamps at other places, so that shadows and edges are soft as in a photo.
async function photo(shot) {
  const sum = new Float32Array(W * H * 4), got = new Float32Array(W * H * 4);
  for (let s = 0; s < SAMPLES; s++) {
    const turn = (shot + (s + rnd()) / SAMPLES * 0.55) / SHOTS * 2 * Math.PI / SPOKES; for (const g of turning) g.rotation.x = turn; // blurred by its speed
    camera.setViewOffset(W, H, rnd() - 0.5, rnd() - 0.5, W, H);
    key.position.set(-1.5 + 0.9 * rnd(), 2.7 + 0.2 * rnd(), 1.5 + 1.1 * rnd()); key.color.setRGB(1, 0.95, 0.87); key.intensity = 2.5;
    const a = 2 * Math.PI * rnd(), r = Math.sqrt(rnd()); sky.position.set(4 * r * Math.cos(a), 0.6 + 4 * Math.sqrt(1 - r * r), 0.4 + 4 * Math.abs(r * Math.sin(a))); sky.color.setRGB(0.83, 0.92, 1); sky.intensity = 1.35;
    gl.setRenderTarget(one); gl.render(scene, camera); gl.readRenderTargetPixels(one, 0, 0, W, H, got);
    for (let i = 0; i < sum.length; i++) sum[i] += got[i];
    if (s % 16 === 0) { say(`Picture ${shot + 1} of ${SHOTS}, ${Math.round(100 * s / SAMPLES)} %`); await new Promise(y => setTimeout(y)); }
  }
  const c = document.createElement("canvas"), g = c.getContext("2d"), d = new ImageData(W, H), film = x => { x *= 0.95; return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14)); }; c.width = W; c.height = H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = ((H - 1 - y) * W + x) * 4, q = (y * W + x) * 4, far = ((x / W - 0.5) ** 2 + (y / H - 0.5) ** 2) * 0.75, grain = (rnd() + rnd() - 1) * 0.022;
    for (let k = 0; k < 3; k++) { const v = film(Math.max(0, sum[p + k] / SAMPLES) * (1 - far)); d.data[q + k] = 255 * clamp((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) + grain + (rnd() - 0.5) * 0.012); }
    d.data[q + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  g.font = "500 13px sans-serif"; g.fillStyle = "rgba(255,255,255,.72)"; g.shadowColor = "#000"; g.shadowBlur = 4; g.fillText("Example: computed, not measured", 14, H - 14); // it must never pass for a real one
  return new Uint8Array(await (await new Promise(y => c.toBlob(y, "image/jpeg", 0.88))).arrayBuffer());
}

// ---------- temperatures ----------
// r: °C when nothing happens. g: what the bearing adds when it is fully warm. b: what the leak takes away.
const COOK = new THREE.ShaderMaterial({
  uniforms: { t: { value: 0 }, kind: { value: 0 }, motor: { value: new THREE.Vector3(MX, AXIS, Z) }, hub: { value: new THREE.Vector3(BX, AXIS, Z) }, leak: { value: new THREE.Vector3(PX, PY, PIPE) }, R: { value: R } },
  vertexShader: "varying vec3 p, n; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }",
  fragmentShader: `varying vec3 p, n; uniform float t, kind, R; uniform vec3 motor, hub, leak;
    float bell(float x, float s) { return exp(-x * x / (2. * s * s)); }
    void main() {
      float still = t, warm = 0., cold = 0., h = distance(p, hub), dx = abs(p.x - hub.x);
      if (kind < .5) warm = 1.2 * bell(h, .12);
      else if (kind < 1.5) { still += p.z < .01 ? -.9 * (1.1 - min(p.y, 1.1)) + 1.3 * bell(distance(p.xy, motor.xy + vec2(0., .12)), .26) : 1.2 * bell(distance(p.xz, motor.xz), .4); warm = 1.1 * bell(distance(p.xy, hub.xy), .17); cold = -1.3 * bell(distance(p.xy, leak.xy), .09); }
      else if (kind < 2.5) { still += 5. * bell(p.x - motor.x, .2) * smoothstep(.1, .24, p.y); warm = 6. * bell(dx, .1) * smoothstep(.1, .24, p.y); }
      else if (kind < 3.5) { float r = length(p.yz - motor.yz); still += -6.5 * smoothstep(R, R + .027, r) - 5. * smoothstep(.02, .24, motor.x - p.x) + 1.5 * (p.y - motor.y) / R; }
      else if (kind < 4.5) { still += 5. * exp(-abs(p.x - motor.x - .3) / .1); warm = 19. * exp(-dx / .085); still = mix(22., still, .75); warm *= .75; }
      else if (kind < 5.5) { still += 1.5 * bell(h, .06); warm = 24. * bell(max(0., h - .05), .085); }
      else cold = -11. * bell(abs(p.x - leak.x), .06) - 2. * bell(abs(p.x - leak.x), .2);
      vec3 e = normalize(cameraPosition - p); float slant = 1. - abs(dot(e, n)); still = mix(still, 22., .16 * pow(slant, 3.)); // seen at a slant, things mirror the room
      gl_FragColor = vec4(still, warm, cold, 1.);
    }`,
});
async function temperatures() {
  say("Temperatures");
  const to = target(TW, TH), got = new Float32Array(TW * TH * 4), sum = new Float32Array(TW * TH * 3), all = []; scene.traverse(m => { if (m.isMesh) all.push(m); });
  const was = scene.environment; scene.environment = null; key.castShadow = sky.castShadow = false;
  for (const m of all) { const c = COOK.clone(); c.uniforms.t.value = m.userData.heat.t; c.uniforms.kind.value = m.userData.heat.kind; m.material = c; if (m.geometry.type === "CircleGeometry" && m.position.z > PIPE + 0.02) m.visible = false; }
  const n = 96;
  for (let s = 0; s < n; s++) {
    const turn = rnd() * 2 * Math.PI / SPOKES; for (const g of turning) g.rotation.x = turn; // a heat camera is too slow for the wheel
    const soft = 1.1, a = Math.sqrt(-2 * Math.log(1 - rnd() * 0.999)) * soft * 0.6, b = 2 * Math.PI * rnd(); camera.setViewOffset(TW, TH, a * Math.cos(b), a * Math.sin(b), TW, TH); // and its lens is less sharp
    gl.setRenderTarget(to); gl.render(scene, camera); gl.readRenderTargetPixels(to, 0, 0, TW, TH, got);
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) for (let k = 0; k < 3; k++) sum[k * TW * TH + y * TW + x] += got[((TH - 1 - y) * TW + x) * 4 + k] / n;
  }
  scene.environment = was;
  return new Uint8Array(Int16Array.from(sum, x => Math.round(x * 100)).buffer); // three pictures, in hundredths of a degree
}

const keep = (name, body) => fetch(`/keep/${name}`, { method: "POST", body });
const shots = []; for (let i = 0; i < (new URLSearchParams(location.search).has("one") ? 1 : SHOTS); i++) shots.push(await photo(i));
await keep("film.mjpeg", new Blob(shots)); await keep("heat.bin", await temperatures());
say("Done"); await keep("done", "");
