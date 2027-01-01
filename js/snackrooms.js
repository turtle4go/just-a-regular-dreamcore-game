// Snackrooms: a bright dining area through a doorway in a section's north wall
const areas = [], bars = [], fridges = [];
let loaded = 0, hush = 0, next = 10, glass = 20;

export function planSnack(L, rnd) {
  if (rnd() >= .9) return null;
  const s0 = 4 + Math.floor(rnd() * 22), door = (s0 + 7) | 1;
  L[0][door] = 0;
  return {s0, door};
}

export function buildSnack(c, base, {s0, door}) {
  const {THREE, C, rnd, scene, boxes, load, fit, shade, put} = c;
  if (!loaded) {
    loaded = 1;
    c.sound('snackrooms_ambience_distant_talking_quiet', 1, 0); c.sound('fridge_humming', 1, 0);
    c.sound('glass_breaking_distant', 0, .35); c.sound('loud_crunch_eating', 0, .8);
  }
  const x0 = (base + s0) * C, W = 48, D = 36, x1 = x0 + W, cx = x0 + W / 2;
  areas.push({x0, x1, z0: -D});
  const box = (w, h, d, x, y, z, tex, rx, ry, solid) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c.mk('panel', rx, ry, .9));
    m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); c.skin(tex, m, rx, ry);
    if (solid) boxes.push(new THREE.Box3().setFromObject(m));
  };
  const wall = (w, d, x, z, tex = 'concrete_wall_texture') => box(w, 3, d, x, 1.5, z, tex, Math.max(w, d) / 3, 1, true);
  box(W, .1, D, cx, -.05, -D / 2, 'wooden_floor_texture', 16, 12);
  box(W, .1, D, cx, 3.05, -D / 2, 'concrete_wall_texture', 16, 12);
  wall(.3, D, x0, -D / 2); wall(.3, D, x1, -D / 2); wall(W, .3, cx, -D);
  const dl = door * C, dr = dl + C;
  wall(dl - x0, .1, (x0 + dl) / 2, -.06); wall(x1 - dr, .1, (dr + x1) / 2, -.06);
  const lamps = [];
  for (let x = x0 + 6; x < x1; x += 9) for (let z = -5; z > -D; z -= 9) lamps.push(new THREE.Vector3(x, 2.92, z));
  c.fx.push(...lamps); c.mkPan(lamps, c.still);

  // models: list of [x, z, turn, y, tipped]
  const place = (name, h, mx, list, solid) => load(name).then(o => {
    if (!o) return;
    const w = fit(o, h, mx); shade(w);
    list.forEach(([x, z, r = 0, y = 0, tip = 0]) => {
      const m = w.clone(); m.position.set(x, tip ? .25 : y, z); m.rotation.set(0, r, tip * 1.57); scene.add(m);
      m.updateMatrixWorld(true);
      if (solid && !tip) boxes.push(new THREE.Box3().setFromObject(m));
    });
  });
  const free = (x, z) => !boxes.some(b => x > b.min.x - 1.4 && x < b.max.x + 1.4 && z > b.min.z - 1.4 && z < b.max.z + 1.4);

  const hasBar = rnd() < .5;
  [[8, -11, 1], [40, -11, 0], [8, -27, 0], [40, -27, 1], [24, -31, 1]].forEach(([dx, z, a]) => { if (rnd() < .8) wall(a ? 6 : .3, a ? .3 : 6, x0 + dx, z); });

  const tables = [], chairs = [];
  for (const dx of [5, 12, 36, 43]) for (const z of [-6, -15, -22, -31]) {
    const x = x0 + dx; if (!free(x, z)) continue;
    tables.push([x, z]);
    [[0, .8, Math.PI], [0, -.8, 0], [.8, 0, -1.57], [-.8, 0, 1.57]].slice(0, 1 + Math.floor(rnd() * 4))
      .forEach(([i, j, r]) => chairs.push([x + i, z + j, r]));
  }
  for (let k = 0; k < 6; k++) chairs.push([x0 + (rnd() < .5 ? 2 : 46) + rnd() - .5, -2 - rnd() * 32, rnd() * 6, 0, rnd() < .5 ? 1 : 0]);
  place('plastic_table_snackroom', .75, 0, tables, true);
  place('chair', .9, 0, chairs);

  place('bar_counter', 1, 0, [[x0 + 2, -18, 1.57], [x1 - 2, -18, -1.57]], true);
  if (rnd() < .7) place('microwave', .35, 0, [[x0 + 2, -18, 1.57, 1]]);
  const fz = -D + .7, fx_ = x0 + 14;
  fridges.push([fx_, fz]); place('fridge', 1.9, 0, [[fx_, fz]], true);
  place('water_cooler', 1.3, 0, [[x0 + .6, -8, 1.57]], true);

  const kick = (x, z, item, odds) => {
    let uses = 0, cd = 0;
    c.acts.push({act: 1, c: {position: {x, z}}, ready: () => uses < 3 && performance.now() >= cd,
      label: () => uses >= 3 ? 'Vending machine broken' : 'Kick the vending machine',
      go: () => { uses++; cd = performance.now() + 15000; c.ply('kick_vendingmachine', .8); if (rnd() < odds) put(item, x - 1, z, 1.2, 1); }});
  };
  place('vending_machine', 1.9, 0, [[x1 - .7, -7, -1.57]], true); kick(x1 - 1.2, -7, 'water', .3);
  place('chips_vending_machine', 1.9, 0, [[x1 - .7, -10, -1.57]], true); kick(x1 - 1.2, -10, 'chips', .3);
  place('trashcan', .75, 0, [[x1 - .6, -12.5], [x0 + .6, -23]], true);
  if (rnd() < .35) put('chips', x1 - 1.3, -12.8, 0);
  if (rnd() < .6) put('water', x0 + 3 + rnd() * 6, -3 - rnd() * 30, 0);
  if (rnd() < .25) put('milk', x0 + 36 + rnd() * 8, -3 - rnd() * 30, 0);

  const art = ['amazing_sunflower_picture', 'abstract_picture', 'landscape_oil_painting', 'beatiful_stairs_scenery_picture', 'warm_gradient_picture'];
  const spots = [[x0 + .18, -5, 1.57], [x0 + .18, -13, 1.57], [x0 + .18, -29, 1.57], [x1 - .18, -23, -1.57], [x1 - .18, -31, -1.57], [x0 + 6, -D + .18, 0], [x0 + 34, -D + .18, 0]];
  const tl = new THREE.TextureLoader();
  spots.forEach(([x, z, r]) => {
    if (rnd() < .3) return;
    tl.load('assets/decals/' + art[Math.floor(rnd() * 5)] + '.png', t => {
      t.colorSpace = THREE.SRGBColorSpace;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1), new THREE.MeshStandardMaterial({map: t}));
      p.position.set(x, 1.6, z); p.rotation.y = r; scene.add(p);
    });
  });

  if (!hasBar) return;
  const a = x0 + 17, b = x0 + 31, f = -10, k = -24, brick = 'level_three_walls_material';
  bars.push({x0: a, x1: b, z0: k, z1: f});
  wall(.3, f - k, a, (f + k) / 2, brick); wall(.3, f - k, b, (f + k) / 2, brick); wall(b - a, .3, cx, k, brick);
  wall(5.5, .3, a + 2.75, f, brick); wall(5.5, .3, b - 2.75, f, brick);
  place('bar_counter', 1.1, 0, [[cx - 1.6, k + 2.4], [cx + 1.6, k + 2.4]], true);
  place('wine_cabinet', 2.2, 0, [[cx - 3.5, k + .6], [cx + 3.5, k + .6]], true);
  place('wine_barrel', 1, 0, [[a + .9, k + .9], [b - .9, k + .9], [b - .9, k + 2.1], [a + .9, f - .9]], true);
  place('template_booths_and_tables_bar', 1.2, 0, [[a + 1.6, -16, 1.57], [b - 1.6, -16, -1.57]], true);
  place('bar_stool', .8, 0, [[cx - 2.2, k + 3.6], [cx - .8, k + 3.6], [cx + .8, k + 3.6], [cx + 2.3, k + 3.7, 0, 0, 1], [a + 1.6, f - 1.4, 1, 0, 1], [a + 2.3, f - 1, 3, 0, 1]]);
  place('wine_glass', .2, 0, [[cx - 2, k + 2.4, 0, 1.12], [cx - .9, k + 2.5, 0, 1.12], [cx + 1.3, k + 2.3, 0, 1.12], [a + 1.6, -16, 0, .85], [b - 1.6, -15.6, 0, .85]]);
  place('neon_bar_sign', 0, 1.8, [[cx, k + .25, 0, 2.15]]);
  place('antique_chandelier', 0, 1.3, [[cx - 3, -15, 0, 2], [cx + 3, -15, 0, 2]]);
  place('bar_lights', 0, 4, [[cx, f - .4, 0, 2.6], [cx, k + 3.6, 0, 2.6]]);
  if (rnd() < .45) put('water', a + 2 + rnd() * 10, -12 - rnd() * 8, 0);
}

export const inBar = (x, z) => bars.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);

export function snackTick(dt, x, z, snd, once) {
  const inside = areas.some(a => x > a.x0 && x < a.x1 && z < 0 && z > a.z0);
  const vol = (n, v) => snd[n] && snd[n].s.setVolume(v);
  next -= dt; hush -= dt;
  if (next <= 0) { next = 8 + Math.random() * 14; hush = 2 + Math.random() * 3; } // the talking suddenly stops
  vol('snackrooms_ambience_distant_talking_quiet', inside && hush <= 0 ? .25 : 0);
  const d = Math.min(99, ...fridges.map(([a, b]) => Math.hypot(a - x, b - z)));
  vol('fridge_humming', d < 5 ? .35 * (1 - d / 5) : 0);
  if (inBar(x, z) && (glass -= dt) <= 0) { glass = 30 + Math.random() * 45; once('glass_breaking_distant'); }
}
