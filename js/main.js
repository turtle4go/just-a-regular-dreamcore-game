import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

const C = 3, H = 3, GW = 47, GH = 19, A = 'assets/';
const REPO = ['turtle4go', 'just-a-regular-dreamcore-game'];
let seed = 1337;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/* ---------- map: maze + rooms + pool hall, three zones side by side ---------- */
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
  if (g[y][x] && rnd() < .22 && ((!g[y][x - 1] && !g[y][x + 1]) || (!g[y - 1][x] && !g[y + 1][x]))) g[y][x] = 0;
const carve = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x > 0 && y > 0 && x < GW - 1 && y < GH - 1) g[y][x] = 0; };
for (let i = 0; i < 22; i++) carve(1 + Math.floor(rnd() * (GW - 8)), 1 + Math.floor(rnd() * (GH - 6)), 3 + Math.floor(rnd() * 3), 3 + Math.floor(rnd() * 2));
const PR = {x0: 18, y0: 5, w: 9, h: 9};
carve(PR.x0, PR.y0, PR.w, PR.h);
for (const [px, py] of [[2, 2], [6, 2], [2, 6], [6, 6], [4, 4]]) g[PR.y0 + py][PR.x0 + px] = 1;
for (const dx of [5, 13, 21, 29, 37]) g[GH - 1][dx] = 0; // doorways to the south annexes
const ZR = [[0, 16], [16, 32], [32, GW]];
const exposed = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = x + a, Y = y + b; return X >= 0 && Y >= 0 && X < GW && Y < GH && !g[Y][X]; });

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
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .05, 200);
camera.rotation.order = 'YXZ'; scene.add(camera);
scene.add(new THREE.HemisphereLight(0xfff2c0, 0x6a6a40, .85));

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
Z.forEach((z, i) => {
  const [a, b] = ZR[i], w = (b - a) * C, d = GH * C, cx = a * C + w / 2, r = i == 1 ? .28 : .9;
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mk(z.fl, b - a, GH, r));
  fl.rotation.x = -Math.PI / 2; fl.position.set(cx, 0, d / 2); fl.receiveShadow = true;
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mk(z.ce, (b - a) * 3, GH * 3, .8));
  ce.rotation.x = Math.PI / 2; ce.position.set(cx, H, d / 2);
  scene.add(fl, ce);
  const cells = []; for (let y = 0; y < GH; y++) for (let x = a; x < b; x++) if (g[y][x] && exposed(x, y)) cells.push([x, y]);
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(C, H, C), mk(z.wall, 1, 1, r), cells.length);
  cells.forEach(([x, y], k) => { m4.setPosition(x * C + C / 2, H / 2, y * C + C / 2); im.setMatrixAt(k, m4); });
  im.castShadow = im.receiveShadow = true; scene.add(im);
});
const void_ = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({color: 0x2a2918, roughness: 1}));
void_.rotation.x = -Math.PI / 2; void_.position.y = -.03; scene.add(void_);
const water = new THREE.Mesh(new THREE.PlaneGeometry(PR.w * C, PR.h * C), new THREE.MeshStandardMaterial({color: 0x8fb0a0, roughness: .05, metalness: .4, transparent: true, opacity: .7}));
water.rotation.x = -Math.PI / 2; water.position.set((PR.x0 + PR.w / 2) * C, .04, (PR.y0 + PR.h / 2) * C); scene.add(water);

/* ---------- ceiling lights ---------- */
const fx = [];
for (let y = 1; y < GH; y += 4) for (let x = 1; x < GW; x += 4) if (!g[y][x]) fx.push(new THREE.Vector3(x * C + C / 2, H - .05, y * C + C / 2));
const base = fx.slice();
const pan = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, .06, .5), new THREE.MeshStandardMaterial({color: 0x000000, emissive: 0xfff0b0, emissiveIntensity: 2.2}), fx.length);
fx.forEach((p, k) => { m4.setPosition(p); pan.setMatrixAt(k, m4); }); scene.add(pan);
const pl = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xfff0b8, 20, 16); scene.add(l); return l; });

const sl = new THREE.SpotLight(0xfff4d0, 60, 30, .5, .5, 1.5);
sl.castShadow = true; sl.shadow.mapSize.set(1024, 1024); sl.shadow.bias = -.0004;
camera.add(sl); const tg = new THREE.Object3D(); tg.position.z = -1; camera.add(tg); sl.target = tg;
let fl = 1;

/* ---------- models (sizes figured out automatically) ---------- */
const gl = new GLTFLoader();
let names = [];
try { names = (await (await fetch(`https://api.github.com/repos/${REPO[0]}/${REPO[1]}/contents/assets/models`)).json()).map(f => f.name); } catch (e) {}
const find = p => { const f = names.find(n => n.toLowerCase().startsWith(p) && n.toLowerCase().endsWith('.glb')); return A + 'models/' + (f || p + '.glb'); };
const load = p => gl.loadAsync(find(p)).then(o => o.scene).catch(() => null);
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
let cur = 4;
for (const p of ['backrooms_door_wall', 'office_template', 'poolroom_room', 'pool_rooms_stairs', 'backrooms_wallpapers']) load(p).then(o => {
  if (!o) return;
  const w = fit(o, 3.2), s = w.userData.size;
  w.position.set(cur + s.x / 2, 0, GH * C + 8 + s.z / 2); cur += s.x + 8; scene.add(w); w.updateMatrixWorld(true);
  w.traverse(m => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true; [].concat(m.material).forEach(q => q.side = THREE.DoubleSide);
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    if (sz.y > 1.5 && Math.min(sz.x, sz.z) < 2.5 && Math.max(sz.x, sz.z) < 40) boxes.push(b);
  });
  for (let x = 2; x < s.x; x += 8) for (let z = 2; z < s.z; z += 8) fx.push(new THREE.Vector3(w.position.x - s.x / 2 + x, 2.7, w.position.z - s.z / 2 + z));
});
load('light').then(o => {
  if (!o) return; const w = fit(o, 0, 1.2), hh = w.userData.size.y; shade(w);
  base.forEach((p, i) => { if (i % 2) return; const c = w.clone(); c.position.set(p.x, H - hh, p.z); scene.add(c); });
});
load('trashcan').then(o => {
  if (!o) return; const w = fit(o, .75); shade(w);
  for (let k = 0; k < 18; k++) {
    let x, y; do { x = 1 + Math.floor(rnd() * (GW - 2)); y = 1 + Math.floor(rnd() * (GH - 2)); } while (g[y][x]);
    const c = w.clone(); c.position.set((x + .5) * C + (rnd() - .5) * 1.6, 0, (y + .5) * C + (rnd() - .5) * 1.6); c.rotation.y = rnd() * 6.28; scene.add(c);
  }
});

/* ---------- decals ---------- */
const TL = new THREE.TextureLoader();
[['backroomcrack', 1.8, 16], ['backroomsarrow', 1.1, 8]].forEach(([n, sz, cnt]) => TL.load(A + 'decals/' + n + '.png', t => {
  t.colorSpace = THREE.SRGBColorSpace;
  for (let k = 0; k < cnt; k++) for (let tries = 0; tries < 80; tries++) {
    const x = 1 + Math.floor(rnd() * (GW - 2)), y = 1 + Math.floor(rnd() * (GH - 2));
    if (!g[y][x]) continue;
    const d = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => !g[y + b][x + a]); if (!d.length) continue;
    const [a, b] = d[Math.floor(rnd() * d.length)];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), new THREE.MeshStandardMaterial({map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1}));
    m.position.set((x + .5) * C + a * (C / 2 + .015), sz > 1.5 ? 1.6 : 1.4, (y + .5) * C + b * (C / 2 + .015)); m.rotation.y = Math.atan2(a, b);
    scene.add(m); break;
  }
}, undefined, () => {}));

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
sound('flashlight', 0, .6); sound('distant_doorbang', 0, .35);
const unlock = () => { lis.context.resume(); if (started) return; started = 1; Object.values(snd).forEach(o => o.loop && o.s.play()); };
const once = n => { const o = snd[n]; if (o) { if (o.s.isPlaying) o.s.stop(); o.s.play(); } };
const bang = () => { if (started) once('distant_doorbang'); setTimeout(bang, 25000 + rnd() * 45000); }; setTimeout(bang, 20000);

/* ---------- player ---------- */
const keys = {}, hint = document.getElementById('hint'), bar = document.getElementById('st'), cv = renderer.domElement;
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code == 'KeyF' && !e.repeat) { fl = 1 - fl; once('flashlight'); } });
addEventListener('keyup', e => keys[e.code] = 0);
let locked = 0, yaw = -Math.PI / 2, pit = 0, ty = yaw, tp = 0;
cv.addEventListener('click', () => { cv.requestPointerLock && cv.requestPointerLock(); unlock(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === cv; hint.style.display = locked ? 'none' : ''; });
addEventListener('mousemove', e => { if (!locked) return; ty -= e.movementX * .0011; tp = Math.max(-1.3, Math.min(1.3, tp - e.movementY * .0011)); });
const R = .3;
const hit = (x, z) => {
  for (let j = Math.floor((z - R) / C); j <= Math.floor((z + R) / C); j++) for (let i = Math.floor((x - R) / C); i <= Math.floor((x + R) / C); i++)
    if (i >= 0 && j >= 0 && i < GW && j < GH && g[j][i]) return 1;
  return boxes.some(b => x + R > b.min.x && x - R < b.max.x && z + R > b.min.z && z - R < b.max.z);
};
let px = 1.5 * C, pz = 1.5 * C, vx = 0, vz = 0, bt = 0, stam = 1, tired = 0;
const clk = new THREE.Clock(), lerp = THREE.MathUtils.lerp;
(function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clk.getDelta(), .05), T = clk.elapsedTime, k9 = 1 - Math.exp(-dt * 9);
  yaw += (ty - yaw) * k9; pit += (tp - pit) * k9;
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0), r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const mv = f || r ? 1 : 0, l = Math.hypot(f, r) || 1;
  const spr = mv && (keys.ShiftLeft || keys.ShiftRight) && !tired && stam > 0 ? 1 : 0;
  if (spr) { stam -= dt * .2; if (stam <= 0) { stam = 0; tired = 1; } } else { stam = Math.min(1, stam + dt * .1); if (tired && stam > .3) tired = 0; }
  const sp = spr ? 4.6 : 2.1, kv = 1 - Math.exp(-dt * 6);
  vx = lerp(vx, mv * (-Math.sin(yaw) * f + Math.cos(yaw) * r) / l * sp, kv); vz = lerp(vz, mv * (-Math.cos(yaw) * f - Math.sin(yaw) * r) / l * sp, kv);
  const nx = px + vx * dt; if (!hit(nx, pz)) px = nx;
  const nz = pz + vz * dt; if (!hit(px, nz)) pz = nz;
  const speed = Math.hypot(vx, vz), ma = Math.min(1, speed / 2.1);
  bt += dt * (spr ? 11 : 7) * ma;
  const bob = Math.sin(bt) * (spr ? .075 : .04) * ma + Math.sin(T * 1.3) * .008;
  camera.position.set(px, 1.65 + bob, pz);
  camera.rotation.set(pit + Math.sin(T * .8) * .003, yaw, Math.cos(bt * .5) * .006 * ma);
  camera.fov = lerp(camera.fov, spr ? 80 : 70, k9); camera.updateProjectionMatrix();
  bar.style.width = stam * 100 + '%';

  const water_ = px > PR.x0 * C && px < (PR.x0 + PR.w) * C && pz > PR.y0 * C && pz < (PR.y0 + PR.h) * C;
  const want = {walking_ground: !water_ && !spr ? .8 * ma : 0, sprinting: !water_ && spr ? .9 : 0, walking_onwater: water_ ? (spr ? 1 : .8) * ma : 0, breathing: spr ? .8 : stam < .35 ? .45 : 0, rain_ambience: water_ ? .35 : .18};
  for (const n in want) if (snd[n]) snd[n].s.setVolume(lerp(snd[n].s.getVolume(), want[n], 1 - Math.exp(-dt * 5)));

  sl.intensity = fl ? 60 * (Math.random() < .004 ? .2 : 1) : 0;
  const near = fx.slice().sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position));
  pl.forEach((p, i) => { if (near[i]) p.position.copy(near[i]).y -= .3; });
  GR.uniforms.t.value = T % 10;
  composer.render();
})();
