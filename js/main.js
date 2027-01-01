import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {computeBoundsTree, acceleratedRaycast} from 'three-mesh-bvh';
import {planSnack, buildSnack, snackTick, inBar} from './snackrooms.js';
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree; THREE.Mesh.prototype.raycast = acceleratedRaycast;

const C = 3, H = 3, GW = 47, GH = 19, A = 'assets/';
const REPO = ['turtle4go', 'just-a-regular-dreamcore-game'];
let seed = (Math.random() * 4294967296) >>> 0; // new map every load
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- map: maze + rooms + pool hall, three zones side by side ---------- */
const g = Array.from({length: GH}, () => []), PR = {x0: 18, y0: 5, w: 9, h: 9}, GATES = [5, 11], gates = [], gen = [], SW = GW * C;
let OX = 0, sections = 0, DOOR = 0, E = -1;
const TH = [], kindAt = x => { const t = TH[Math.floor(x / SW)]; return t ? t[Math.min(2, Math.floor((x % SW) / (16 * C)))] : 0; }, rng = k => { const s = TH[sections].indexOf(k); return [Math.max(1, s * 16), s == 2 ? GW - 1 : (s + 1) * 16]; };
const estat = [], inE = x => estat.some(([a, b]) => x > a && x < b);
const inZ = x => E >= 0 && x >= ZR[E][0] && x < ZR[E][1];
function makeGrid() {
const g = Array.from({length: GH}, () => Array(GW).fill(1));
const st = [[1, 1]]; g[1][1] = 0;
while (st.length) {
  const [x, y] = st[st.length - 1];
  const n = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => { const a = x + dx, b = y + dy; return a > 0 && b > 0 && a < GW - 1 && b < GH - 1 && g[b][a]; });
  if (!n.length) { st.pop(); continue; }
  const [dx, dy] = n[Math.floor(rnd() * n.length)];
  g[y + dy / 2][x + dx / 2] = 0; g[y + dy][x + dx] = 0; st.push([x + dx, y + dy]);
}
for (let y = 2; y < GH - 2; y++) for (let x = 2; x < GW - 2; x++)
  if (g[y][x] && !inZ(x) && rnd() < .22 && ((!g[y][x - 1] && !g[y][x + 1]) || (!g[y - 1][x] && !g[y + 1][x]))) g[y][x] = 0;
const carve = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x > 0 && y > 0 && x < GW - 1 && y < GH - 1 && !inZ(x)) g[y][x] = 0; };
for (let i = 0; i < 22; i++) carve(1 + Math.floor(rnd() * (GW - 8)), 1 + Math.floor(rnd() * (GH - 6)), 3 + Math.floor(rnd() * 3), 3 + Math.floor(rnd() * 2));
carve(PR.x0, PR.y0, PR.w, PR.h);
if (E != TH[sections].indexOf(1)) for (const [px, py] of [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]]) g[PR.y0 + py][PR.x0 + px] = 1;
return g;
}
const ZR = [[0, 16], [16, 32], [32, GW]];
const exposed = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Y = y + b; return X >= 0 && Y >= 0 && X < g[0].length && Y < GH && !g[Y][X]; });

/* ---------- renderer, scene, post ---------- */
const renderer = new THREE.WebGLRenderer({antialias: false, powerPreference: 'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1) * .8);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9a9868);
scene.fog = new THREE.FogExp2(0x9a9868, .045);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .1, 200);
camera.rotation.order = 'YXZ'; scene.add(camera);
const hemi = new THREE.HemisphereLight(0xfff2c0, 0x6a6a40, .85); scene.add(hemi);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .85, .9, .8));
const GR = {
  uniforms: {tDiffuse: {value: null}, t: {value: 0}, px: {value: new THREE.Vector2(1 / innerWidth, 1 / innerHeight)}},
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float t;uniform vec2 px;varying vec2 v;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+t)*43758.5453);}
void main(){vec2 o=px*1.6;
vec4 c=texture2D(tDiffuse,v)*.4+(texture2D(tDiffuse,v+o)+texture2D(tDiffuse,v-o)+texture2D(tDiffuse,v+vec2(o.x,-o.y))+texture2D(tDiffuse,v-vec2(o.x,-o.y)))*.15;
c.rgb*=vec3(1.04,1.,.82);c.rgb+=(h(v*1000.)-.5)*.06;c.rgb*=smoothstep(1.05,.35,length(v-.5));gl_FragColor=c;}`
};
const grade = new ShaderPass(GR);
composer.addPass(grade); composer.addPass(new OutputPass());
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  GR.uniforms.px.value.set(1 / innerWidth, 1 / innerHeight);
});

/* ---------- procedural textures ---------- */
const noise = (x, w, a) => { for (let i = 0; i < w * w / 6; i++) { const v = rnd() < .5 ? 0 : 255; x.fillStyle = `rgba(${v},${v},${v},${a * rnd()})`; x.fillRect(rnd() * w, rnd() * w, 2, 2); } };
const D = {
  paper: (x, w) => { x.fillStyle = '#b9a64c'; x.fillRect(0, 0, w, w); x.fillStyle = 'rgba(110,90,25,.35)'; for (let i = 0; i < w; i += w / 8) x.fillRect(i, 0, w / 40, w); noise(x, w, .12); },
  tile: (x, w) => { x.fillStyle = '#cfd2bd'; x.fillRect(0, 0, w, w); x.strokeStyle = '#8c9278'; x.lineWidth = 2; for (let i = 0; i <= w; i += w / 12) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, w); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } noise(x, w, .1); },
  panel: (x, w) => { x.fillStyle = '#8d8b74'; x.fillRect(0, 0, w, w); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, w * .62, w, 3); noise(x, w, .1); },
  carpet1: (x, w) => { x.fillStyle = '#8a7a3e'; x.fillRect(0, 0, w, w); noise(x, w, .35); },
  carpet2: (x, w) => { x.fillStyle = '#4f5a54'; x.fillRect(0, 0, w, w); noise(x, w, .35); },
  ceil: (x, w) => { x.fillStyle = '#d4cfa6'; x.fillRect(0, 0, w, w); x.strokeStyle = '#7a7650'; x.lineWidth = 3; x.strokeRect(0, 0, w, w); noise(x, w, .1); }
};
const mk = (k, rx, ry, r) => {
  const c = document.createElement('canvas'); c.width = c.height = 256; D[k](c.getContext('2d'), 256);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({map: t, bumpMap: t, bumpScale: .6, roughness: r});
};
const Z = [{wall: 'paper', fl: 'carpet1', ce: 'ceil'}, {wall: 'tile', fl: 'tile', ce: 'tile'}, {wall: 'panel', fl: 'carpet2', ce: 'ceil'}];
const m4 = new THREE.Matrix4();
gen.push(() => { 
Z.forEach((_, i) => {
  const z = Z[TH[sections][i]];
  const a = ZR[i][0] + OX, b = ZR[i][1] + OX, w = (b - a) * C, d = GH * C, cx = a * C + w / 2, r = TH[sections][i] == 1 ? .5 : .9;
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mk(z.fl, b - a, GH, r));
  fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0, d / 2); fl.receiveShadow = true;
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mk(z.ce, (b - a) * 3, GH * 3, .8));
  ce.rotation.x = Math.PI / 2; ce.position.set(cx, H, d / 2);
  scene.add(fl, ce);
  const cells = []; for (let y = 0; y < GH; y++) for (let x = a; x < b; x++) if (g[y][x] && exposed(x, y) && !(x == OX + GW - 1 && GATES.includes(y))) cells.push([x, y]);
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(C, H, C), mk(z.wall, 1, 1, r), cells.length);
  cells.forEach(([x, y], k) => { m4.setPosition(x * C + C / 2, H / 2, y * C + C / 2); im.setMatrixAt(k, m4); });
  im.castShadow = im.receiveShadow = true; scene.add(im);
  if (i == E) { estat.push([a * C, b * C]); skin('level_three_walls_material', im, 1, 1); skin('level_three_floor_material', fl, b - a, GH); ce.material = mk('panel', (b - a), GH, 1); ce.material.color.set(0x555550); }
});
for (const r of GATES) { const m = new THREE.Mesh(new THREE.BoxGeometry(C, H, C), mk('panel', 1, 1, .9)); m.position.set((OX + GW - .5) * C, H / 2, (r + .5) * C); scene.add(m); gates.push(m); }
});

const void_ = new THREE.Mesh(new THREE.PlaneGeometry(40000, 250 + GH * C), new THREE.MeshStandardMaterial({color: 0x2a2918, roughness: 1}));
void_.rotation.x = -Math.PI / 2; void_.position.set(0, -.6, (GH * C - 250) / 2); scene.add(void_); // dark floor stops at the maze's south wall (none under the parking lot)
const nm = (() => {
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), d = x.createImageData(N, N);
  const h = (i, j) => { const u = i / N * 6.283, v = j / N * 6.283; return Math.sin(u * 3 + Math.sin(v * 2)) * .5 + Math.sin(v * 4 + u) * .3 + Math.sin((u + v) * 5) * .2; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (h(i + 1, j) - h(i - 1, j)) * 4, dy = (h(i, j + 1) - h(i, j - 1)) * 4, l = Math.hypot(dx, dy, 1), o = (j * N + i) * 4;
    d.data[o] = (-dx / l * .5 + .5) * 255; d.data[o + 1] = (-dy / l * .5 + .5) * 255; d.data[o + 2] = (1 / l * .5 + .5) * 255; d.data[o + 3] = 255;
  }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(PR.w * C / 4, PR.h * C / 4); return t;
})();
gen.push(() => { 
if (E == TH[sections].indexOf(1)) return;
const water = new THREE.Mesh(new THREE.PlaneGeometry(PR.w * C, PR.h * C), new THREE.MeshPhysicalMaterial({color: 0x4f6f62, roughness: .12, metalness: .1, transparent: true, opacity: .8, normalMap: nm, normalScale: new THREE.Vector2(.45, .45), clearcoat: .35, clearcoatRoughness: .15}));
water.rotation.x = -Math.PI / 2; water.position.set((OX + PR.x0 + PR.w / 2) * C, .04, (PR.y0 + PR.h / 2) * C); scene.add(water);
});


/* ---------- ceiling lights ---------- */
const dk = [], dkc = new THREE.Color(0x050503), fogc = new THREE.Color();
gen.push(() => { const want = dk.length + 14; while (dk.length < want) { const x = OX + 1 + Math.floor(rnd() * (GW - 2)), y = 1 + Math.floor(rnd() * (GH - 2)); if (!g[y][x] && Math.hypot(x - 1, y - 1) > 7) dk.push([(x + .5) * C, (y + .5) * C]); }
  if (E >= 0) for (let x = (OX + ZR[E][0]) * C + 3; x < (OX + ZR[E][1]) * C; x += 6) for (let z = 3; z < GH * C; z += 6) if (rnd() < .8) dk.push([x, z]); });
const dkAt = (x, z) => dk.some(p => Math.hypot(p[0] - x, p[1] - z) < 9);
const fx = [];
let base = [];
const flick = new THREE.MeshStandardMaterial({color: 0, emissive: 0xfff0b0, emissiveIntensity: 2.2}), still = flick.clone(), panF = {material: flick};
gen.push(() => { const n0 = fx.length;
for (let y = 1; y < GH; y += 4) for (let x = OX + 1; x < OX + GW; x += 4) if (!g[y][x] && !dkAt(x * C + C / 2, y * C + C / 2)) { const p = new THREE.Vector3(x * C + C / 2, H - .05, y * C + C / 2); p.f = rnd() < .22; fx.push(p); }
base = fx.slice(n0); mkPan(base.filter(p => p.f), flick); mkPan(base.filter(p => !p.f), still); });
function mkPan(list, mat) { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, .06, .5), mat, list.length); list.forEach((p, k) => { m4.setPosition(p); im.setMatrixAt(k, m4); }); scene.add(im); return im; }

const pl = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xfff0b8, 20, 16); scene.add(l); return l; });

const sl = new THREE.SpotLight(0xfff4d0, 60, 30, .5, .5, 1.5);
sl.castShadow = true; sl.shadow.mapSize.set(1024, 1024); sl.shadow.bias = -.0004;
camera.add(sl); const tg = new THREE.Object3D(); sl.position.set(0, 0, 0); tg.position.set(0, -.06, -1); camera.add(tg); sl.target = tg;
let fl = 1, slk = 1;

/* ---------- models (sizes figured out automatically) ---------- */
const gl = new GLTFLoader();
let names = [];
try { names = (await (await fetch(`https://api.github.com/repos/${REPO[0]}/${REPO[1]}/contents/assets/models`)).json()).map(f => f.name); } catch (e) {}
const find = p => { const f = names.find(n => n.toLowerCase().startsWith(p) && n.toLowerCase().endsWith('.glb')); return A + 'models/' + (f || p + '.glb'); };
const MC = {};
const load = p => (MC[p] || (MC[p] = gl.loadAsync(find(p)).then(o => o.scene).catch(() => null))).then(o => o && o.clone());
function fit(o, h, mx) {
  const w = new THREE.Group(); w.add(o);
  const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3());
  o.scale.multiplyScalar(mx ? mx / Math.max(s.x, s.y, s.z, 1e-3) : h / Math.max(s.y, Math.max(s.x, s.z) / 12, 1e-3));
  w.updateMatrixWorld(true); b.setFromObject(o); b.getSize(s);
  o.position.x -= (b.min.x + b.max.x) / 2; o.position.y -= b.min.y; o.position.z -= (b.min.z + b.max.z) / 2;
  w.userData.size = s; return w;
}
const shade = w => w.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
const boxes = [];
const concreteMat = await load('concrete_material').then(o => { let m = null; o && o.traverse(q => { if (q.isMesh && !m) m = q.material; }); m = m || new THREE.MeshStandardMaterial({color: 0x8d8b82, roughness: .95}); m.side = THREE.DoubleSide; return m; });
const GSHIFT = {x: 4.55, z: -.15, y: -2.52}; // nudge the parking lot: x = sideways, z = toward/away from the maze, y = up/down
const FLOOR_NUDGE = 0; // if things float, make this negative (e.g. -.3); if they sink, positive
let gPan = null; const annexes = [], rc = new THREE.Raycaster(); rc.firstHitOnly = true;
const gHit = (x, z) => {
  const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); if (d < 1e-4) return 0;
  for (const A of annexes) {
    if (x < A.x0 - 1 || x > A.x1 + 1 || z < A.z0 - 1 || z > A.z1 + 1) continue;
    for (const h of [py + .9, py + 1.6]) { rc.set(new THREE.Vector3(px, h, pz), new THREE.Vector3(dx / d, 0, dz / d)); rc.far = d + R; const k = rc.intersectObjects(A.meshes, false).length; rc.far = Infinity; if (k) return 1; }
  }
  return 0;
};
const gAt = (x, z) => { const G = annexes.find(q => x > q.x0 && x < q.x1); return G && x > G.x0 && x < G.x1 && z > G.z0 && z < G.z1 ? (G.fy || 0) : 0; }, gy0 = () => (annexes[0] && annexes[0].fy) || 0;
const gy = (A, x, z, oy = 2.6) => { rc.set(new THREE.Vector3(x, oy, z), new THREE.Vector3(0, -1, 0)); const h = rc.intersectObjects(A.meshes, false)[0]; return h ? h.point.y : null; };
const spot = A => { for (let t = 0; t < 40; t++) { const x = A.x0 + 2 + rnd() * (A.x1 - A.x0 - 4), z = A.z0 + 2 + rnd() * (A.z1 - A.z0 - 4), y = gy(A, x, z, (A.fy || 0) + 1.4); if (y !== null && Math.abs(y - (A.fy || 0)) < .35) return [x, z, y]; } };
const prop = (id, h, n, A) => load(id).then(o => {
  if (!o) return; const w = fit(o, h); shade(w);
  for (let k = 0; k < n; k++) { const q = spot(A); if (!q) break; const c = w.clone(); c.position.set(q[0], q[2], q[1]); c.rotation.y = rnd() * 6.28; scene.add(c); pts.push([q[0], q[1]]); }
});
gen.push(() => { if (sections % 5) return; const DOORS = [DOOR];
['parking_garage_template_1'].forEach((p, n) => load(p).then(o => {
  if (!o) return;
  const w = fit(o, 5.5), s = w.userData.size, dx = (DOORS[n] + .5) * C, z0 = GH * C, A = {x0: dx - s.x / 2, x1: dx + s.x / 2, z0, z1: z0 + s.z, meshes: [], p};
  w.position.set(dx, 0, z0 + s.z / 2); scene.add(w); w.updateMatrixWorld(true);
  w.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = false; [].concat(m.material).forEach(q => q.side = THREE.DoubleSide); A.meshes.push(m); } });
  A.meshes.forEach(m => m.geometry.computeBoundsTree && m.geometry.computeBoundsTree());
  let rot = 0, bestRun = [], bestRot = 0;
  const openRun = () => { const b = new THREE.Box3().setFromObject(w), r = []; for (let x = b.min.x + 1; x < b.max.x - 1; x += .5) { rc.set(new THREE.Vector3(x, 1, z0 - .3), new THREE.Vector3(0, 0, 1)); rc.far = 2.5; if (!rc.intersectObjects(A.meshes, false).length) r.push(x); } rc.far = Infinity; let best = [], run = [r[0]]; for (let i = 1; i <= r.length; i++) { if (i < r.length && r[i] - r[i - 1] < .6) run.push(r[i]); else { if (run.length > best.length) best = run; run = [r[i]]; } } return best; };
  const setPos = () => { w.rotation.y = rot; w.position.set(0, 0, 0); w.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(w); w.position.set(dx - (b.min.x + b.max.x) / 2, -b.min.y, z0 - b.min.z); w.updateMatrixWorld(true); };
  for (let k = 0; k < 4; k++) { rot = k * Math.PI / 2; setPos(); const r = openRun(); if (r.length > bestRun.length) { bestRun = r; bestRot = rot; } } // turn the garage so an opening faces the maze
  rot = bestRot; setPos();
  if (bestRun.length) { w.position.x += dx - (bestRun[0] + bestRun[bestRun.length - 1]) / 2; w.updateMatrixWorld(true); }
  w.position.x += GSHIFT.x; w.position.z += GSHIFT.z; w.position.y += GSHIFT.y; w.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(w); A.x0 = bb.min.x; A.x1 = bb.max.x; A.z0 = bb.min.z; A.z1 = bb.max.z; // garage floor sits at ground level
  A.meshes.forEach(m => { const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()); if (sz.y > 1.5 && Math.min(sz.x, sz.z) < 2.5 && Math.max(sz.x, sz.z) < 40) boxes.push(b); else if (sz.y < .5 && Math.max(sz.x, sz.z) < 3 && b.min.y > 2 && rnd() < .5) m.visible = false; });
  const wall = (a, b, c, d) => boxes.push(new THREE.Box3(new THREE.Vector3(a, 0, b), new THREE.Vector3(c, 3, d)));
  wall(A.x0 - .5, z0, A.x0, A.z1 + .5); wall(A.x1, z0, A.x1 + .5, A.z1 + .5); wall(A.x0, A.z1, A.x1, A.z1 + .5);
  wall(A.x0, z0 - .5, DOORS[n] * C, z0); wall((DOORS[n] + 1) * C, z0 - .5, A.x1, z0);
  { const fs = []; for (let i = 0; i < 16; i++) { const x = A.x0 + (A.x1 - A.x0) * (.2 + (i % 4) * .2), z = A.z0 + (A.z1 - A.z0) * (.25 + (i / 4 | 0) * .15), y = gy(A, x, z, 1.2); if (y !== null && y < 1.2) fs.push(y); } fs.sort((a, b) => a - b); A.fy = fs.length ? fs[fs.length >> 1] : 0; }
  { const rw = Math.max(3.4, bestRun.length * .5 + .4), zi = Math.max(0, ZR.findIndex(r => DOORS[n] >= r[0] && DOORS[n] < r[1])), len = 3.4, wg = new THREE.Mesh(new THREE.BoxGeometry(rw, .12, Math.hypot(len, A.fy)), mk(Z[TH[Math.floor(DOORS[n] / GW)][Math.min(2, (DOORS[n] % GW) / 16 | 0)]].fl, rw / 3.4 * 3, 3, .9));
    wg.rotation.x = Math.atan2(-A.fy, len); wg.position.set(dx, A.fy / 2 - .06, z0 - .2 + len / 2); wg.receiveShadow = true; if (inE(dx)) skin('level_three_floor_material', wg, 2, 2); scene.add(wg); wg.updateMatrixWorld(true); A.meshes.push(wg); } // ramp that fills the gap, same texture as the maze floor
  annexes.push(A);
  { // reworked walls: one concrete panel each for left, right, back, and the entrance wall around the opening
    const cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, eye = A.fy + 1.4;
    const cast = (x, y, z, ex, ey, ez, far = 150) => { rc.set(new THREE.Vector3(x, y, z), new THREE.Vector3(ex, ey, ez)); rc.far = far; const h = rc.intersectObjects(A.meshes, false)[0]; rc.far = Infinity; return h ? h.point : null; };
    const med = (a, d) => a.length ? a.sort((p, q) => p - q)[a.length >> 1] : d;
    const side = (ex, ez, k, d) => { const r = []; for (let i = 1; i < 16; i++) { const p = cast(ez ? A.x0 + (A.x1 - A.x0) * i / 16 : cx, eye, ez ? cz : A.z0 + (A.z1 - A.z0) * i / 16, ex, 0, ez); if (p) r.push(p[k]); } return med(r, d); };
    const L = side(-1, 0, 'x', A.x0), Rt = side(1, 0, 'x', A.x1), B = side(0, 1, 'z', A.z1), F = side(0, -1, 'z', z0);
    const top = Math.min(med([...Array(9)].map((_, i) => cast(cx + i - 4, eye, cz, 0, 1, 0)).filter(Boolean).map(p => p.y), A.fy + 3.6), A.fy + 5);
    const slab = (x0, x1, za, zb, y0 = A.fy - .1, y1 = top + .1) => {
      if (x1 - x0 < .2 || zb - za < .2) return;
      const h = y1 - y0, m = concreteMat.clone();
      if (m.map) { m.map = m.map.clone(); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(Math.max(x1 - x0, zb - za) / 3, h / 3); m.map.needsUpdate = true; }
      const c = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, zb - za), m); c.position.set((x0 + x1) / 2, y0 + h / 2, (za + zb) / 2); scene.add(c); c.updateMatrixWorld(true); A.meshes.push(c);
    };
    slab(L + .03, L + .35, F, B); slab(Rt - .35, Rt - .03, F, B); slab(L, Rt, B - .35, B - .03);
    let g0 = dx - 1.7, g1 = dx + 1.7; const open = x => !cast(x, eye, F + 2, 0, 0, -1, 2.6);
    while (g0 > L && open(g0 - .25)) g0 -= .25;
    while (g1 < Rt && open(g1 + .25)) g1 += .25;
    slab(L, g0, F + .03, F + .35); slab(g1, Rt, F + .03, F + .35);
    { const doorTop = Math.min(A.fy + 2.5, top - .15); slab(g0, g1, F + .03, F + .35, doorTop, top + .1); }
    A.in = [L, Rt, F, B];
  }
  for (let x = 4; x < A.x1 - A.x0 - 2; x += 8) for (let z = 4; z < A.z1 - A.z0 - 2; z += 8) if (rnd() < .5) dk.push([A.x0 + x, A.z0 + z]);
  const gls = []; for (let x = 2; x < A.x1 - A.x0 - 2; x += 8) for (let z = 2; z < A.z1 - A.z0 - 2; z += 8) { const v = new THREE.Vector3(A.x0 + x, A.fy + 2.7, A.z0 + z); if (!dk.some(q => Math.hypot(q[0] - v.x, q[1] - v.z) < 4) && rnd() < .5) { v.f = 1; v.g = 1; fx.push(v); gls.push(v); } }
  gPan = mkPan(gls, flick.clone()); gPan.visible = false; // glaring flickering ceiling panels, like the rest of the map
  garageReady(A);
}));
});

gen.push(() => { const list = base;
load('light').then(o => {
  if (!o) return; const w = fit(o, 0, 1.2), hh = w.userData.size.y; shade(w);
  list.forEach((p, i) => { if (i % 2) return; const c = w.clone(); c.position.set(p.x, H - hh, p.z); scene.add(c); });
});
});

const pud = [], Wp = load('water_puddle').then(o => o && fit(o, .12)), Sg = load('slipper_surface_sign').then(o => o && fit(o, 1.1));
const puddlesAt = list => Promise.all([Wp, Sg]).then(([w, sg]) => { if (!w) return; list.forEach(([x, z, y = 0]) => { const c = w.clone(); c.position.set(x, y + .015, z); c.rotation.y = rnd() * 6.28; scene.add(c); pud.push([x, z]); if (sg && rnd() < .5) { const t = sg.clone(); t.position.set(x + 1, y, z + .4); t.rotation.y = rnd() * 6.28; scene.add(t); } }); });
const P = {};
const pick = (a, b, room) => { let x, y, t = 0; const o8 = () => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!g[y + j][x + i]) n++; return n; }, o4 = () => 4 - [[1, 0], [-1, 0], [0, 1], [0, -1]].reduce((a, [i, j]) => a + g[y + j][x + i], 0); do { x = OX + a + Math.floor(rnd() * (b - a)); y = 1 + Math.floor(rnd() * (GH - 2)); } while ((g[y][x] || (x - OX >= PR.x0 && x - OX < PR.x0 + PR.w && y >= PR.y0 && y < PR.y0 + PR.h) || (room && [-1, 0, 1].some(i => [-1, 0, 1].some(j => g[y + j][x + i]))) || (kindAt((x + .5) * C) == 2 && o8() < 6 && o4() != 1) || (x < 3 && y < 3) || (inE((x + .5) * C) && rnd() < .714)) && ++t < 800); return [(x + .5) * C, (y + .5) * C]; };
const scatter = (p, h, n, a, b, mx, room, at, ox = OX) => load(p).then(o => {
  OX = ox;
  if (!o) return; const w = fit(o, h, mx); shade(w);
  let tr = 0;
  for (let k = 0; k < n; k++) {
    const [cx, cz] = at && at.length ? [at[k % at.length][0] + 1.5, at[k % at.length][1]] : pick(a, b, room), c = w.clone();
    if (/abandoned|mushroom/.test(p) && inE(cx)) { if (tr++ < 60) k--; continue; }
    c.position.set(cx + (rnd() - .5) * 1.6, 0, cz + (rnd() - .5) * 1.6); c.rotation.y = rnd() * 6.28; c.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(c).expandByScalar(.3);
    if ((boxes.some(b => b.intersectsBox(bb)) || pts.some(q => q[0] > bb.min.x && q[0] < bb.max.x && q[1] > bb.min.z && q[1] < bb.max.z)) && tr++ < 40) { k--; continue; }
    scene.add(c); boxes.push(bb); (P[p + ox] = P[p + ox] || []).push([c.position.x, c.position.z]); anchor(p, c.position.x, c.position.z, c);
  }
});
gen.push(() => { const ox = OX;
scatter('trashcan', .75, 6, 1, GW - 1); scatter('chair', .95, 10, ...rng(2)); 
scatter('armchair', .95, 6, 1, GW - 1); const of_ = rng(2); scatter('office_desk', .8, 7, ...of_).then(() => scatter('rusty_filing_cabinet', 1.4, 5, ...of_, 0, 0, P['office_desk' + ox], ox));
scatter('shopping_cart', 1, 5, 1, GW - 1); scatter('cardboard_boxes', .7, 4, 1, GW - 1); scatter('destroyed_car_single', 1.5, 1, 1, GW - 1, 3.6, 1); scatter('floor_lamp', 1.6, 6, 1, GW - 1); scatter('simple_studio_light', 1.5, 3, 1, GW - 1);
scatter('simple_bunk_bed', 1.8, 3, ...rng(0), 0, 1); scatter('stop-sign', 2.1, 3, 1, GW - 1);
scatter('abandoned_childrens_carousel', 2.3, 1, 1, GW - 1, 2.6, 1); scatter('abandoned_childrens_slide', 1.6, 2, 1, GW - 1, 2.4, 1); scatter('giant_mushroom', 2.2, 4, 1, GW - 1, 2.4, 1);
scatter('cardboard_boxes', .7, 8, ...rng(0)); scatter('cardboard_boxes', .7, 3, 16, GW - 1); scatter('teddy_bear', .5, 3, 1, GW - 1);
scatter('vending_machine', 1.9, 2, ...rng(2)); scatter('speed_limit_sign', 2.1, 3, 1, GW - 1); puddlesAt(Array.from({length: 6}, () => pick(...rng(1))).filter(q => !inE(q[0])));
});

const grass = [];
const gt = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gd = x.createRadialGradient(64, 64, 4, 64, 64, 62);
  gd.addColorStop(0, 'rgba(58,72,30,.95)'); gd.addColorStop(.6, 'rgba(70,80,34,.7)'); gd.addColorStop(1, 'rgba(70,80,34,0)'); x.fillStyle = gd; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) { const a = rnd() * 6.28, r = rnd() * 50; x.fillStyle = `rgba(${rnd() < .5 ? '30,45,15' : '110,110,50'},${rnd() * .35})`; x.beginPath(); x.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rnd() * 3 + 1, 0, 6.3); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
gen.push(() => { const g0 = grass.length;
for (let k = 0; k < 6; k++) {
  const [x, z] = pick(1, GW - 1), s = 2.2 + rnd() * 2; if (inE(x)) continue; grass.push([x, z]);
  const d = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({map: gt, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1}));
  d.rotation.set(-Math.PI / 2, 0, rnd() * 6.28); d.position.set(x, .012, z); d.receiveShadow = true; scene.add(d);
}
load('newgrass').then(o => {
  if (!o) return; const w = fit(o, .35); shade(w);
  grass.slice(g0).forEach(([x, z]) => { for (let j = 0; j < 11; j++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 1.5, c = w.clone();
    c.position.set(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); c.scale.setScalar(.6 + rnd() * .9); c.rotation.set((rnd() - .5) * .25, rnd() * 6.28, (rnd() - .5) * .25); scene.add(c);
  } });
});
});

/* ---------- decals ---------- */
const TL = new THREE.TextureLoader();
gen.push(() => { const ox = OX;
[['backroomcrack', 1.8, 16], ['backroomsarrow', 1.1, 8]].forEach(([n, sz, cnt]) => TL.load(A + 'decals/' + n + '.png', t => {
  t.colorSpace = THREE.SRGBColorSpace;
  for (let k = 0; k < cnt; k++) for (let tries = 0; tries < 80; tries++) {
    const x = ox + 1 + Math.floor(rnd() * (GW - 2)), y = 1 + Math.floor(rnd() * (GH - 2));
    if (!g[y][x]) continue;
    const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => !g[y + b][x + a]); if (!d.length) continue;
    const [a, b] = d[Math.floor(rnd() * d.length)];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), new THREE.MeshStandardMaterial({map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1}));
    m.position.set((x + .5) * C + a * (C / 2 + .015), sz > 1.5 ? 1.6 : 1.4, (y + .5) * C + b * (C / 2 + .015)); m.rotation.y = Math.atan2(a, b);
    scene.add(m); break;
  }
}, undefined, () => {}));
});


/* ---------- audio ---------- */
const lis = new THREE.AudioListener(); camera.add(lis);
const AL = new THREE.AudioLoader(), snd = {};
let started = 0;
const sound = (n, loop, vol) => AL.load(A + 'audio/' + n + '.mp3', b => {
  const s = new THREE.Audio(lis); s.setBuffer(b); s.setLoop(loop); s.setVolume(vol); snd[n] = {s, loop};
  if (started && loop) s.play();
}, undefined, () => {});
sound('light_ambience', 1, .5); sound('wind_ambience', 1, .25); sound('rain_ambience', 1, .18);
['walking_ground', 'walking_onwater', 'sprinting', 'breathing'].forEach(n => sound(n, 1, 0));
sound('ow_damage', 0, .22); sound('stomachgrowling', 0, .5); sound('ear_ringing_death', 0, 0); sound('light_hum_while_respawn', 0, .7);
sound('radio_static', 1, 0); sound('eating_pills', 0, .7); sound('drinking_liquid', 0, .7); sound('chewing_softly', 0, .7); sound('picking_object_up', 0, .5);
sound('kick_vendingmachine', 0, .8); sound('woodcrate_destroy', 0, .8); sound('medkit_use', 0, .8); sound('parkinggarage_ambience_main', 1, 0); sound('parkinggarage_ambience_secondary', 1, 0);
sound('flashlight', 0, .6); sound('distant_doorbang', 0, .25); sound('randomkidslaughing', 0, .3); sound('randomcreak', 0, .35); sound('walking_grass', 1, 0);
const unlock = () => { lis.context.resume(); if (started) return; started = 1; Object.values(snd).forEach(o => o.loop && o.s.play()); };
const once = n => { const o = snd[n]; if (o) { if (o.s.isPlaying) o.s.stop(); o.s.play(); } };
const EV = ['distant_doorbang', 'randomkidslaughing', 'randomcreak'];
const bang = () => { if (started && (locked || bpOpen)) once(EV[Math.floor(Math.random() * 3)]); setTimeout(bang, 45000 + Math.random() * 75000); }; setTimeout(bang, 40000);

/* ---------- player ---------- */
const keys = {}, hint = document.getElementById('hint'), bar = document.getElementById('st'), cv = renderer.domElement;
addEventListener('keydown', e => { if (dead || (!locked && !bpOpen)) return; if (e.code == 'KeyG' || (e.code == 'Escape' && bpOpen)) { e.preventDefault(); toggleBp(); return; } if (bpOpen) return; keys[e.code] = 1; if (e.code == 'KeyF' && !e.repeat && inv.some((x, i) => i > 6 && x && x.id == 'flashlight')) { fl = 1 - fl; once('flashlight'); } });
addEventListener('keyup', e => keys[e.code] = 0);
let locked = 0, yaw = -Math.PI / 2, pit = 0, ty = yaw, tp = 0;
cv.addEventListener('click', () => { cv.requestPointerLock && cv.requestPointerLock(); unlock(); });
const pauseEl = document.getElementById('pause'); let played = 0;
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === cv; if (locked) played = 1; if (played) lis.context[locked || bpOpen ? 'resume' : 'suspend'](); if (!locked) for (const k in keys) keys[k] = 0;
  hint.style.display = played ? 'none' : ''; pauseEl.classList.toggle('on', !!played && !locked && !bpOpen);
});
pauseEl.addEventListener('click', () => { cv.requestPointerLock(); }); // sound only resumes once the lock really succeeds
addEventListener('mousemove', e => { if (!locked) return; ty -= e.movementX * .0011; tp = Math.max(-1.3, Math.min(1.3, tp - e.movementY * .0011)); });
const R = .3;
const hit = (x, z) => {
  for (let j = Math.floor((z - R) / C); j <= Math.floor((z + R) / C); j++) for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++)
    if (i >= 0 && j >= 0 && i < g[0].length && j < GH && g[j][i]) return 1;
  return boxes.some(b => x + R > b.min.x && x - R < b.max.x && z + R > b.min.z && z - R < b.max.z) || gHit(x, z);
};
let px = 1.5 * C, pz = 1.5 * C, vx = 0, vz = 0, bt = 0, stam = 1, tired = 0;
/* ---------- health, hunger, damage, death ---------- */
let hp = 100, hunger = 100, hungerT = 0, starveT = 0, growlT = 0, dmg = 0, hl = 0, dead = 0, deadAt = 0, humAt = 0, goldT = 0, bpOpen = 0, slipT = 0, lockT = 0, py = 0;
const hpEl = document.getElementById('health'), hgEl = document.getElementById('hunger');
const mkDiv = css => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;' + css; document.body.appendChild(d); return d; };
const fxR = mkDiv('z-index:5;opacity:0;background:radial-gradient(ellipse at center,rgba(90,0,0,.15) 25%,rgba(160,0,0,.9) 100%)');
const fxG = mkDiv('z-index:5;opacity:0;background:radial-gradient(ellipse at center,rgba(80,255,120,.08) 30%,rgba(60,220,110,.55) 100%)');
const deadEl = mkDiv('z-index:100;opacity:0;background:#000;transition:opacity 2.5s;display:flex;align-items:center;justify-content:center;overflow:hidden');
deadEl.innerHTML = '<div style="position:absolute;inset:-4px;background:repeating-linear-gradient(0deg,rgba(255,255,255,.07) 0 1px,transparent 1px 3px);animation:vhs .25s steps(2) infinite"></div><div id="dtxt" style="position:relative;color:#d9d2a0;font:44px \'Special Elite\',\'Courier New\',monospace;letter-spacing:.12em;text-align:center;opacity:0;transition:opacity 1.2s;text-shadow:2px 0 rgba(255,0,0,.5),-2px 0 rgba(0,200,255,.4)"></div>';
const whiteEl = mkDiv('z-index:101;opacity:0;background:#fff;transition:opacity 6s ease-in');
const sty = document.createElement('style'); sty.textContent = "@import url('https://fonts.googleapis.com/css2?family=Special+Elite&display=swap');@keyframes vhs{to{transform:translateY(3px)}}"; document.head.appendChild(sty);
function hurt(n) { if (dead || armor > 0) return; hp = Math.max(0, hp - n); dmg = 1; once('ow_damage'); if (hp <= 0) die(); }
function heal(n) { if (dead) return; hp = Math.min(100, hp + n); hl = 1; }
function die() {
  if (dead) return; dead = 1; deadAt = performance.now(); for (const k in keys) keys[k] = 0;
  deadEl.style.opacity = 1; once('ear_ringing_death');
  const t = document.getElementById('dtxt'), say = x => { t.style.opacity = 0; setTimeout(() => { t.textContent = x; t.style.opacity = 1; }, 600); };
  setTimeout(() => { snd.ear_ringing_death && snd.ear_ringing_death.s.stop(); say(['You have purpose.', "You can't die now."][Math.floor(Math.random() * 2)]); }, 5000);
  setTimeout(() => say('You can still wake up..'), 8000);
  setTimeout(() => { const h = snd.light_hum_while_respawn; if (h) { h.s.setLoop(true); h.s.setVolume(0); h.s.play(); humAt = performance.now(); } whiteEl.style.opacity = 1; }, 10000);
  setTimeout(() => location.reload(), 17000);
}
window.game = {hurt, heal, eat: (h, g) => { hunger = Math.min(100, hunger + g); heal(h); }};
/* ---------- backpack, items, pickups ---------- */
const rr = (a, b) => a + Math.random() * (b - a), up = x => Math.min(100, x);
const ply = (n, v) => { const o = snd[n]; if (!o) return; const a = new THREE.Audio(lis); a.setBuffer(o.s.buffer); a.setVolume(v); a.play(); };
const IT = {
  flashlight: {n: 'Flashlight', m: 'old_flashlight_view_only', d: 'Just a regular handheld flashlight. It seems to have infinite battery somehow.', nodrop: 1, free: 1, keep: 1, use: () => { fl = 1 - fl; once('flashlight'); }},
  radio: {n: 'Vintage Radio', m: 'vintage_wooden_radio', s: .4, keep: 1, d: "Some chunks of the radio are missing, but it's still in good condition. The signal is low.", use: () => ply('radio_static', .5)},
  letter: {n: 'Classified Letter', m: 'classified_letter_meg', s: .3, keep: 1, free: 1, d: 'The ink is degraded, but you can make out the bolded text, M.E.G.', use: () => paper.classList.toggle('on')},
  vhs: {n: 'VHS Tape', m: 'vhs_tape', s: .25, nouse: 1, d: 'A vintage VHS tape, in which many are scattered across the backrooms. The name is too degraded to be visible. You may need this later.'},
  pills: {n: 'Stamina Pills', m: 'pills', s: .2, d: 'Judging by the name, they probably increase your stamina for a certain period of time.', use: () => { ply('eating_pills', .7); goldT = 25; }},
  pain: {n: 'Liquid Pain', m: 'liquid_pain', s: .35, d: 'Warning: Side effects include rapid tissue dissolution, severe internal organ failure, or even death.', use: () => { ply('drinking_liquid', .7); hunger = up(hunger + rr(50, 60)); hurt(rr(40, 60)); }},
  water: {n: 'Almond Water', m: 'almond_water', s: .35, d: "Victoria's Kitchen's Almond Water is an abundant source of hydration!", use: () => { ply('drinking_liquid', .7); hunger = up(hunger + rr(20, 40)); heal(10); }},
  ration: {n: 'Royal Ration', m: 'royal_ration', s: .25, d: "All royal rations measure at exactly 9cm in length, 6cm in width, and 3cm in thickness; big enough to fit in one's palm. If you like gelatin, there's no doubt you will like this too.", use: () => { ply('chewing_softly', .7); stam *= .5; hunger = up(hunger + rr(40, 50)); heal(25); }}
};
Object.assign(IT, {
  fish: {n: 'Canned Salmon', m: 'canned_fish', s: .25, d: "Nothing as good as Argonaut's Alaskan Salmon!", use: () => { ply('chewing_softly', .7); hunger = up(hunger + 50); }},
  medkit: {n: 'Wooden Medkit', m: 'medkit', s: .35, d: 'Contains all essential supplies. Adaptable for any type of injury.', use: () => { if (hp >= 100) return false; ply('medkit_use', .8); heal(100); lockT = 4; stam = 0; tired = 1; }},
  milk: {n: "Lucky O' Milk", m: 'lucky_o_milk', s: .35, d: 'A soy-based drink often treated as a nut-free alternative to almond water. One would say this is a LUCKY find..', use: () => { ply('drinking_liquid', .7); hunger = up(hunger + rr(5, 15)); heal(rr(60, 70)); }},
  engine: {n: 'Car Engine', m: 'car_engine', s: .7, nopick: 1}, toybox: {n: 'Toy Box', m: 'box_of_toys', s: .6, nopick: 1}
});
IT.flashlight.hand = 1;
Object.assign(IT, {
  squirt: {n: 'Squirt Gun', m: 'squirt_gun', s: .3, hand: 1, keep: 1, d: 'An anomalous water gun that can be used as a tool or a weapon depending on the liquid it contains.', use: () => {}},
  key: {n: 'Level Key', m: 'level_key', s: .22, nouse: 1, d: "A rare rusty old key found throughout the backrooms. It has many uses, like opening certain areas, so it's sought after by most groups within the backrooms. (like M.E.G.)"},
  corn: {n: 'Canned Corn', m: 'canned_corn', s: .25, d: 'A vegan option for people who need canned foods.', use: () => { ply('chewing_softly', .7); hunger = up(hunger + 25); regen = 4.05; regenT = 0; }}
});
const Mc = {}, getM = id => Mc[id] || (Mc[id] = load(IT[id].m).then(o => o && fit(o, 0, 1.6)));
const world = [], inv = [null, null, null, null, null, null, null, {id: 'flashlight', c: 1}, null];
let sel = 0, cdUntil = 0, drag = 0, pr = 0, fullUntil = 0;
const pts = [];
const vanish = [];
const put = (id, x, z, y, fall) => (pts.push([x, z]), getM(id)).then(w => { if (!w) return; const c = w.clone(); c.scale.setScalar(IT[id].s / 1.6); c.position.set(x, y || 0, z); c.rotation.y = rnd() * 6.28; scene.add(c); world.push({id, c, vy: fall ? 0 : undefined}); if (IT[id].nopick) vanish.push({c, t: 0, s: c.scale.x}); });
const cnt = {}, radioPick = Math.floor(rnd() * 7), LS = 1 + Math.floor(rnd() * 2);
let letterDone = 0, radioDone = 0; const RS = 1 + Math.floor(rnd() * 2);
const anchor = (p, x, z, obj) => {
  const sec = Math.floor(x / SW), lx = x - sec * SW, k = cnt[p + sec] = (cnt[p + sec] || 0) + 1;
  if (p == 'shopping_cart' && rnd() < .25) put('ration', x + 1.1, z, 0);
  if (p == 'office_desk' && sec == RS && !radioDone) { radioDone = 1; put('radio', x, z, .8); }
  else if (p == 'office_desk' && rnd() < .35) load('oldtv').then(o => { if (!o) return; const w = fit(o, .45); shade(w); w.position.set(x, .8, z); w.rotation.y = rnd() * 6.28; scene.add(w); }); // TVs only on desks
  if (p == 'rusty_filing_cabinet' && sec == 0 && !letterDone) { letterDone = 1; put('letter', x + .5, z, 0); }
  if (p == 'giant_mushroom' && rnd() < .4 * (kindAt(x) == 1 ? 1 / 3 : 1)) put('pain', x + 1.2, z, 0);
  if (p.startsWith('abandoned') && rnd() < .125) put('pills', x + 1, z, 0);
  if (p == 'vending_machine') acts.push(mkVend(x, z));
  if (p == 'destroyed_car_single' && rnd() < .5) put('medkit', x + 2.4, z, 0);
  if (p == 'cardboard_boxes' && rnd() < .125) put('fish', x + .8, z, 0);
  if ((p == 'simple_bunk_bed' || p == 'armchair') && kindAt(x) == 0 && rnd() < .125) { const h = new THREE.Raycaster(new THREE.Vector3(x, 1.2, z), new THREE.Vector3(0, -1, 0)).intersectObject(obj, true)[0]; put('water', x, z, h ? h.point.y : .6); }
};
const WT = {medkit: 1 / 6, pain: .25, water: 1, ration: 1 / 3, pills: 1 / 4, vhs: 1 / 2, key: .1};
const wt = (i, x) => WT[i] * (i == 'pain' && kindAt(x) == 1 ? 1 / 3 : 1) * (i == 'key' && inE(x) ? 1.5 : 1);
gen.push(() => {
for (let k = 0; k < 5; k++) { // random-spawn items: ~3x fewer than before
  let x, z, t = 0; do { [x, z] = pick(1, GW - 1); } while (pts.some(q => Math.hypot(q[0] - x, q[1] - z) < 1.5) && ++t < 20);
  const ok = Object.keys(WT).filter(i => i != 'water' || kindAt(x) == 0); let r = rnd() * ok.reduce((a, i) => a + wt(i, x), 0);
  for (const i of ok) if ((r -= wt(i, x)) <= 0) { put(i, x + rnd() - .5, z + rnd() - .5, 0); break; }
}
});
const css = document.createElement('style');
css.textContent = `#bp{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;gap:5vw;color:#ece6b4;background:linear-gradient(90deg,rgba(0,0,0,.85),rgba(0,0,0,.6));transform:translateX(-101%);visibility:hidden;transition:transform .75s cubic-bezier(.16,.8,.2,1),visibility 0s .75s}
#bp.on{transform:none;visibility:visible;transition:transform .75s cubic-bezier(.16,.8,.2,1)}
#bp h1{font-weight:normal;letter-spacing:.3em;font-size:38px;margin:0 0 22px}
#sl{display:flex;gap:10px;margin-bottom:26px}.slot{width:62px;height:62px;border:1px solid rgba(236,230,180,.25);background:rgba(255,255,255,.04);position:relative;cursor:pointer;transition:.2s}
.slot.s{border-color:#ece6b4;background:rgba(236,230,180,.12)}.slot img{width:100%;height:100%;object-fit:contain}.slot i{position:absolute;right:4px;bottom:2px;font-size:12px;font-style:normal}
#inf{width:420px;min-height:190px}#inf h2{font-weight:normal;font-size:26px;letter-spacing:.1em;margin:0 0 10px}#inf hr{border:0;height:1px;background:#ece6b4;opacity:.5;margin:0 0 12px;transform-origin:left}#inf p{margin:0 0 18px;line-height:1.6;font-size:15px;opacity:.85}
#inf.a h2,#inf.a p{animation:fi .6s ease both}#inf.a hr{animation:hr .6s ease both}#inf.a p{animation-delay:.2s}@keyframes fi{from{opacity:0;transform:translateX(-12px)}}@keyframes hr{from{transform:scaleX(0)}}
#bp button{background:none;border:1px solid rgba(236,230,180,.4);color:#ece6b4;padding:8px 22px;margin-right:10px;letter-spacing:.1em;cursor:pointer;font:inherit}#bp button:hover{background:rgba(236,230,180,.15)}#bp button:disabled{opacity:.3;cursor:default}
#vw{position:relative;width:300px;height:340px}#vw canvas{cursor:grab}#vw div{position:absolute;bottom:14px;left:60px;width:180px;height:22px;background:radial-gradient(ellipse,rgba(0,0,0,.7),transparent 70%)}
#paper{position:fixed;z-index:60;left:50%;top:0;width:min(520px,86vw);transform:translate(-50%,-120%);background:#f3f0e2;color:#1b1b1b;padding:34px 38px;font:italic 17px/1.7 Georgia,serif;box-shadow:0 20px 60px #000;cursor:pointer;transition:transform .8s cubic-bezier(.16,.8,.2,1)}#paper.on{transform:translate(-50%,16vh)}
#pp{position:fixed;left:50%;top:60%;transform:translateX(-50%);display:none;align-items:center;gap:14px;z-index:6;color:#ece6b4;text-shadow:0 0 6px #000;pointer-events:none}
#pp u{width:42px;height:42px;border-radius:50%;background:conic-gradient(#ece6b4 calc(var(--p)*1%),rgba(255,255,255,.18) 0);display:flex;align-items:center;justify-content:center;text-decoration:none}#pp u:after{content:'R';width:34px;height:34px;border-radius:50%;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;font-size:15px}`;
document.head.appendChild(css);
const bp = document.createElement('div'); bp.id = 'bp';
bp.innerHTML = '<div><h1>backpack</h1><div id="sl"></div><div id="inf"><h2></h2><hr><p></p></div><button id="ub">Use</button><button id="db">Drop</button></div><div id="vw"><div></div></div>';
document.body.appendChild(bp);
const paper = document.createElement('div'); paper.id = 'paper'; paper.innerHTML = '-ough the Major Explorer Group primarily focuses on exploration of the Backrooms, the group maintains a massive array of personnel with varying skills, including the maintenance of colonies/outposts, defense against entities (both during exploration and in colonies), researching the Backro-'; paper.onclick = () => paper.classList.remove('on'); document.body.appendChild(paper);
const pp = document.createElement('div'); pp.id = 'pp'; pp.innerHTML = '<u></u><span id="ppn"></span>'; document.body.appendChild(pp); const ppn = document.getElementById('ppn');
const slEl = document.getElementById('sl'), inf = document.getElementById('inf'), useB = document.getElementById('ub'), dropB = document.getElementById('db');
const r2 = new THREE.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true}); r2.setSize(300, 300); r2.setPixelRatio(1.5); document.getElementById('vw').prepend(r2.domElement);
const scene2 = new THREE.Scene(), cam2 = new THREE.PerspectiveCamera(35, 1, .1, 50), vr = new THREE.Group(); cam2.position.set(0, .2, 3.4);
scene2.add(vr, new THREE.HemisphereLight(0xffffff, 0x665544, 1.6)); const dl = new THREE.DirectionalLight(0xffeedd, 2); dl.position.set(2, 3, 3); scene2.add(dl);
r2.domElement.addEventListener('pointerdown', () => drag = 1); addEventListener('pointerup', () => drag = 0);
r2.domElement.addEventListener('pointermove', e => { if (drag) { vr.rotation.y += e.movementX * .012; vr.rotation.x += e.movementY * .012; } });
const Th = {}, place = id => getM(id).then(w => { vr.clear(); if (!w) return false; const c = w.clone(); c.position.sub(new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3())); vr.add(c); return true; });
const thumb = id => Th[id] || (Th[id] = getM(id).then(w => {
  if (!w) return ''; const old = [...vr.children], ro = vr.rotation.clone(); vr.clear(); const c = w.clone(); c.position.sub(new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3())); vr.add(c);
  vr.rotation.set(.3, .6, 0); r2.render(scene2, cam2); const u = r2.domElement.toDataURL(); vr.clear(); vr.add(...old); vr.rotation.copy(ro); return u;
}));
function show(soft) {
  slEl.innerHTML = '';
  inv.forEach((it, i) => {
    const d = document.createElement('div'); d.className = 'slot' + (i == sel ? ' s' : '') + (i > 6 ? ' h' + i : ''); d.draggable = true; if (i > 6) d.dataset.h = i == 7 ? 'right' : 'left';
    if (it) { d.innerHTML = '<img><i>' + (it.c > 1 ? it.c + 'x' : '') + '</i>'; thumb(it.id).then(u => { d.firstChild.src = u; }); }
    d.onclick = () => { sel = i; show(); }; d.ondragstart = e => e.dataTransfer.setData('t', i); d.ondragover = e => e.preventDefault();
    d.ondrop = e => { const a = +e.dataTransfer.getData('t'), ok = (it, j) => !it || j < 7 || IT[it.id].hand; if (!ok(inv[a], i) || !ok(inv[i], a)) return; [inv[a], inv[i]] = [inv[i], inv[a]]; sel = i; show(); };
    slEl.appendChild(d);
  });
  const it = inv[sel], I = it && IT[it.id]; if (!soft) { inf.classList.remove('a'); void inf.offsetWidth; inf.classList.add('a'); }
  inf.querySelector('h2').textContent = I ? I.n : ''; inf.querySelector('p').textContent = I ? I.d : ''; useB.disabled = !I || !!I.nouse || (I.hand && sel < 7); dropB.disabled = !I || !!I.nodrop;
  if (!it) vr.clear(); else if (!soft) { vr.rotation.set(.3, 0, 0); place(it.id); }
}
useB.onclick = () => {
  const it = inv[sel], I = it && IT[it.id], now = performance.now(); if (!I || I.nouse || dead || (!I.free && now < cdUntil)) return;
  if (I.use() === false) return; if (!I.free) cdUntil = now + 7000; if (!I.keep && --it.c <= 0) inv[sel] = null; show(1);
};
dropB.onclick = () => {
  const it = inv[sel]; if (!it || IT[it.id].nodrop) return; put(it.id, px - Math.sin(yaw) * .9, pz - Math.cos(yaw) * .9, py + 1.3, 1);
  if (--it.c <= 0) inv[sel] = null; show(1);
};
function openBp() { if (bpOpen || dead) return; bpOpen = 1; ply('open_backpack', .7); document.exitPointerLock && document.exitPointerLock(); for (const k in keys) keys[k] = 0; if (!inv[sel]) sel = Math.max(0, inv.findIndex(x => x)); show(); bp.classList.add('on'); }
function closeBp() { ply('open_backpack', .7); bpOpen = 0; bp.classList.remove('on'); paper.classList.remove('on'); cv.requestPointerLock && cv.requestPointerLock(); }
function toggleBp() { bpOpen ? closeBp() : locked && openBp(); }
function pickUp(w) {
  const H_ = IT[w.id].hand; let i = H_ ? (!inv[7] ? 7 : !inv[8] ? 8 : -1) : inv.findIndex(x => x && x.id == w.id); if (i < 0) i = inv.slice(0, 7).indexOf(null); if (i < 0) { fullUntil = performance.now() + 3000; return; }
  if (inv[i]) inv[i].c++; else inv[i] = {id: w.id, c: 1};
  scene.remove(w.c); world.splice(world.indexOf(w), 1); ply(w.id == 'key' ? 'key_picked_up' : 'picking_object_up', .6); sel = i; openBp(); show();
}
const acts = [], crates = [{c: null, next: 0}, {c: null, next: 0}], debris = [], CM = load('wooden_supply_crate').then(o => o && fit(o, .8));
let crateLights = [];
const mkVend = (x, z) => { const k = {uses: 0, cd: 0}; return {act: 1, c: {position: {x, z}}, label: () => k.uses >= 3 ? 'Vending machine broken' : performance.now() < k.cd ? `Vending machine (${Math.ceil((k.cd - performance.now()) / 1000)}s)` : 'Kick the vending machine', ready: () => k.uses < 3 && performance.now() >= k.cd, go: () => {
  k.uses++; k.cd = performance.now() + 15000; ply('kick_vendingmachine', .8);
  const d = Math.hypot(px - x, pz - z) || 1, fx_ = x + (px - x) / d * .9, fz = z + (pz - z) / d * .9, r = rnd();
  if (r < .15) put('water', fx_, fz, 1.2, 1); else if (r < .35) put('milk', fx_, fz, 1.2, 1);
}}; };
function garageReady(A) {
  puddlesAt(Array.from({length: 3}, () => spot(A)).filter(Boolean).map(q => [q[0], q[1], q[2]]));
  prop('cardboard_boxes', .7, 3, A); crateLights = Array.from({length: 30}, () => ({x: A.in[0] + 1.5 + rnd() * (A.in[1] - A.in[0] - 3), z: A.in[2] + 5 + rnd() * (A.in[3] - A.in[2] - 6.5)}));
}
const inView = q => { const v = new THREE.Vector3(q.x, 1, q.z).project(camera); return v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2 && Math.hypot(q.x - px, q.z - pz) < 30; };
function shatter(k) {
  const q = k.c.position.clone(); scene.remove(k.c); acts.splice(acts.indexOf(k.act), 1); k.c = null; k.shake = 0; k.next = performance.now() + 300000;
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.2, .08, .35), new THREE.MeshStandardMaterial({color: 0x7a5a32, roughness: 1})); m.position.set(q.x, .5, q.z); m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); scene.add(m); debris.push({m, v: new THREE.Vector3((Math.random() - .5) * 3, 2 + Math.random() * 2, (Math.random() - .5) * 3), life: 2}); }
  for (let n = 2 + (rnd() < .5); n > 0; n--) { const r = rnd() * 100, ox = q.x + rnd() * 2 - 1, oz = q.z + rnd() * 2 - 1;
  put(q.x >= 4 * SW && r > 75 ? 'squirt' : r < 5 ? 'pills' : r < 35 ? 'engine' : r < 60 ? 'toybox' : r < 75 ? 'fish' : r < 90 ? 'milk' : 'water', ox, oz, q.y + .6, 1); }
}
function crateTick(dt, T) {
  debris.forEach(d => { d.v.y -= 9.8 * dt; d.m.position.addScaledVector(d.v, dt); if (d.m.position.y < .09) { d.m.position.y = .09; d.v.set(0, 0, 0); } d.life -= dt; if (d.life <= 0) { scene.remove(d.m); debris.splice(debris.indexOf(d), 1); } });
  const G = annexes[0];
  if (!crateLights.length || dead || !G) return;
  const now = performance.now();
  crates.forEach(k => {
    if (!k.c) {
      if (k.busy || now < k.next) return; k.busy = 1;
      CM.then(w => { k.busy = 0; if (!w) return; const l = crateLights[Math.floor(rnd() * crateLights.length)]; k.c = w.clone(); k.c.position.set(l.x, gy0(), l.z); shade(k.c); scene.add(k.c); k.t = now;
        k.act = {act: 1, crate: 1, c: k.c, label: () => 'Break crate', ready: () => !k.shake, go: () => { k.shake = .45; ply('woodcrate_destroy', .8); }}; acts.push(k.act); });
      return;
    }
    if (k.shake) { k.shake -= dt; k.c.rotation.z = Math.sin(T * 70) * .1; if (k.shake <= 0) shatter(k); return; }
    if (now - k.t > 2500 && !inView(k.c.position)) { k.t = now; const o = crateLights.filter(l => Math.hypot(l.x - k.c.position.x, l.z - k.c.position.z) < 18 && !inView(l)); if (o.length) { const l = o[Math.floor(Math.random() * o.length)]; k.c.position.set(l.x, gy0(), l.z); } }
  });
}
/* ---------- station, outlets, locked room, extras ---------- */
function skin(name, mesh, rx, ry) { load(name).then(o => { let m; o && o.traverse(q => { if (q.isMesh && !m) m = q.material; }); if (!m) return; m = m.clone(); m.side = THREE.DoubleSide; if (m.map) { m.map = m.map.clone(); m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(rx, ry); m.map.needsUpdate = true; } mesh.material = m; }); }
const face = (a, b, ox) => { for (let t = 0; t < 200; t++) { const x = ox + a + Math.floor(rnd() * (b - a)), y = 1 + Math.floor(rnd() * (GH - 2)); if (!g[y][x]) continue; const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => x + i >= 0 && g[y + j][x + i] === 0); if (!d.length) continue; const [i, j] = d[0]; return {x: (x + .5) * C + i * 1.52, z: (y + .5) * C + j * 1.52, r: Math.atan2(i, j)}; } };
const outlets = [], drops = [];
gen.push(() => {
  const ox = OX, e = E;
  ZR.forEach(([a, b], i) => { const n = i == e ? 9 : rnd() < .06 ? 3 : rnd() < .2 ? 2 : 1, spots = Array.from({length: n}, () => face(a, Math.min(b, GW - 1), ox)).filter(Boolean);
    spots.forEach(q => outlets.push(q));
    mount('electrical_outlet', 0, .3, spots, .35, Math.PI); });
  if (e >= 0) {
    const [a, b] = ZR[e], end = Math.min(b, GW - 1);
    const walls_ = Array.from({length: 40}, () => face(a, end, ox)).filter((q, i, l) => q && l.findIndex(o => o && o.x == q.x && o.z == q.z) == i);
    mount('level_three_shelves', 2, 0, walls_.slice(0, 8), 0, 0, true); mount('level_three_electrical_boxes', .9, 0, walls_.slice(8, 16), 1, 0);
    station(a, end, ox);
    if (rnd() < .4) puddlesAt([pick(a, end)]);
    const signs = [1, 2].map(() => Array.from({length: 4}, () => face(a, end, ox)).filter(Boolean)); if (a) signs[0].push(face(a - 2, a + 1, ox));
    signs.forEach((list, k) => new THREE.TextureLoader().load(A + 'decals/hazard' + (k + 1) + '.png', t => { t.colorSpace = THREE.SRGBColorSpace; list.forEach(q => { if (!q) return; const m = new THREE.Mesh(new THREE.PlaneGeometry(k ? .9 : .6, k ? .6 : .83), new THREE.MeshStandardMaterial({map: t})); m.position.set(q.x, 1.6, q.z); m.rotation.y = q.r; scene.add(m); }); }));
  }
  if (sections >= 4 && sections % 4 == 0 && sections % 5) lockedRoom(ox);
});
function mount(name, h, mx, spots, y, flip, corn) { // flat against the wall
  load(name).then(o => {
    if (!o) return;
    let s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    if (s.y < Math.min(s.x, s.z) * .6) o.rotation.x += Math.PI / 2; // model was lying flat
    const w = fit(o, h, mx); s = w.userData.size;
    const turn = s.x < s.z ? Math.PI / 2 : flip, depth = Math.min(s.x, s.z);
    spots.forEach(q => {
      const c = w.clone(), nx = Math.sin(q.r), nz = Math.cos(q.r);
      c.rotation.y = q.r + turn; c.position.set(q.x + nx * depth / 2, y, q.z + nz * depth / 2); shade(c); scene.add(c); c.updateMatrixWorld(true);
      if (h > .5) boxes.push(new THREE.Box3().setFromObject(c));
      if (corn && rnd() < .1) put('corn', q.x + nx * (depth + .25), q.z + nz * (depth + .25), 0);
    });
  });
}
const doors = [], sparks = [], zapEl = mkDiv('z-index:5;opacity:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(120,180,255,.55) 100%)');
const iron = new THREE.MeshStandardMaterial({color: 0x34322e, roughness: .55, metalness: .7});
function barDoor(x, z, i, j, locked) {
  const G = new THREE.Group(), pivot = new THREE.Group(); G.position.set(x, 0, z); G.rotation.y = Math.atan2(i, j); pivot.position.x = -1.44; G.add(pivot); scene.add(G);
  [[-1.47, 1.5, .08, 3], [1.47, 1.5, .08, 3], [0, 2.93, 3, .12]].forEach(([fx_, fy_, w, h]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, .14), iron); m.position.set(fx_, fy_, 0); G.add(m); });
  load('prison_bar_doors').then(o => {
    if (!o) return;
    const w = fit(o, 2.85); if (w.userData.size.x < w.userData.size.z) w.children[0].parent.rotation.y = Math.PI / 2;
    const holder = new THREE.Group(); holder.add(w); holder.scale.x = 2.84 / Math.max(w.userData.size.x, w.userData.size.z, .1); holder.position.x = 1.44; pivot.add(holder); shade(holder);
    const bar_ = new THREE.Box3(new THREE.Vector3(x - (i ? .12 : 1.5), 0, z - (j ? .12 : 1.5)), new THREE.Vector3(x + (i ? .12 : 1.5), 3, z + (j ? .12 : 1.5)));
    boxes.push(bar_);
    const d = {pivot, to: 0}; doors.push(d);
    let lock;
    if (locked) load('level_lock').then(l => { if (!l) return; lock = fit(l, .3); lock.position.set(x + i * .2, .95, z + j * .2); lock.rotation.y = G.rotation.y + lockTurn(lock); scene.add(lock); });
    const act = {act: 1, c: {position: {x, z}}, ready: () => true, unlock: locked ? 1 : 0,
      label: () => act.unlock ? 'Unlock' : d.to ? 'Close door' : 'Open door',
      hidden: () => act.unlock && !inv.some(q => q && q.id == 'key'),
      go: () => {
        if (act.unlock) { const k = inv.findIndex(q => q && q.id == 'key'); if (k < 0) return; if (--inv[k].c <= 0) inv[k] = null; act.unlock = 0; ply('door_unlocked', .8); if (lock) drops.push({m: lock, v: 0}); }
        if (d.to && Math.abs((px - x) * i + (pz - z) * j) < .55) return; // don't close on the player
        d.to = d.to ? 0 : -1.62; ply('randomcreak', .45);
        const at = boxes.indexOf(bar_); if (d.to && at >= 0) boxes.splice(at, 1); else if (!d.to && at < 0) boxes.push(bar_);
      }};
    acts.push(act);
  });
}
function station(a, end, ox) {
  const open = (x, y) => x >= ox + a && x < ox + end && y > 0 && y < GH - 1 && g[y][x] === 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], cells = [], dead = [], halls = [];
  for (let x = ox + a; x < ox + end; x++) for (let y = 1; y < GH - 1; y++) {
    if (!open(x, y)) continue;
    cells.push([x, y]);
    const n = dirs.filter(([i, j]) => g[y + j][x + i] === 0);
    if (n.length == 1 && x > ox + a && x < ox + end - 1) dead.push([x, y, ...n[0]]);
    if (n.length == 2 && n[0][0] == -n[1][0] && n[0][1] == -n[1][1]) halls.push([x, y, ...n[0]]);
  }
  const take = l => l.splice(Math.floor(rnd() * l.length), 1)[0];
  for (let k = 0; k < 3 && dead.length; k++) { // locked rooms: dead ends with supplies behind a locked door
    const [x, y, i, j] = take(dead);
    barDoor((x + .5) * C + i * 1.45, (y + .5) * C + j * 1.45, i, j, true);
    for (let n = 0; n < 3; n++) put(['water', 'corn', 'fish', 'pills', 'medkit', 'ration', 'milk'][Math.floor(rnd() * 7)], (x + .5) * C - i * .5 + rnd() - .5, (y + .5) * C - j * .5 + rnd() - .5, 0);
  }
  for (let k = 0; k < 4 && halls.length; k++) { const [x, y, i, j] = take(halls); barDoor((x + .5) * C, (y + .5) * C, i, j, false); }
  // pipes that follow the corridors, so they always connect
  const runs = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const pipe = (x, y, z, dx, dy, dz, len, r) => runs.push({p: new THREE.Vector3(x, y, z), d: new THREE.Vector3(dx, dy, dz), s: new THREE.Vector3(r, len, r)});
  cells.forEach(([x, y]) => {
    const cx = (x + .5) * C, cz = (y + .5) * C;
    [[.9, 2.8, .1], [-.9, 2.9, .055]].forEach(([o, h, r]) => {
      if (open(x + 1, y)) pipe(cx + o + 1.5, h, cz + o, 1, 0, 0, C, r);
      if (open(x, y + 1)) pipe(cx + o, h, cz + o + 1.5, 0, 0, 1, C, r);
    });
    if (rnd() < .1) pipe(cx + .9, 1.4, cz + .9, 0, 1, 0, 2.8, .1);
  });
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), iron, runs.length);
  runs.forEach((o, k) => { q.setFromUnitVectors(up, o.d); im.setMatrixAt(k, m.compose(o.p, q, o.s)); }); scene.add(im); skin('industrial_set', im, 1, 1);
  // wiring on the walls, some of it faulty
  const poster = [];
  for (let k = 0; k < 16; k++) {
    const f = face(a, end, ox); if (!f) continue;
    const tx = Math.cos(f.r), tz = -Math.sin(f.r), at = (t, h) => new THREE.Vector3(f.x + tx * t, h, f.z + tz * t);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(-1.4, 2.5), at(-.5, 2.05), at(.3, 2.3), at(1.4, 2.45)]), 24, .025, 6), iron); scene.add(tube); skin('level_three_electrical_wiring', tube, 4, 1);
    if (k % 4) continue;
    const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(.06, 0), new THREE.MeshBasicMaterial({color: 0xbfe4ff})); spark.material.color.multiplyScalar(3);
    spark.position.copy(at(-.5, 2.05)); scene.add(spark); sparks.push(spark); outlets.push({x: f.x, z: f.z});
    if (rnd() < .75) poster.push({x: f.x + tx * .9, z: f.z + tz * .9, r: f.r});
  }
  new THREE.TextureLoader().load(A + 'decals/hazard1.png', t => { t.colorSpace = THREE.SRGBColorSpace; poster.forEach(f => { const pl_ = new THREE.Mesh(new THREE.PlaneGeometry(.55, .76), new THREE.MeshStandardMaterial({map: t})); pl_.position.set(f.x, 1.35, f.z); pl_.rotation.y = f.r; scene.add(pl_); }); });
}
const lockTurn = w => w.userData.size.x < w.userData.size.z ? Math.PI / 2 : Math.PI;
function lockedRoom(ox) {
  const x0 = (ox + 2) * C, x1 = x0 + 9, z0 = GH * C, cx = x0 + 4.5, door = ox + 3;
  g[GH - 1][door] = 0;
  const th = Z[TH[sections][0]], box = (w, h, d, x, y, z, k = th.wall) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mk(k, 3, 1, .9)); m.position.set(x, y, z); scene.add(m); if (E == 0 && k != th.ce) skin(k == th.fl && h < 1 ? 'level_three_floor_material' : 'level_three_walls_material', m, 3, 1); return m; };
  [box(.3, H, 9, x0, H / 2, z0 + 4.5), box(.3, H, 9, x1, H / 2, z0 + 4.5), box(9, H, .3, cx, H / 2, z0 + 9)].forEach(m => boxes.push(new THREE.Box3().setFromObject(m)));
  box(9, .1, 9, cx, -.05, z0 + 4.5, th.fl); box(9, .1, 9, cx, H + .05, z0 + 4.5, th.ce);
  const lamp = new THREE.Vector3(cx, H - .1, z0 + 4.5); fx.push(lamp); mkPan([lamp], still);
  const list = ['water', 'corn', 'fish', 'pills', 'medkit', 'ration', 'milk'], hx = x0 + 2 + rnd() * 5, hz = z0 + 3 + rnd() * 4.5;
  for (let i = 0; i < 12; i++) if (rnd() < .6) put(list[Math.floor(rnd() * list.length)], hx + (rnd() - .5) * 1.5, hz + (rnd() - .5) * 1.5, rnd() * .06); // a loose pile
  const bar_ = new THREE.Box3(new THREE.Vector3(door * C, 0, z0 - 2), new THREE.Vector3(door * C + C, H, z0 - 1.7)); boxes.push(bar_);
  let chain, lock;
  load('post_and_chains_lock').then(o => { if (!o) return; chain = fit(o, 0, 3); if (chain.userData.size.z > chain.userData.size.x) chain.rotation.y = Math.PI / 2; chain.position.set(cx, 0, z0 - 1.85); scene.add(chain); });
  load('level_lock').then(o => { if (!o) return; lock = fit(o, .35); lock.position.set(cx, .55, z0 - 2.05); lock.rotation.y = lockTurn(lock); scene.add(lock); });
  const keyAt = () => inv.findIndex(x => x && x.id == 'key');
  const act = {act: 1, unlock: 1, c: {position: {x: cx, z: z0 - 2}}, label: () => 'Unlock', ready: () => true, hidden: () => keyAt() < 0, go: () => {
    const i = keyAt(); if (--inv[i].c <= 0) inv[i] = null;
    ply('door_unlocked', .8); boxes.splice(boxes.indexOf(bar_), 1); acts.splice(acts.indexOf(act), 1);
    if (lock) drops.push({m: lock, v: 0});
    getM('key').then(w => { if (!w) return; const k = w.clone(); k.scale.setScalar(.14); k.position.set(cx + .3, .55, z0 - 2.1); scene.add(k); drops.push({m: k, v: 0}); });
    if (chain) vanish.push({c: chain, t: 10, s: 1});
  }};
  acts.push(act);
}
let shock = 0, regen = 0, regenT = 0, beat = 0, scream = 20;
const tidy = document.createElement('style'); tidy.textContent = '#pimg{height:72px;margin-bottom:14px}#pause h1{font-size:34px;margin:0 0 6px}#pause p{display:flex;align-items:center;margin:0 0 7px;font-size:14px}#pause b{box-sizing:border-box;min-width:84px;margin-right:16px;padding:4px 10px;border:1px solid rgba(236,230,180,.3);border-radius:4px;opacity:.8;font-size:12px;text-align:center}'; document.head.appendChild(tidy);
const secEl = document.createElement('p'); secEl.className = 'l'; secEl.style.cssText = '--i:1.5;font-size:13px;margin:0 0 20px;letter-spacing:.2em;opacity:.6'; pauseEl.querySelector('h1').after(secEl);
['open_backpack', 'door_unlocked', 'key_picked_up', 'single_heartbeat_whenlow', 'level_three_random_sound_scream'].forEach(n => sound(n, 0, .6));
sound('level_three_ambience_electricity', 1, 0); sound('electricity_when_near_outlet', 1, 0);
const hs = document.createElement('style'); hs.textContent = '.slot.h8{order:1;margin-left:28px}.slot.h7{order:2}.slot[data-h]:before{content:attr(data-h) " hand";position:absolute;top:-16px;left:0;width:100%;text-align:center;font-size:10px;opacity:.6}'; document.head.appendChild(hs);
function nearGate() { return acts.find(a => a.unlock && Math.hypot(px - a.c.position.x, pz - a.c.position.z) < 2); }
Object.defineProperty(IT.key, 'nouse', {get: () => !nearGate()});
IT.key.use = () => { nearGate().go(); show(1); return false; };
function extras(dt) {
  snackTick(dt, px, pz, snd, once);
  armor -= dt; if (feed > 0) { feed -= dt; hunger = up(hunger + 10 * dt); }
  hpEl.querySelector('.f').style.background = armor > 0 ? 'rgba(255,200,60,.95)' : '';
  if (!dead && sparks.some(o => Math.hypot(o.position.x - px, o.position.z - pz) < .9)) { shock += dt; if (shock >= 1) { shock = 0; hurt(2); } } else shock = .9; // 2 damage a second
  doors.forEach(d => d.pivot.rotation.y += (d.to - d.pivot.rotation.y) * Math.min(1, dt * 4));
  let zap = 0;
  sparks.forEach(o => { o.visible = Math.random() < .3; o.scale.setScalar(.5 + Math.random() * 2); const d = Math.hypot(o.position.x - px, o.position.z - pz); if (o.visible && d < 3) zap = Math.max(zap, 1 - d / 3); });
  zapEl.style.opacity = zap * Math.random();
  for (let i = vanish.length - 1; i >= 0; i--) { // after 10s: swell, spin, rise and shrink away
    const v = vanish[i]; v.t += dt; const k = (v.t - 10) / 1.2; if (k < 0) continue;
    v.c.rotation.y += dt * (3 + 16 * k); v.c.position.y += dt * .7;
    v.c.scale.setScalar(v.s * Math.max(.001, k < .2 ? 1 + k : 1.2 * (1 - (k - .2) / .8)));
    if (k >= 1) { scene.remove(v.c); const wi = world.findIndex(w => w.c === v.c); if (wi >= 0) world.splice(wi, 1); vanish.splice(i, 1); }
  }
  if (regen > 0) { regen -= dt; regenT += dt; if (regenT >= 1) { regenT = 0; heal(rr(4, 8)); } }
  if (!dead && hp < 40) { beat += dt; if (beat > .8 + hp / 15) { beat = 0; once('single_heartbeat_whenlow'); } }
  const st_ = inE(px) && pz < GH * C; if (st_) { scream -= dt; if (scream <= 0) { scream = 20 + Math.random() * 35; once('level_three_random_sound_scream'); } }
  const near_ = Math.min(9, ...outlets.map(q => Math.hypot(q.x - px, q.z - pz)));
  const vol = (n, v) => snd[n] && snd[n].s.setVolume(v);
  vol('level_three_ambience_electricity', st_ ? .25 : 0); vol('electricity_when_near_outlet', near_ < 3 ? .6 * (1 - near_ / 3) : 0);
  drops.forEach(o => { o.v -= 9.8 * dt; o.m.position.y = Math.max(o.tip ? -.05 : 0, o.m.position.y + o.v * dt * (o.tip ? .2 : 1)); if (o.tip) { o.m.rotation.x = Math.max(-1.55, o.m.rotation.x - dt * 2.5); if (o.m.rotation.x <= -1.55) { o.t = (o.t || 0) + dt; if (o.t > 1) scene.remove(o.m); } } });
}
bar.style.transition = 'background-color 1.2s,width .1s';
function genSection() { // backrooms -> poolrooms -> offices, then again with a new layout
  const base_ = sections * GW; OX = base_; const T = [0, 1, 2].sort(() => rnd() - .5); if (!sections) { T.splice(T.indexOf(0), 1); T.unshift(0); } TH.push(T); PR.x0 = 2 + T.indexOf(1) * 16;
  E = sections >= 2 && rnd() < .35 ? Math.floor(rnd() * 3) : -1; const L = makeGrid();
  for (let y = 2; y < GH - 2; y++) for (let x = 2; x < GW - 2; x++) // pillars in the middle of some open areas
    if ((x > 4 || y > 4) && [-1, 0, 1].every(i => [-1, 0, 1].every(j => !L[y + j][x + i])) && rnd() < .22) L[y][x] = 1;
  gates.splice(0).forEach(m => scene.remove(m)); // open the way from the previous section
  if (sections) for (const r of GATES) { L[r][0] = 0; g[r][base_ - 1] = 0; }
  DOOR = base_ + 1 + 2 * (3 + Math.floor(rnd() * 18)); if (sections % 5 == 0) L[GH - 1][DOOR - base_] = 0;
  if (sections >= 4 && sections % 4 == 0 && sections % 5) L[GH - 1][3] = 0; // open the supply room doorway before walls are built
  const snack = planSnack(L, rnd);
  for (let y = 0; y < GH; y++) g[y].push(...L[y]);
  gen.forEach(f => { OX = base_; f(); }); if (snack) buildSnack(ctx, base_, snack); sections++;
}
let armor = 0, feed = 0;
IT.chips = {n: 'Chips', m: 'chips', s: .3, d: "They're just plain potato chips. What more could you need to know.", use: () => { ply('loud_crunch_eating', .8); goldT = 5; armor = 5; feed = 2 + Math.random() * 2; }};
const ctx = {THREE, C, rnd, scene, boxes, acts, fx, load, fit, shade, put, mk, skin, sound, ply, mkPan, still};
genSection();
const clk = new THREE.Clock(), lerp = THREE.MathUtils.lerp;
(function tick() {
  requestAnimationFrame(tick);
  secEl.textContent = 'section ' + (Math.floor(px / (SW)) + 1);
  if (played && !locked && !bpOpen && !dead) { clk.getDelta(); return; }
  const dt = Math.min(clk.getDelta(), .05), T = clk.elapsedTime, k9 = 1 - Math.exp(-dt * 9);
  if (px > (sections * GW - 18) * C) genSection(); // load the next section before you reach it
  yaw += (ty - yaw) * k9; pit += (tp - pit) * k9;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const mv = f || r ? 1 : 0, l = Math.hypot(f, r) || 1;
  const spr = mv && (keys.ShiftLeft || keys.ShiftRight) && !tired && stam > 0 ? 1 : 0;
  if (spr) { stam -= dt * .2; if (stam <= 0) { stam = 0; tired = 1; } } else { stam = Math.min(1, stam + dt * .1); if (tired && stam > .3) tired = 0; }
  const sp = spr ? 4.6 : 2.1, kv = 1 - Math.exp(-dt * 6);
  vx = lerp(vx, mv * (-Math.sin(yaw) * f + Math.cos(yaw) * r) / l * sp, kv); vz = lerp(vz, mv * (-Math.cos(yaw) * f - Math.sin(yaw) * r) / l * sp, kv);
  const nx = px + vx * dt; if (!hit(nx, pz)) px = nx;
  const nz = pz + vz * dt; if (!hit(px, nz)) pz = nz;
  let tY = 0;
  for (const A of annexes) if (px > A.x0 && px < A.x1 && pz > A.z0 && pz < A.z1) { tY = py; rc.set(new THREE.Vector3(px, py + 1.2, pz), new THREE.Vector3(0, -1, 0)); rc.far = 2.6; const h = rc.intersectObjects(A.meshes, false)[0]; rc.far = Infinity; if (h && h.point.y > py - 1.2 && h.point.y < py + .7) tY = h.point.y; }
  py = lerp(py, tY, 1 - Math.exp(-dt * 10)); // walk up and down ramps
  const speed = Math.hypot(vx, vz), ma = Math.min(1, speed / 2.1);
  bt += dt * (spr ? 11 : 7) * ma;
  const bob = Math.sin(bt) * (spr ? .075 : .04) * ma + Math.sin(T * 1.3) * .008;
  camera.position.set(px, 1.65 + bob + py, pz);
  const sk = Math.max(0, (50 - hp) / 50) * .016 + dmg * .03, jr = () => (Math.random() - .5) * sk;
  camera.rotation.set(pit + Math.sin(T * .8) * .003 + jr() + slipT * .15, yaw + jr(), Math.cos(bt * .5) * .006 * ma + jr() * 1.5 + slipT * Math.sin(slipT * 12) * .25);
  camera.fov = lerp(camera.fov, spr ? 80 : 70, k9); camera.updateProjectionMatrix();
  if (lockT > 0) { lockT -= dt; stam = 0; tired = 1; if (lockT <= 0) { stam = .25; tired = 0; } } else if (goldT > 0) { goldT -= dt; stam = 1; tired = 0; }
  bar.style.backgroundColor = goldT > 0 ? 'rgba(255,200,60,.95)' : '';
  bar.style.width = stam * 100 + '%';
  if (humAt && snd.light_hum_while_respawn) snd.light_hum_while_respawn.s.setVolume(Math.min(.7, (performance.now() - humAt) / 6000 * .7));
  let nw = null, nd = 1.9;
  world.forEach(w => {
    if (w.vy !== undefined) { w.vy -= 9.8 * dt; w.c.position.y += w.vy * dt; const gnd = gAt(w.c.position.x, w.c.position.z); if (w.c.position.y <= gnd) { w.c.position.y = gnd; w.vy = Math.abs(w.vy) > 1.2 ? -w.vy * .35 : undefined; } }
    const dd = Math.hypot(w.c.position.x - px, w.c.position.z - pz); if (dd < nd && !IT[w.id].nopick) { nd = dd; nw = w; }
  });
  acts.forEach(a => { if (a.hidden && a.hidden()) return; const dd = Math.hypot(a.c.position.x - px, a.c.position.z - pz); if (dd < nd) { nd = dd; nw = a; } });
  if (nw && !bpOpen && !dead && keys.KeyR && performance.now() >= fullUntil && (!nw.act || nw.ready())) pr = Math.min(1, pr + dt / (nw.crate ? 1.5 : 3)); else pr = Math.max(0, pr - dt * 2);
  pp.style.display = nw && !bpOpen && !dead ? 'flex' : 'none'; if (nw) { ppn.textContent = nw.act ? nw.label() : performance.now() < fullUntil ? 'Backpack full' : IT[nw.id].n; pp.style.setProperty('--p', pr * 100); }
  if (pr >= 1) { pr = 0; nw.act ? nw.go() : pickUp(nw); }
  const rw = world.find(w => w.id == 'radio'), rd = rw ? Math.hypot(rw.c.position.x - px, rw.c.position.z - pz) : 99;
  if (snd.radio_static) snd.radio_static.s.setVolume(lerp(snd.radio_static.s.getVolume(), rd < 7 ? .5 * (1 - rd / 7) : 0, 1 - Math.exp(-dt * 4)));
  if (bpOpen) { if (!drag) vr.rotation.y += dt * .6; r2.render(scene2, cam2); const it = inv[sel], cdl = Math.ceil((cdUntil - performance.now()) / 1000); useB.textContent = it && cdl > 0 && !IT[it.id].free ? `Use (${cdl}s)` : 'Use'; }
  if (!dead) {
    hungerT += dt * (mv ? (spr ? .5 : .25) : 0) / (inBar(px, pz) ? 1.2 : 1); if (hungerT >= 1) { hungerT -= 1; hunger = Math.max(0, hunger - 1); }
    if (hunger <= 0) { starveT += dt; if (starveT >= 5) { starveT = 0; hurt(10); } } else starveT = 0;
    growlT += dt; if (hunger < 25 && growlT > 20) { growlT = 0; once('stomachgrowling'); }
  } else if (performance.now() - deadAt < 5000 && snd.ear_ringing_death) snd.ear_ringing_death.s.setVolume((performance.now() - deadAt) / 5000);
  const sh = Math.max(0, (50 - hp) / 50), pulse = .5 + .5 * Math.sin(T * (3 + 5 * sh));
  dmg = Math.max(0, dmg - dt * 2); hl = Math.max(0, hl - dt * 1.2);
  fxR.style.opacity = Math.min(1, sh * (.55 + .35 * pulse) + dmg * .7); fxG.style.opacity = hl * .55;
  slipT = Math.max(0, slipT - dt * 1.5); crateTick(dt, T); extras(dt);
  hpEl.style.setProperty('--v', hp); hgEl.style.setProperty('--v', hunger);

  const onPud = pud.some(q => Math.hypot(px - q[0], pz - q[1]) < .9), inG = annexes.some(q => px > q.x0 && px < q.x1 && pz > q.z0), lx = px % SW;
  if (onPud && spr && lockT <= 0 && !dead) { slipT = 1; lockT = 8; stam = 0; tired = 1; }
  const water_ = onPud || !inE(px) && kindAt(px) == 1 && lx % (16 * C) > 2 * C && lx % (16 * C) < 11 * C && !inE(px) && pz > PR.y0 * C && pz < (PR.y0 + PR.h) * C;
  const gr = !water_ && grass.some(p => Math.hypot(px - p[0], pz - p[1]) < 1.8);
  const want = {parkinggarage_ambience_main: inG ? 2 : 0, parkinggarage_ambience_secondary: inG ? .35 : 0, light_ambience: inG ? .05 : kindAt(px) == 0 ? 1.6 : .3, walking_grass: gr && !spr ? .8 * ma : 0, walking_ground: !water_ && !spr && !gr ? .8 * ma : 0, sprinting: !water_ && spr ? .9 : 0, walking_onwater: water_ ? (spr ? 1 : .8) * ma : 0, breathing: spr ? .8 : stam < .35 ? .45 : 0, rain_ambience: water_ ? .35 : .18};
  for (const n in want) if (snd[n]) snd[n].s.setVolume(lerp(snd[n].s.getVolume(), want[n], 1 - Math.exp(-dt * 5)));

  const d = pz < 0 ? 0 : Math.max(0, ...dk.map(p => 1 - Math.hypot(p[0] - px, p[1] - pz) / 7));
  hemi.intensity = lerp(inG ? 1.25 : .85, inG ? .12 : .02, d); fogc.set(0x9a9868).lerp(dkc, d); scene.fog.color.copy(fogc); scene.background.copy(fogc);
  const fv = Math.random() < .07 ? Math.random() * .15 : 1; panF.material.emissiveIntensity = 2.2 * fv; if (gPan) gPan.material.emissiveIntensity = 2.2 * fv;
  nm.offset.set(T * .012, T * .008);
  slk = lerp(slk, kindAt(px) == 1 ? .4 : 1, k9);
  const hand = inv.findIndex((x, i) => i > 6 && x && x.id == 'flashlight'); tg.position.x = hand == 7 ? .03 : -.03;
  sl.intensity = fl && hand >= 0 ? 60 * slk * (Math.random() < .004 ? .2 : 1) : 0;
  const near = fx.slice().sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position));
  pl.forEach((p, i) => { if (!near[i]) return; p.position.copy(near[i]).y -= .3; p.distance = near[i].g ? 26 : 16; p.intensity = (near[i].g ? 40 : 20) * (near[i].f ? fv : 1) * (1 - d * .95); });
  GR.uniforms.t.value = T % 10;
  composer.render();
})();
