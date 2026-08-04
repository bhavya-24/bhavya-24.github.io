/* Generates one minimal schematic per project, as SVG.
   Deterministic: seeded RNG so re-running produces identical files. */

const fs = require('fs');
const path = require('path');

const OUT = process.argv[2];
const W = 800, H = 450;

const DIM = '#38445a';
const MID = '#5f6f87';
const HI = '#aab6c6';
const ACC = '#e3a857';

function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n2 = (r) => (r() + r() + r() + r() - 2) / 2; // rough normal, -1..1

function wrap(body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="none">
<rect width="${W}" height="${H}" fill="#080c12"/>
${body}
</svg>\n`;
}

/* ---- 1. Volcano plot: differential expression ------------- */
function volcano() {
  const r = rng(7);
  const x0 = 90, x1 = 720, y0 = 370, y1 = 60;
  const sx = (v) => x0 + ((v + 7) / 14) * (x1 - x0);
  const sy = (v) => y0 - (v / 9) * (y0 - y1);
  let pts = '';
  const draw = (fc, p) => {
    if (p < 0.15 || Math.abs(fc) > 6.6) return;
    const sig = Math.abs(fc) > 2.1 && p > 3.4;
    pts += `<circle cx="${sx(fc).toFixed(1)}" cy="${sy(Math.min(p, 8.7)).toFixed(1)}" r="${sig ? 3.2 : 2.1}" fill="${sig ? ACC : MID}" opacity="${sig ? 0.95 : 0.36}"/>`;
  };
  // bulk: small fold change, low significance
  for (let i = 0; i < 230; i++) draw(n2(r) * 1.9, Math.abs(n2(r)) * 2.6);
  // the two wings that make it a volcano
  for (let i = 0; i < 46; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const fc = side * (2.15 + Math.abs(n2(r)) * 3.1);
    draw(fc, 3.5 + Math.abs(n2(r)) * 5.0 + Math.abs(fc) * 0.35);
  }
  return wrap(`
<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y0}" stroke="${DIM}" stroke-width="1"/>
<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" stroke="${DIM}" stroke-width="1"/>
<line x1="${sx(-2.1)}" y1="${y1}" x2="${sx(-2.1)}" y2="${y0}" stroke="${DIM}" stroke-width="1" stroke-dasharray="3 5"/>
<line x1="${sx(2.1)}" y1="${y1}" x2="${sx(2.1)}" y2="${y0}" stroke="${DIM}" stroke-width="1" stroke-dasharray="3 5"/>
<line x1="${x0}" y1="${sy(3.4)}" x2="${x1}" y2="${sy(3.4)}" stroke="${DIM}" stroke-width="1" stroke-dasharray="3 5"/>
${pts}`);
}

/* ---- 2. Cladogram: phylogeny ------------------------------ */
function tree() {
  const tips = 9, x0 = 120, xTip = 660, yTop = 70, yBot = 380;
  const gap = (yBot - yTop) / (tips - 1);
  const ty = (i) => yTop + i * gap;
  // fixed topology: nested joins, depth drives x
  const joins = [
    [0, 1, 0.72], [2, 3, 0.66], [4, 5, 0.74], [6, 7, 0.62]
  ];
  let s = '';
  const nodeY = {};
  tips && null;
  for (let i = 0; i < tips; i++) nodeY[i] = ty(i);

  function branch(x, ya, yb, xa, xb, acc) {
    const c = acc ? ACC : MID;
    const w = acc ? 1.7 : 1.2;
    return `<path d="M${xa} ${ya} H${x} V${yb} H${xb}" stroke="${c}" stroke-width="${w}" opacity="${acc ? 1 : 0.65}" stroke-linecap="square"/>`;
  }
  // draw tips
  for (let i = 0; i < tips; i++) {
    const acc = i === 4 || i === 5;
    s += `<line x1="${xTip}" y1="${ty(i)}" x2="${xTip + 22}" y2="${ty(i)}" stroke="${acc ? ACC : DIM}" stroke-width="${acc ? 1.7 : 1.1}"/>`;
    s += `<circle cx="${xTip + 30}" cy="${ty(i)}" r="${acc ? 3.4 : 2.4}" fill="${acc ? ACC : MID}" opacity="${acc ? 1 : 0.6}"/>`;
  }
  let y = {};
  joins.forEach(([a, b, d], k) => {
    const x = x0 + (xTip - x0) * d;
    const acc = k === 2;
    s += branch(x, ty(a), ty(b), xTip, xTip, acc);
    y['j' + k] = (ty(a) + ty(b)) / 2;
    s += `<line x1="${x}" y1="${y['j' + k]}" x2="${x}" y2="${y['j' + k]}" stroke="${MID}"/>`;
  });
  // deeper joins
  const xA = x0 + (xTip - x0) * 0.44;
  s += `<path d="M${xTip} ${y.j0} H${xA} V${y.j1} H${xTip}" stroke="${MID}" stroke-width="1.2" opacity="0.65"/>`;
  const yA = (y.j0 + y.j1) / 2;
  const xB = x0 + (xTip - x0) * 0.40;
  s += `<path d="M${xTip} ${y.j2} H${xB} V${ty(8)} H${xTip}" stroke="${MID}" stroke-width="1.2" opacity="0.65"/>`;
  const yB = (y.j2 + ty(8)) / 2;
  const xC = x0 + (xTip - x0) * 0.22;
  s += `<path d="M${xTip} ${yA} H${xC} V${yB} H${xTip}" stroke="${MID}" stroke-width="1.2" opacity="0.5"/>`;
  const yC = (yA + yB) / 2;
  s += `<path d="M${xTip} ${y.j3} H${xB} V${yC} H${xC}" stroke="${MID}" stroke-width="1.1" opacity="0.4"/>`;
  s += `<line x1="${x0 - 8}" y1="${yC}" x2="${xC}" y2="${yC}" stroke="${MID}" stroke-width="1.2" opacity="0.5"/>`;
  return wrap(s);
}

/* ---- 3. Assembly contiguity: fragmented vs contiguous ----- */
function contigs() {
  const r = rng(21);
  const x0 = 90, x1 = 710;
  const span = x1 - x0;
  let s = '';
  s += `<text x="${x0}" y="132" fill="${MID}" font-family="monospace" font-size="13" letter-spacing="2">A</text>`;
  s += `<text x="${x0}" y="268" fill="${ACC}" font-family="monospace" font-size="13" letter-spacing="2">B</text>`;

  // fragmented row
  let x = x0 + 26, i = 0;
  while (x < x1 - 6) {
    const w = 12 + r() * 46;
    if (x + w > x1) break;
    s += `<rect x="${x.toFixed(1)}" y="150" width="${w.toFixed(1)}" height="16" rx="1.5" fill="${MID}" opacity="${0.32 + r() * 0.3}"/>`;
    x += w + 5; i++;
  }
  // contiguous row
  const segs = [0.36, 0.27, 0.19, 0.12];
  x = x0 + 26;
  segs.forEach((f, k) => {
    const w = (span - 26) * f - 6;
    s += `<rect x="${x.toFixed(1)}" y="286" width="${w.toFixed(1)}" height="16" rx="1.5" fill="${ACC}" opacity="${0.9 - k * 0.14}"/>`;
    x += w + 6;
  });

  s += `<line x1="${x0}" y1="196" x2="${x1}" y2="196" stroke="${DIM}" stroke-width="1" stroke-dasharray="2 6"/>`;
  s += `<line x1="${x0}" y1="332" x2="${x1}" y2="332" stroke="${DIM}" stroke-width="1" stroke-dasharray="2 6"/>`;
  return wrap(s);
}

/* ---- 4. Dot plot: sequence alignment ---------------------- */
function dotplot() {
  const r = rng(5);
  const x0 = 210, y0 = 55, size = 330;
  let s = `<rect x="${x0}" y="${y0}" width="${size}" height="${size}" stroke="${DIM}" stroke-width="1"/>`;
  for (let i = 0; i <= 4; i++) {
    const t = x0 + (size / 4) * i, u = y0 + (size / 4) * i;
    s += `<line x1="${t}" y1="${y0}" x2="${t}" y2="${y0 + size}" stroke="${DIM}" stroke-width="0.6" opacity="0.5"/>`;
    s += `<line x1="${x0}" y1="${u}" x2="${x0 + size}" y2="${u}" stroke="${DIM}" stroke-width="0.6" opacity="0.5"/>`;
  }
  // noise
  for (let i = 0; i < 150; i++) {
    s += `<rect x="${(x0 + r() * size).toFixed(1)}" y="${(y0 + r() * size).toFixed(1)}" width="2" height="2" fill="${MID}" opacity="${0.18 + r() * 0.22}"/>`;
  }
  // main diagonal, broken into local alignments
  let t = 0;
  while (t < 1) {
    const len = 0.06 + r() * 0.15;
    const jitter = (r() - 0.5) * 0.03;
    for (let k = 0; k < len * 120; k++) {
      const u = t + (k / 120);
      if (u > 1) break;
      const px = x0 + u * size, py = y0 + (u + jitter) * size;
      if (py < y0 || py > y0 + size) continue;
      s += `<rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="2.4" height="2.4" fill="${ACC}" opacity="0.9"/>`;
    }
    t += len + 0.03 + r() * 0.05;
  }
  return wrap(s);
}

/* ---- 5. Three sources converging into one ----------------- */
function schema() {
  const cx = 560, cy = 225;
  const srcs = [[190, 110], [150, 225], [190, 340]];
  let s = '';
  srcs.forEach(([sx, sy], i) => {
    // small cluster of records
    for (let k = 0; k < 3; k++) {
      s += `<rect x="${sx - 44}" y="${sy - 22 + k * 15}" width="88" height="11" rx="1.5" fill="${MID}" opacity="${0.5 - k * 0.11}"/>`;
    }
    const mx = (sx + cx) / 2;
    s += `<path d="M${sx + 50} ${sy} C ${mx} ${sy}, ${mx} ${cy}, ${cx - 46} ${cy}" stroke="${MID}" stroke-width="1.1" opacity="0.55"/>`;
  });
  s += `<circle cx="${cx}" cy="${cy}" r="42" stroke="${ACC}" stroke-width="1.6"/>`;
  s += `<circle cx="${cx}" cy="${cy}" r="6" fill="${ACC}"/>`;
  for (let k = 0; k < 3; k++) {
    s += `<rect x="${cx - 34}" y="${cy + 62 + k * 15}" width="68" height="11" rx="1.5" fill="${ACC}" opacity="${0.75 - k * 0.2}"/>`;
  }
  s += `<line x1="${cx}" y1="${cy + 42}" x2="${cx}" y2="${cy + 60}" stroke="${ACC}" stroke-width="1.2" opacity="0.7"/>`;
  return wrap(s);
}

/* ---- 6. Filament traces with detections ------------------- */
function filaments() {
  // Placed by hand rather than at random: scattered strokes read as
  // noise, a deliberate spread reads as a field of filaments.
  const fils = [
    { x: 120, y: 120, dx: 150, dy: 78, bow: 34, hit: false, o: 0.34 },
    { x: 300, y: 92, dx: 128, dy: -34, bow: -26, hit: true, o: 1 },
    { x: 470, y: 150, dx: 138, dy: 96, bow: 40, hit: false, o: 0.28 },
    { x: 150, y: 250, dx: 168, dy: -52, bow: -34, hit: true, o: 1 },
    { x: 380, y: 268, dx: 96, dy: 84, bow: 26, hit: false, o: 0.4 },
    { x: 545, y: 250, dx: 118, dy: 74, bow: -30, hit: false, o: 0.24 },
    { x: 210, y: 356, dx: 176, dy: -40, bow: 30, hit: true, o: 1 },
    { x: 452, y: 372, dx: 134, dy: -60, bow: -22, hit: false, o: 0.3 },
    { x: 92, y: 190, dx: 74, dy: 128, bow: 22, hit: false, o: 0.22 }
  ];
  let s = '';
  fils.forEach(function (f) {
    const x2 = f.x + f.dx, y2 = f.y + f.dy;
    s += `<path d="M${f.x} ${f.y} Q ${(f.x + f.dx / 2 + f.bow).toFixed(1)} ${(f.y + f.dy / 2 - f.bow).toFixed(1)}, ${x2} ${y2}" stroke="${f.hit ? ACC : MID}" stroke-width="${f.hit ? 2.2 : 1.5}" opacity="${f.o}" stroke-linecap="round"/>`;
    if (f.hit) {
      const bx = Math.min(f.x, x2) - 20, by = Math.min(f.y, y2) - 24;
      const bw = Math.abs(f.dx) + 40, bh = Math.abs(f.dy) + 48;
      const c = 11;
      s += `<path d="M${bx} ${by + c} V${by} H${bx + c} M${bx + bw - c} ${by} H${bx + bw} V${by + c} M${bx + bw} ${by + bh - c} V${by + bh} H${bx + bw - c} M${bx + c} ${by + bh} H${bx} V${by + bh - c}" stroke="${ACC}" stroke-width="1.2" opacity="0.62"/>`;
    }
  });
  return wrap(s);
}

const figs = {
  'fig-expression.svg': volcano(),
  'fig-phylogeny.svg': tree(),
  'fig-assembly.svg': contigs(),
  'fig-alignment.svg': dotplot(),
  'fig-databases.svg': schema(),
  'fig-filaments.svg': filaments()
};

Object.entries(figs).forEach(([name, svg]) => {
  fs.writeFileSync(path.join(OUT, name), svg);
  console.log(name, svg.length, 'bytes');
});
