/* ============================================================
   Particle shapes for the journey.

   Every shape is built from scratch out of simple pieces
   (ellipsoid surfaces, tubes along curves, straight segments) and
   returns N positions plus N colours. The same particle index is
   reused across shapes, so a morph is particle i travelling from
   its spot in one shape to its spot in the next.

   A seeded random number generator keeps every shape identical on
   every visit, which keeps the morphs repeatable.
   ============================================================ */

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* Palette. Kept close to the site: warm amber, cool steel blue, and
   a few muted biological tones. Additive blending brightens dense
   areas, so these are pitched lower than they would be as flat UI. */
const C = {
  amber:  hex('#e3a857'),
  amber2: hex('#f3cf93'),
  steel:  hex('#6f8fbc'),
  ice:    hex('#a9c2e6'),
  teal:   hex('#5fbfa8'),
  rose:   hex('#d4837c'),
  gold:   hex('#e6c56a'),
  lilac:  hex('#9d8fd8'),
  cream:  hex('#efe4cf'),
  ginger: hex('#c97d45'),
  rust:   hex('#a5582f'),
  bone:   hex('#eadcc0'),
  dim:    hex('#3d4a5c'),
  green:  hex('#79c38f'),
  smoke:  hex('#8fa6c8')
};

function mixc(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/* Shared sampling helpers. Each takes the generator so the result
   is deterministic. */
function unit(r) {
  const z = r() * 2 - 1;
  const t = r() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(t), z, s * Math.sin(t)];
}
function gauss(r) {
  return (r() + r() + r() - 1.5) / 1.5;
}
function ellipsoid(r, c, rad, fuzz) {
  const u = unit(r);
  const f = 1 + (fuzz || 0) * r();
  return [c[0] + u[0] * rad[0] * f, c[1] + u[1] * rad[1] * f, c[2] + u[2] * rad[2] * f];
}
function ellipsoidFill(r, c, rad) {
  const u = unit(r);
  const k = Math.cbrt(r());
  return [c[0] + u[0] * rad[0] * k, c[1] + u[1] * rad[1] * k, c[2] + u[2] * rad[2] * k];
}
function lerp3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function bez(a, b, c, t) {
  const u = 1 - t;
  return [
    u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
    u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
    u * u * a[2] + 2 * u * t * b[2] + t * t * c[2]
  ];
}
function jitter(r, p, s) {
  const u = unit(r);
  const k = s * Math.sqrt(r());
  return [p[0] + u[0] * k, p[1] + u[1] * k, p[2] + u[2] * k];
}

/* Parts are { w: weight, f: (r) => [position, colour] }. Particles
   are shared out in proportion to weight, then shuffled so a morph
   swirls rather than peeling apart part by part. */
function build(N, seed, parts) {
  const r = rng(seed);
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  /* Part id per particle, so the shader knows which particles are a
     leg, a wing or a flagellum and can move them. A part function may
     return its own id as a third value; otherwise it is the part's
     index in the list. */
  const part = new Float32Array(N);
  const total = parts.reduce((s, p) => s + p.w, 0);
  let i = 0;
  parts.forEach((pt, k) => {
    const n = k === parts.length - 1 ? N - i : Math.round(N * pt.w / total);
    for (let j = 0; j < n && i < N; j++, i++) {
      const out = pt.f(r, j / Math.max(1, n - 1));
      pos[i * 3] = out[0][0]; pos[i * 3 + 1] = out[0][1]; pos[i * 3 + 2] = out[0][2];
      col[i * 3] = out[1][0]; col[i * 3 + 1] = out[1][1]; col[i * 3 + 2] = out[1][2];
      part[i] = out.length > 2 ? out[2] : k;
    }
  });
  const s = rng(seed * 7 + 3);
  for (let a = N - 1; a > 0; a--) {
    const b = Math.floor(s() * (a + 1));
    for (let q = 0; q < 3; q++) {
      let t = pos[a * 3 + q]; pos[a * 3 + q] = pos[b * 3 + q]; pos[b * 3 + q] = t;
      t = col[a * 3 + q]; col[a * 3 + q] = col[b * 3 + q]; col[b * 3 + q] = t;
    }
    const t = part[a]; part[a] = part[b]; part[b] = t;
  }
  return { pos, col, part, fit: [0, 0, 0, 1] };
}

/* Centre a shape and scale it so its furthest particle sits at
   `radius`. Keeps every shape the same visual size on screen. */
function fit(shape, radius) {
  const p = shape.pos;
  const n = p.length / 3;
  let cx = 0, cy = 0, cz = 0;
  let minx = Infinity, miny = Infinity, minz = Infinity;
  let maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
    if (z < minz) minz = z; if (z > maxz) maxz = z;
  }
  cx = (minx + maxx) / 2; cy = (miny + maxy) / 2; cz = (minz + maxz) / 2;
  let far = 0;
  for (let i = 0; i < n; i++) {
    const dx = p[i * 3] - cx, dy = p[i * 3 + 1] - cy, dz = p[i * 3 + 2] - cz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > far) far = d;
  }
  const k = radius / (far || 1);
  /* Kept so the shader can map a particle back to the coordinates the
     shape was designed in, where hips, hinges and pivots are known. */
  shape.fit = [cx, cy, cz, k];
  for (let i = 0; i < n; i++) {
    p[i * 3] = (p[i * 3] - cx) * k;
    p[i * 3 + 1] = (p[i * 3 + 1] - cy) * k;
    p[i * 3 + 2] = (p[i * 3 + 2] - cz) * k;
  }
  return shape;
}

/* ---------- DNA: two backbones and coloured base pairs ---------- */
function dna(N) {
  const H = 7, R = 1.05, TURNS = 2.6, RUNGS = 30;
  const GROOVE = Math.PI * 0.78; /* unequal major and minor grooves */
  const bases = [[C.teal, C.rose], [C.gold, C.lilac], [C.rose, C.teal], [C.lilac, C.gold]];
  return build(N, 11, [
    { w: 58, f: (r) => {
      const t = r();
      const s = r() < 0.5 ? 0 : 1;
      const a = t * TURNS * Math.PI * 2 + s * GROOVE;
      const p = jitter(r, [R * Math.cos(a), t * H - H / 2, R * Math.sin(a)], 0.09);
      return [p, s ? C.steel : C.amber];
    } },
    { w: 42, f: (r) => {
      const k = Math.floor(r() * RUNGS);
      const t = (k + 0.5) / RUNGS;
      const a = t * TURNS * Math.PI * 2;
      const A = [R * Math.cos(a), t * H - H / 2, R * Math.sin(a)];
      const B = [R * Math.cos(a + GROOVE), t * H - H / 2, R * Math.sin(a + GROOVE)];
      const u = r();
      const pair = bases[k % 4];
      return [jitter(r, lerp3(A, B, u), 0.045), u < 0.5 ? pair[0] : pair[1]];
    } }
  ]);
}

/* ---------- Cell: membrane, nucleus, nucleolus, mitochondria ---------- */
function cell(N) {
  const mito = [];
  const m = rng(5);
  for (let i = 0; i < 9; i++) {
    const u = unit(m);
    const d = 1.15 + m() * 0.6;
    mito.push({ c: [u[0] * d, u[1] * d * 0.8, u[2] * d], rad: [0.32, 0.12, 0.12] });
  }
  return build(N, 21, [
    { w: 44, f: (r) => {
      const u = unit(r);
      const wob = 1 + 0.06 * Math.sin(u[0] * 5 + u[1] * 3) ;
      return [[u[0] * 2.3 * wob, u[1] * 2.0 * wob, u[2] * 2.2 * wob], mixc(C.steel, C.ice, r() * 0.5)];
    } },
    { w: 22, f: (r) => [ellipsoid(r, [0.25, 0.1, 0], [0.78, 0.7, 0.74], 0.05), C.amber] },
    { w: 6, f: (r) => [ellipsoidFill(r, [0.38, 0.2, 0.1], [0.25, 0.22, 0.22]), C.amber2] },
    { w: 16, f: (r) => {
      const o = mito[Math.floor(r() * mito.length)];
      return [ellipsoid(r, o.c, o.rad, 0.1), C.rose];
    } },
    { w: 12, f: (r) => [ellipsoidFill(r, [0, 0, 0], [2.0, 1.7, 1.9]), C.dim] }
  ]);
}

/* ---------- Virus: capsid with spike proteins ---------- */
function virus(N) {
  const spikes = [];
  const S = 46;
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < S; i++) {
    const y = 1 - (i / (S - 1)) * 2;
    const rr = Math.sqrt(1 - y * y);
    spikes.push([Math.cos(g * i) * rr, y, Math.sin(g * i) * rr]);
  }
  return build(N, 31, [
    { w: 52, f: (r) => [ellipsoid(r, [0, 0, 0], [1.55, 1.55, 1.55], 0.04), mixc(C.steel, C.ice, r() * 0.4)] },
    { w: 22, f: (r) => {
      const d = spikes[Math.floor(r() * S)];
      const t = 1.55 + r() * 0.6;
      return [jitter(r, [d[0] * t, d[1] * t, d[2] * t], 0.05), C.rose];
    } },
    { w: 20, f: (r) => {
      const d = spikes[Math.floor(r() * S)];
      return [jitter(r, [d[0] * 2.25, d[1] * 2.25, d[2] * 2.25], 0.2), C.amber];
    } },
    { w: 6, f: (r) => {
      const t = r() * 40;
      return [jitter(r, [Math.sin(t) * 0.8 * Math.cos(t * 0.3), Math.cos(t * 0.7) * 0.8, Math.sin(t * 1.3) * 0.7], 0.06), C.gold];
    } }
  ]);
}

/* ---------- Milk: a falling drop over a splash crown ---------- */
function milk(N) {
  return build(N, 41, [
    { w: 48, f: (r) => {
      /* Teardrop profile, accept-reject so density follows area. */
      let t, rad;
      do { t = r() * Math.PI; rad = Math.sin(t) * Math.pow(Math.sin(t / 2), 1.4); } while (r() > rad / 0.8);
      const a = r() * Math.PI * 2;
      return [[rad * 1.15 * Math.cos(a), Math.cos(t) * 1.5 + 1.2, rad * 1.15 * Math.sin(a)], mixc(C.cream, C.ice, r() * 0.25)];
    } },
    { w: 22, f: (r) => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 2.4;
      return [[Math.cos(a) * d, -1.55 + gauss(r) * 0.03, Math.sin(a) * d * 0.9], mixc(C.cream, C.dim, d / 3)];
    } },
    { w: 22, f: (r) => {
      /* Crown: a ring wall with spikes that end in beads. */
      const k = Math.floor(r() * 16);
      const a = (k / 16) * Math.PI * 2 + gauss(r) * 0.06;
      const h = r();
      const lean = 1.25 + h * 0.35;
      return [jitter(r, [Math.cos(a) * lean, -1.55 + h * 1.0, Math.sin(a) * lean * 0.9], 0.05), C.cream];
    } },
    { w: 8, f: (r) => {
      const k = Math.floor(r() * 16);
      const a = (k / 16) * Math.PI * 2;
      return [ellipsoidFill(r, [Math.cos(a) * 1.62, -0.42, Math.sin(a) * 1.46], [0.09, 0.09, 0.09]), C.amber2];
    } }
  ]);
}

/* ---------- Protein: a folded chain coloured from N to C terminus ---------- */
function protein(N) {
  const g = rng(51);
  const path = [];
  let p = [0, 0, 0];
  let d = [1, 0, 0];
  const STEPS = 520;
  let helixLeft = 0, phase = 0;
  for (let i = 0; i < STEPS; i++) {
    /* Wander, but steer back towards the middle so it stays globular. */
    const n = unit(g);
    const len = Math.hypot(p[0], p[1], p[2]);
    const pull = len > 1.6 ? 0.35 : 0.05;
    d = [d[0] + n[0] * 0.35 - p[0] * pull, d[1] + n[1] * 0.35 - p[1] * pull, d[2] + n[2] * 0.35 - p[2] * pull];
    const dl = Math.hypot(d[0], d[1], d[2]);
    d = [d[0] / dl, d[1] / dl, d[2] / dl];
    if (helixLeft <= 0 && g() < 0.03) helixLeft = 40 + Math.floor(g() * 30);
    let step = 0.055, off = [0, 0, 0];
    if (helixLeft > 0) {
      helixLeft--;
      phase += 0.62;
      step = 0.02;
      /* Coil around the direction of travel: an alpha helix. */
      const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const e1 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
      const l1 = Math.hypot(e1[0], e1[1], e1[2]);
      const u1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
      const u2 = [d[1] * u1[2] - d[2] * u1[1], d[2] * u1[0] - d[0] * u1[2], d[0] * u1[1] - d[1] * u1[0]];
      off = [(u1[0] * Math.cos(phase) + u2[0] * Math.sin(phase)) * 0.22,
             (u1[1] * Math.cos(phase) + u2[1] * Math.sin(phase)) * 0.22,
             (u1[2] * Math.cos(phase) + u2[2] * Math.sin(phase)) * 0.22];
    }
    p = [p[0] + d[0] * step, p[1] + d[1] * step, p[2] + d[2] * step];
    path.push([p[0] + off[0], p[1] + off[1], p[2] + off[2]]);
  }
  const ramp = [C.steel, C.teal, C.gold, C.amber, C.rose];
  return build(N, 52, [
    { w: 88, f: (r) => {
      const t = r();
      const f = t * (path.length - 1);
      const i = Math.floor(f);
      const q = lerp3(path[i], path[Math.min(i + 1, path.length - 1)], f - i);
      const seg = t * (ramp.length - 1);
      const k = Math.floor(seg);
      return [jitter(r, q, 0.07), mixc(ramp[k], ramp[Math.min(k + 1, ramp.length - 1)], seg - k)];
    } },
    { w: 12, f: (r) => {
      const q = path[Math.floor(r() * path.length)];
      return [jitter(r, q, 0.35), C.dim];
    } }
  ]);
}

/* ---------- Bacterium: a rod cell with flagella ---------- */
function bacterium(N) {
  const L = 1.5, R = 0.62;
  const flag = [];
  const g = rng(61);
  /* A polar tuft: flagella leave one end and trail behind as
     corkscrews, which reads as swimming rather than as legs. */
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + g() * 0.6;
    flag.push({ a, spread: 0.25 + g() * 0.2, len: 2.6 + g() * 0.8, ph: g() * 6 });
  }
  return build(N, 62, [
    { w: 62, f: (r) => {
      /* Capsule: a cylinder with hemispherical caps. */
      const cylArea = 2 * Math.PI * R * 2 * L, capArea = 4 * Math.PI * R * R;
      if (r() < cylArea / (cylArea + capArea)) {
        const a = r() * Math.PI * 2;
        return [[(r() * 2 - 1) * L, R * Math.cos(a), R * Math.sin(a)], mixc(C.teal, C.green, r() * 0.5)];
      }
      const u = unit(r);
      const x = u[0] < 0 ? -L + u[0] * R : L + u[0] * R;
      return [[x, u[1] * R, u[2] * R], mixc(C.teal, C.green, r() * 0.5)];
    } },
    { w: 10, f: (r) => [ellipsoidFill(r, [0, 0, 0], [L * 0.8, R * 0.5, R * 0.5]), C.gold] },
    { w: 28, f: (r) => {
      const f = flag[Math.floor(r() * flag.length)];
      const t = r();
      const s = t * f.len;
      const ca = Math.cos(f.a), sa = Math.sin(f.a);
      const off = R * 0.4 + s * f.spread;
      const amp = 0.05 + 0.2 * t;
      const x = -L - R * 0.85 - s;
      const y = ca * off + Math.sin(s * 5 + f.ph) * amp;
      const z = sa * off + Math.cos(s * 5 + f.ph) * amp;
      return [jitter(r, [x, y, z], 0.025), mixc(C.amber, C.dim, t * 0.6)];
    } }
  ]);
}

/* ---------- Tree of life: a branching 3D phylogeny ---------- */
function tree(N) {
  const segs = [];
  const tips = [];
  const g = rng(71);
  function grow(p, d, len, depth) {
    const e = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
    segs.push({ a: p, b: e, len, depth });
    if (depth >= 6) { tips.push(e); return; }
    /* Two children per node, pushed apart on opposite sides so the
       crown spreads wide like a phylogeny rather than a poplar. */
    const n = unit(g);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      let nd = [d[0] + n[0] * 1.1 * s, d[1] * 0.7 + 0.18, d[2] + n[2] * 1.1 * s];
      const l = Math.hypot(nd[0], nd[1], nd[2]);
      nd = [nd[0] / l, nd[1] / l, nd[2] / l];
      grow(e, nd, len * (0.8 + g() * 0.1), depth + 1);
    }
  }
  grow([0, -2.4, 0], [0, 1, 0], 0.85, 0);
  const total = segs.reduce((s, q) => s + q.len, 0);
  return build(N, 72, [
    { w: 78, f: (r) => {
      let pick = r() * total, s = segs[0];
      for (let i = 0; i < segs.length; i++) { pick -= segs[i].len; if (pick <= 0) { s = segs[i]; break; } }
      const w = 0.07 * (1 - s.depth / 8);
      return [jitter(r, lerp3(s.a, s.b, r()), w), mixc(C.steel, C.ice, s.depth / 6)];
    } },
    { w: 22, f: (r) => [jitter(r, tips[Math.floor(r() * tips.length)], 0.08), mixc(C.amber, C.amber2, r())] }
  ]);
}

/* ---------- Highland cow, facing right ---------- */
function cow(N) {
  const fur = (r) => mixc(C.ginger, C.rust, r() * 0.7);
  const legs = [[0.95, 0.32], [0.95, -0.32], [-1.0, 0.32], [-1.0, -0.32]];
  return build(N, 81, [
    /* Shaggy body: surface pushed out by a random fringe. */
    { w: 36, f: (r) => {
      const p = ellipsoid(r, [0, 0, 0], [1.5, 0.74, 0.66], 0.16);
      p[1] -= Math.max(0, -p[1] - 0.5) * 0.4 * r(); /* hair hanging under the belly */
      return [p, fur(r)];
    } },
    { w: 6, f: (r) => [ellipsoid(r, [1.3, 0.12, 0], [0.5, 0.5, 0.44], 0.14), fur(r)] },
    { w: 10, f: (r) => [ellipsoid(r, [1.95, 0.12, 0], [0.5, 0.42, 0.36], 0.08), fur(r)] },
    { w: 3, f: (r) => [ellipsoid(r, [2.3, -0.02, 0], [0.2, 0.2, 0.24], 0.04), C.rust] },
    /* The fringe over the eyes that makes it a Highland. */
    { w: 5, f: (r) => {
      const z = (r() * 2 - 1) * 0.3;
      const x = 2.0 + r() * 0.25;
      const top = 0.5 - Math.abs(z) * 0.3;
      return [jitter(r, [x, top - r() * 0.38, z], 0.03), mixc(C.ginger, C.amber2, 0.3)];
    } },
    /* Long horns: out sideways, then up and forward. */
    { w: 6, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      const t = r();
      const p = bez([1.9, 0.42, s * 0.22], [1.78, 0.45, s * 1.05], [2.15, 0.98, s * 1.18], t);
      return [jitter(r, p, 0.075 * (1 - t * 0.7)), mixc(C.bone, C.cream, t)];
    } },
    { w: 2, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      return [ellipsoid(r, [1.8, 0.32, s * 0.46], [0.08, 0.06, 0.17], 0.05), C.ginger];
    } },
    { w: 18, f: (r) => {
      const li = Math.floor(r() * 4);
      const L = legs[li];
      const t = r();
      const w = 0.15 - t * 0.04;
      const p = jitter(r, [L[0] + gauss(r) * 0.02, -0.45 - t * 1.1, L[1]], w);
      return [p, t > 0.92 ? C.dim : fur(r), 20 + li];
    } },
    { w: 3, f: (r) => {
      const t = r();
      const p = bez([-1.5, 0.35, 0], [-1.72, 0.1, 0], [-1.62, -0.85, 0], t);
      return [jitter(r, p, t > 0.85 ? 0.12 : 0.04), C.rust, 30];
    } },
    /* A little ground under the hooves. */
    { w: 13, f: (r) => {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 2.6;
      return [[Math.cos(a) * d * 1.1, -1.6, Math.sin(a) * d * 0.6], mixc(C.green, C.dim, 0.55 + r() * 0.4), 40];
    } }
  ]);
}

/* ---------- Pangenome graph: haplotypes that share, split and rejoin ---------- */
function pangenome(N) {
  const PATHS = 6;
  const bubbles = [-2.6, -1.4, -0.3, 0.9, 2.1];
  const hues = [C.amber, C.steel, C.teal, C.rose, C.lilac, C.gold];
  function at(x, k) {
    /* Gentle twist along the whole graph so it reads in 3D. */
    let y = Math.sin(x * 0.9) * 0.35, z = Math.cos(x * 0.6) * 0.3;
    for (let b = 0; b < bubbles.length; b++) {
      const d = (x - bubbles[b]) / 0.42;
      if (Math.abs(d) < 1) {
        /* Inside a bubble each haplotype takes its own arc. */
        const lift = Math.cos(d * Math.PI / 2);
        const ang = (k / PATHS) * Math.PI * 2 + b;
        const amp = (k % 3 === b % 3) ? 0 : 0.55; /* some follow the reference */
        y += Math.sin(ang) * amp * lift;
        z += Math.cos(ang) * amp * lift;
      }
    }
    return [x, y, z];
  }
  return build(N, 91, [
    { w: 80, f: (r) => {
      const k = Math.floor(r() * PATHS);
      const x = r() * 6.4 - 3.2;
      return [jitter(r, at(x, k), 0.035), hues[k], k];
    } },
    { w: 20, f: (r) => {
      /* Nodes: bright beads where paths meet. */
      const n = Math.floor(r() * 22);
      const x = -3.2 + (n / 21) * 6.4;
      return [jitter(r, at(x, 0), 0.09), C.cream, 10];
    } }
  ]);
}

/* ---------- Black soldier fly, three-quarter view ---------- */
function fly(N) {
  const body = (r) => mixc(C.steel, C.dim, r() * 0.6);
  const legRoots = [0.75, 0.5, 0.25];
  return build(N, 101, [
    { w: 8, f: (r) => [ellipsoid(r, [1.25, 0.02, 0], [0.26, 0.3, 0.34], 0.04), body(r)] },
    /* Big compound eyes. */
    { w: 9, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      return [ellipsoid(r, [1.3, 0.06, s * 0.24], [0.2, 0.26, 0.16], 0.03), mixc(C.teal, C.green, r())];
    } },
    /* Long antennae, a soldier fly trait. */
    { w: 3, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      const t = r();
      return [jitter(r, bez([1.48, 0.18, s * 0.06], [1.8, 0.4, s * 0.12], [2.15, 0.42, s * 0.24], t), 0.025), C.ice];
    } },
    { w: 14, f: (r) => [ellipsoid(r, [0.55, 0.02, 0], [0.5, 0.38, 0.38], 0.05), body(r)] },
    /* Long flattened abdomen with the pale "window" near the waist. */
    { w: 20, f: (r) => {
      const p = ellipsoid(r, [-0.85, -0.02, 0], [1.0, 0.2, 0.42], 0.04);
      const win = p[0] > -0.35 && p[0] < -0.05;
      return [p, win ? C.cream : body(r)];
    } },
    /* Wings, held out and slightly raised, with smoky veins. */
    { w: 30, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      let u, v;
      do { u = r() * 2 - 1; v = r() * 2 - 1; } while (u * u + v * v > 1);
      /* Short broad wings swept back over the abdomen, as a soldier
         fly holds them, not long thin mosquito wings. */
      const along = (u + 1) / 2 * 1.55;
      const across = v * 0.48;
      const ang = 0.32;
      const x = 0.55 - along * Math.cos(ang) + across * Math.sin(ang) * 0.4;
      const z = s * (0.25 + along * Math.sin(ang) + across * 0.25);
      const y = 0.3 + along * 0.18;
      const vein = Math.abs(Math.sin(v * 7)) < 0.18;
      return [[x, y, z], vein ? C.ice : mixc(C.smoke, C.dim, 0.55)];
    } },
    /* Six legs, two segments each, pale feet. */
    { w: 16, f: (r) => {
      const s = r() < 0.5 ? -1 : 1;
      const x0 = legRoots[Math.floor(r() * 3)];
      const root = [x0, -0.25, s * 0.15];
      const knee = [x0 + (x0 - 0.5) * 0.7, -0.42, s * 0.58];
      const foot = [x0 + (x0 - 0.5) * 1.1, -0.82, s * 0.66];
      const t = r();
      const p = t < 0.5 ? lerp3(root, knee, t * 2) : lerp3(knee, foot, (t - 0.5) * 2);
      return [jitter(r, p, 0.03), t > 0.8 ? C.cream : body(r)];
    } }
  ]);
}

/* ---------- Dust: a quiet field for the reading sections ---------- */
function dust(N) {
  return build(N, 111, [
    { w: 1, f: (r) => {
      const u = unit(r);
      const d = 2.5 + r() * 5;
      return [[u[0] * d * 1.4, u[1] * d * 0.8, u[2] * d - 2], mixc(C.dim, C.steel, r() * 0.35)];
    } }
  ]);
}

export function makeShapes(N) {
  return {
    dna:       fit(dna(N), 2.9),
    cell:      fit(cell(N), 2.5),
    virus:     fit(virus(N), 2.4),
    milk:      fit(milk(N), 2.5),
    protein:   fit(protein(N), 2.5),
    bacterium: fit(bacterium(N), 2.7),
    tree:      fit(tree(N), 2.7),
    cow:       fit(cow(N), 2.9),
    pangenome: fit(pangenome(N), 3.0),
    fly:       fit(fly(N), 2.8),
    dust:      dust(N)
  };
}
