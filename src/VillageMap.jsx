// Mappa 3D del villaggio "Lucciole nella Nebbia" — stile a blocchi colorati (tipo Minecraft / cartone).
// Nessuna libreria esterna: un piccolo motore WebGL scritto per questa mappa (leggero e veloce sul tablet).
// Si carica solo quando apri la sezione Mappa.
import React, { useCallback, useEffect, useMemo, useRef } from 'react';

// ------------------------------------------------------------------
//  Coordinate: pixel della planimetria -> unità del mondo
// ------------------------------------------------------------------
const S = 0.1;
const CX = 820;
const CY = 1060;
const X = (px) => (px - CX) * S;
const Z = (py) => (py - CY) * S;

const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const lighten = (c, k = 0.12) => [Math.min(1, c[0] + k), Math.min(1, c[1] + k), Math.min(1, c[2] + k)];
const darken = (c, k = 0.12) => [Math.max(0, c[0] - k), Math.max(0, c[1] - k), Math.max(0, c[2] - k)];

const C = {
  outside: hex('#8cd067'),
  gravel: hex('#e6d9b8'),
  lawn: hex('#7fcf5a'),
  lawn2: hex('#a4dc74'),
  plot: hex('#b1e486'),
  deck: hex('#f3ecd9'),
  water: hex('#3fbdee'),
  leaf: [hex('#3f9a45'), hex('#4fb454'), hex('#35893f')],
  trunk: hex('#8b5a2b'),
  rest: hex('#f7b23b'),
  apt: hex('#e8552d'),
  aptRoof: hex('#a8342a'),
  mob: hex('#f7a48c'),
  mobRoof: hex('#fff1e6'),
  wood: hex('#b9833e'),
  woodRoof: hex('#7a4a22'),
  grey: hex('#cfd4da'),
  white: hex('#fbf8f1'),
  blue: hex('#4a86c8'),
  beige: hex('#f1dfbd'),
  brown: hex('#9a5f3b'),
  post: hex('#7b8794'),
  glass: hex('#9fd8f5'),
  red: hex('#d9372b'),
  concrete: hex('#c4c8cf')
};

// ------------------------------------------------------------------
//  Geometria
// ------------------------------------------------------------------
function earclip(poly) {
  const n = poly.length;
  const idx = [...Array(n).keys()];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  if (area < 0) idx.reverse();
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length];
      const b = idx[i];
      const c = idx[(i + 1) % idx.length];
      if (cross(poly[a], poly[b], poly[c]) <= 0) continue;
      let ok = true;
      for (const j of idx) {
        if (j === a || j === b || j === c) continue;
        if (inTri(poly[j], poly[a], poly[b], poly[c])) { ok = false; break; }
      }
      if (!ok) continue;
      out.push([a, b, c]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

class Mesh {
  constructor() { this.d = []; }
  vtx(p, n, c) { this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]); }
  tri(a, b, c, n, col) { this.vtx(a, n, col); this.vtx(b, n, col); this.vtx(c, n, col); }
  quad(a, b, c, d, n, col) { this.tri(a, b, c, n, col); this.tri(a, c, d, n, col); }
  box(x0, y0, z0, x1, y1, z1, col, top) {
    const t = top || lighten(col, 0.06);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], t);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
  }
  flat(poly, y, col) {
    for (const [i, j, k] of earclip(poly)) {
      this.tri([poly[i][0], y, poly[i][1]], [poly[j][0], y, poly[j][1]], [poly[k][0], y, poly[k][1]], [0, 1, 0], col);
    }
  }
  // tetto a due falde; alongX = il colmo corre lungo x
  gable(x0, z0, x1, z1, y, h, col, wallCol, alongX) {
    const t = lighten(col, 0.05);
    if (alongX) {
      const zm = (z0 + z1) / 2;
      const r = (z1 - z0) / 2;
      const len = Math.hypot(r, h);
      this.quad([x0, y, z0], [x1, y, z0], [x1, y + h, zm], [x0, y + h, zm], [0, r / len, -h / len], col);
      this.quad([x1, y, z1], [x0, y, z1], [x0, y + h, zm], [x1, y + h, zm], [0, r / len, h / len], t);
      this.tri([x0, y, z1], [x0, y, z0], [x0, y + h, zm], [-1, 0, 0], wallCol);
      this.tri([x1, y, z0], [x1, y, z1], [x1, y + h, zm], [1, 0, 0], wallCol);
    } else {
      const xm = (x0 + x1) / 2;
      const r = (x1 - x0) / 2;
      const len = Math.hypot(r, h);
      this.quad([x0, y, z1], [x0, y, z0], [xm, y + h, z0], [xm, y + h, z1], [-h / len, r / len, 0], col);
      this.quad([x1, y, z0], [x1, y, z1], [xm, y + h, z1], [xm, y + h, z0], [h / len, r / len, 0], t);
      this.tri([x0, y, z0], [x1, y, z0], [xm, y + h, z0], [0, 0, -1], wallCol);
      this.tri([x1, y, z1], [x0, y, z1], [xm, y + h, z1], [0, 0, 1], wallCol);
    }
  }
}

// ombra morbida sul terreno (verso sinistra/indietro rispetto alla luce)
function shadowRect(sh, x0, z0, x1, z1, h) {
  const dx = -0.55 * h;
  const dz = -0.4 * h;
  const ax0 = Math.min(x0, x0 + dx);
  const ax1 = Math.max(x1, x1 + dx);
  const az0 = Math.min(z0, z0 + dz);
  const az1 = Math.max(z1, z1 + dz);
  sh.quad([ax0, 0.16, az0], [ax1, 0.16, az0], [ax1, 0.16, az1], [ax0, 0.16, az1], [0, 1, 0], [0, 0, 0]);
}

// ------------------------------------------------------------------
//  Contenuto della scena (coordinate in pixel della planimetria)
// ------------------------------------------------------------------
function tree(m, sh, px, py, s = 1, v = 0) {
  const x = X(px);
  const z = Z(py);
  const lc = C.leaf[v % 3];
  const th = 1.5 * s;
  m.box(x - 0.3 * s, 0, z - 0.3 * s, x + 0.3 * s, th, z + 0.3 * s, C.trunk);
  m.box(x - 1.5 * s, th, z - 1.5 * s, x + 1.5 * s, th + 1.5 * s, z + 1.5 * s, lc, lighten(lc, 0.1));
  m.box(x - 1.0 * s, th + 1.5 * s, z - 1.0 * s, x + 1.0 * s, th + 2.6 * s, z + 1.0 * s, lc, lighten(lc, 0.12));
  m.box(x - 0.5 * s, th + 2.6 * s, z - 0.5 * s, x + 0.5 * s, th + 3.3 * s, z + 0.5 * s, lc, lighten(lc, 0.14));
  shadowRect(sh, x - 1.5 * s, z - 1.5 * s, x + 1.5 * s, z + 1.5 * s, 3.3 * s * 0.8);
}

function bush(m, px, py, s = 1) {
  const x = X(px);
  const z = Z(py);
  const lc = C.leaf[1];
  m.box(x - 0.55 * s, 0, z - 0.55 * s, x + 0.55 * s, 0.9 * s, z + 0.55 * s, lc, lighten(lc, 0.12));
}

function row(fn, x0, y0, x1, y1, n) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    fn(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, i);
  }
}

// edificio "a scatola" con tetto piatto o a falde
function building(m, sh, p, h, wall, roof) {
  const [px0, py0, px1, py1] = p;
  const x0 = X(px0), z0 = Z(py0), x1 = X(px1), z1 = Z(py1);
  m.box(x0, 0, z0, x1, h, z1, wall, roof.flat ? roof.color : undefined);
  if (roof.flat) {
    // bordino del tetto piatto
    const t = 0.35;
    const c = roof.edge || darken(wall, 0.1);
    m.box(x0, h, z0, x1, h + 0.45, z0 + t, c);
    m.box(x0, h, z1 - t, x1, h + 0.45, z1, c);
    m.box(x0, h, z0 + t, x0 + t, h + 0.45, z1 - t, c);
    m.box(x1 - t, h, z0 + t, x1, h + 0.45, z1 - t, c);
  } else {
    const o = 0.5;
    const alongX = roof.alongX !== undefined ? roof.alongX : (x1 - x0) >= (z1 - z0);
    m.gable(x0 - o, z0 - o, x1 + o, z1 + o, h, roof.h || 1.8, roof.color, wall, alongX);
  }
  shadowRect(sh, x0, z0, x1, z1, h + (roof.flat ? 0.5 : (roof.h || 1.8)));
}

function door(m, x, y, z, along) {
  // porticina + finestrella (solo decoro)
  if (along === 'z') {
    m.box(x - 0.05, 0, z - 0.45, x + 0.12, 1.5, z + 0.45, C.brown);
  } else {
    m.box(x - 0.45, 0, z - 0.05, x + 0.45, 1.5, z + 0.12, C.brown);
  }
}

// punti dentro / fuori da un ellisse (pixel)
const ell = (x, y, cx, cy, rx, ry) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;

// piazzole: [numero, x0, y0, x1, y1]
const PLOTS = [];
{
  // blocco in alto: 6 piazzole (6..1 da sinistra a destra)
  const xs = [505, 575, 645, 715, 787, 860, 930];
  [6, 5, 4, 3, 2, 1].forEach((n, i) => PLOTS.push([n, xs[i], 832, xs[i + 1], 992]));
  // blocco centrale, riga alta: 8..14
  const xs2 = [370, 455, 525, 595, 665, 735, 805, 875];
  [8, 9, 10, 11, 12, 13, 14].forEach((n, i) => PLOTS.push([n, xs2[i], 1065, xs2[i + 1], 1210]));
  // riga bassa: 18..15 (da sinistra a destra); 19-22 non ci sono
  [18, 17, 16, 15].forEach((n, i) => PLOTS.push([n, xs2[3 + i], 1218, xs2[4 + i], 1376]));
}

// alloggi fissi: [numero, nome, x0, x1]
const APTS = [
  [28, 'Zucca', 590, 670], [27, 'Storione', 670, 750],
  [26, 'Anatra', 810, 890], [25, 'Batana', 890, 968],
  [24, 'Libellula', 1030, 1105], [23, 'Rocca', 1105, 1178]
];
// alloggi mobili (roulotte): nome, x0, y0, x1, y1
const MOBS = [
  ['Zanzara', 1062, 1305, 1125, 1362],
  ['Piscialetto', 1150, 1322, 1192, 1362],
  ['Siluro', 1262, 1310, 1320, 1360],
  ['Barbagianni', 1376, 1305, 1410, 1384]
];

// roulotte: corpo rosa-arancio, tetto bianco arrotondato, ruote, timone e tendalino
function caravan(m, sh, cx, cz, alongZ) {
  const B = (l0, y0, w0, l1, y1, w1, col, top) => {
    if (alongZ) m.box(cx + w0, y0, cz + l0, cx + w1, y1, cz + l1, col, top);
    else m.box(cx + l0, y0, cz + w0, cx + l1, y1, cz + w1, col, top);
  };
  const L2 = 3.4, W2 = 1.35; // mezza lunghezza, mezza larghezza
  B(-L2, 0.55, -W2 + 0.2, L2, 0.8, W2 - 0.2, C.post);                          // telaio
  B(L2, 0.6, -0.18, L2 + 2.1, 0.78, 0.18, C.post);                             // timone
  B(L2 + 1.9, 0.5, -0.35, L2 + 2.4, 0.95, 0.35, C.red);                        // gancio
  B(-L2, 0.8, -W2, L2, 2.7, W2, C.mob, lighten(C.mob, 0.04));                  // corpo
  B(-L2 - 0.05, 1.45, -W2 - 0.05, L2 + 0.05, 1.75, W2 + 0.05, C.mobRoof);      // fascia bianca
  B(-L2 + 0.1, 2.7, -W2 + 0.1, L2 - 0.1, 2.9, W2 - 0.1, C.mobRoof);          // tetto
  B(-L2 + 0.7, 2.9, -W2 + 0.45, L2 - 0.7, 3.05, W2 - 0.45, C.mobRoof);          // curva del tetto
  B(-L2 - 0.02, 1.9, -0.8, -L2 + 0.08, 2.5, 0.8, C.glass);                     // finestra dietro
  for (const sgn of [-1, 1]) {                                                 // lati: finestre e ruote
    const w0 = sgn > 0 ? W2 - 0.05 : -W2 - 0.1;
    const w1 = sgn > 0 ? W2 + 0.1 : -W2 + 0.05;
    B(-2.4, 1.9, w0, -0.9, 2.5, w1, C.glass);
    B(1.9, 1.9, w0, 2.9, 2.5, w1, C.glass);
    const a = sgn > 0 ? W2 + 0.0 : -W2 - 0.4;
    B(-0.5, 0, a, 0.5, 0.95, a + 0.4, hex('#2b2f36'));
  }
  B(0.3, 0.8, W2 - 0.05, 1.4, 1.9, W2 + 0.1, C.brown);                         // porta
  B(0.2, 2.35, W2, 2.8, 2.48, W2 + 1.2, hex('#f4b9a6'));                      // tendalino
  B(0.2, 0, W2 + 1.05, 0.35, 2.35, W2 + 1.2, C.post);
  B(2.65, 0, W2 + 1.05, 2.8, 2.35, W2 + 1.2, C.post);
  if (alongZ) shadowRect(sh, cx - W2, cz - L2, cx + W2, cz + L2, 2.2);
  else shadowRect(sh, cx - L2, cz - W2, cx + L2, cz + W2, 2.2);
}

function buildScene() {
  const m = new Mesh();
  const sh = new Mesh();
  const labels = [];
  const L = (text, px, py, h, lvl, kind) => labels.push({ text, x: X(px), y: h, z: Z(py), lvl, kind });

  // --- terreno ---
  const R = 420;
  m.flat([[-R, -R], [R, -R], [R, R], [-R, R]], -0.06, C.outside);
  const site = [[318, 428], [972, 448], [985, 1380], [1250, 1388], [1428, 1503], [1402, 1695], [218, 1652], [205, 1275]].map(([a, b]) => [X(a), Z(b)]);
  m.flat(site, 0.0, C.gravel);
  const poly = (pts, y, col) => m.flat(pts.map(([a, b]) => [X(a), Z(b)]), y, col);
  poly([[435, 435], [972, 450], [976, 818], [440, 822]], 0.04, C.lawn);              // area verde
  poly([[218, 1432], [347, 1432], [350, 1650], [220, 1650]], 0.04, C.lawn);           // prato in basso a sinistra
  poly([[1300, 1500], [1398, 1500], [1398, 1690], [1238, 1668], [1238, 1560], [1300, 1560]], 0.03, C.concrete);   // isola ecologica (tutta l'area)
  // strisce di prato lungo i blocchi
  poly([[442, 826], [498, 826], [498, 1000], [450, 1000]], 0.03, C.lawn2);

  // --- piazzole ---
  for (const [n, x0, y0, x1, y1] of PLOTS) {
    poly([[x0 + 4, y0 + 4], [x1 - 4, y0 + 4], [x1 - 4, y1 - 4], [x0 + 4, y1 - 4]], 0.08, C.plot);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    // colonnina allacciamento
    m.box(X(cx) - 0.3, 0, Z(cy) - 0.3, X(cx) + 0.3, 1.6, Z(cy) + 0.3, C.post, C.red);
    L(String(n), cx, cy + 26, 1.2, 2, 'plot');
  }
  // --- piscina (a blocchi) ---
  const CELL = 15;
  for (let py = 540; py <= 770; py += CELL) {
    for (let px = 580; px <= 860; px += CELL) {
      const a = ell(px, py, 730, 636, 90, 50);
      const b = ell(px, py, 688, 690, 36, 30);
      const aD = ell(px, py, 730, 636, 114, 72);
      const bD = ell(px, py, 688, 690, 58, 48);
      const x0 = X(px - CELL / 2), x1 = X(px + CELL / 2), z0 = Z(py - CELL / 2), z1 = Z(py + CELL / 2);
      if (a < 1 || b < 1) {
        m.box(x0, 0, z0, x1, 0.28, z1, C.water, lighten(C.water, 0.05));
      } else if (aD < 1 || bD < 1) {
        m.box(x0, 0, z0, x1, 0.55, z1, C.deck, lighten(C.deck, 0.03));
      }
    }
  }
  // siepe attorno alla piscina
  for (let a = 0; a < 360; a += 14) {
    const r = (a * Math.PI) / 180;
    const px = 730 + Math.cos(r) * 128;
    const py = 636 + Math.sin(r) * 86;
    if (ell(px, py, 688, 690, 62, 52) < 1) continue;
    bush(m, px, py, 0.8);
  }
  // lettini
  [[548, 600], [548, 640], [552, 680], [590, 560], [640, 750], [700, 765], [770, 760], [835, 735], [850, 560], [880, 640]].forEach(([px, py], i) => {
    const x = X(px), z = Z(py);
    m.box(x - 0.45, 0, z - 1.0, x + 0.45, 0.45, z + 1.0, i % 2 ? C.blue : C.white, C.white);
  });
  L('Piscina', 735, 640, 1.8, 1, 'poi');

  // casetta in legno della piscina (piccola)
  building(m, sh, [553, 637, 607, 680], 2.3, C.wood, { color: C.woodRoof, h: 1.4, alongX: false });
  door(m, X(607), 0, Z(660), 'z');
  L('Casetta piscina', 580, 658, 4.7, 1, 'poi');

  // area barbecue (10): piazzale con griglie in muratura e tavoli da pic-nic
  {
    [[470, 462], [494, 462], [518, 462]].forEach(([px, py]) => {
      const x = X(px), z = Z(py);
      m.box(x - 1.3, 0, z - 0.9, x + 1.3, 1.1, z + 0.9, C.brown, C.post);
      m.box(x + 0.4, 1.1, z - 0.9, x + 1.0, 2.6, z - 0.4, C.brown);
    });
    [[470, 505], [505, 505], [470, 545], [505, 545]].forEach(([px, py]) => {
      const x = X(px), z = Z(py);
      m.box(x - 1.6, 0.8, z - 0.7, x + 1.6, 1.0, z + 0.7, C.wood, lighten(C.wood, 0.1));
      m.box(x - 1.3, 0, z - 0.4, x + 1.3, 0.8, z + 0.4, C.woodRoof);
      m.box(x - 1.6, 0.45, z - 1.35, x + 1.6, 0.6, z - 0.85, C.wood);
      m.box(x - 1.6, 0.45, z + 0.85, x + 1.6, 0.6, z + 1.35, C.wood);
    });
    bush(m, 452, 570, 1);
    bush(m, 538, 570, 1);
    L('Area barbecue', 520, 418, 1.0, 1, 'poi');
  }

  // camper service (9)
  building(m, sh, [365, 778, 435, 903], 2.4, C.grey, { flat: true, color: C.blue, edge: C.white });
  L('Camper service', 400, 840, 3.7, 1, 'poi');
  // bidoni (7): due punti
  [[545, 1608]].forEach(([px, py]) => {
    const x = X(px), z = Z(py);
    [C.leaf[0], hex('#f2c230'), C.blue].forEach((c, i) => m.box(x - 1.2 + i * 0.85, 0, z - 0.4, x - 0.5 + i * 0.85, 1.3, z + 0.4, c, lighten(c, 0.1)));
    L('Bidoni', px, py, 2.2, 1, 'poi');
  });

  // --- ristorante / bar (tetto piatto, arancio-giallo) ---
  building(m, sh, [360, 1373, 552, 1442], 3.8, C.rest, { flat: true, color: lighten(C.rest, 0.05), edge: darken(C.rest, 0.1) });
  building(m, sh, [372, 1442, 443, 1507], 3.8, C.rest, { flat: true, color: lighten(C.rest, 0.05), edge: darken(C.rest, 0.1) });
  // tettoia/vetrata sul davanti
  m.box(X(380), 1.0, Z(1442), X(540), 2.6, Z(1443) + 0.2, C.glass);
  L('Ristorante · Bar', 456, 1405, 5.6, 1, 'poi');
  // reception (4), bagni (5, 6), lavanderia (8)
  building(m, sh, [372, 1507, 432, 1565], 2.8, C.beige, { color: C.brown, h: 1.5, alongX: true });
  L('Reception', 402, 1536, 4.6, 1, 'poi');
  building(m, sh, [394, 1566, 452, 1614], 2.6, C.grey, { color: C.aptRoof, h: 1.3, alongX: true });
  L('Bagni donne', 423, 1590, 6.2, 1, 'poi');
  building(m, sh, [450, 1574, 503, 1626], 2.6, C.grey, { color: C.aptRoof, h: 1.3, alongX: true });
  L('Bagni uomini', 476, 1600, 4.1, 1, 'poi');
  building(m, sh, [490, 1508, 530, 1543], 2.6, C.white, { color: C.blue, h: 1.3, alongX: true });
  L('Lavanderia', 510, 1526, 4.1, 1, 'poi');
  // infermeria (piccola, bianca con la croce rossa)
  building(m, sh, [472, 1446, 524, 1496], 2.8, C.white, { color: C.red, h: 1.4, alongX: true });
  {
    const cx = X(498), fz = Z(1496);
    m.box(cx - 0.2, 1.1, fz - 0.02, cx + 0.2, 2.5, fz + 0.12, C.red);
    m.box(cx - 0.7, 1.55, fz - 0.02, cx + 0.7, 1.95, fz + 0.12, C.red);
    m.box(X(484) - 0.5, 0, fz - 0.02, X(484) + 0.5, 1.6, fz + 0.1, C.brown);
  }
  L('Infermeria', 498, 1470, 4.6, 1, 'poi');

  // --- alloggi fissi (arancio-rosso) ---
  for (const [n, name, x0, x1] of APTS) {
    building(m, sh, [x0 + 1, 1516, x1 - 1, 1624], 3.0, C.apt, { color: C.aptRoof, h: 1.5, alongX: false });
    m.box(X((x0 + x1) / 2) - 1.0, 0, Z(1624) - 0.05, X((x0 + x1) / 2) + 1.0, 1.7, Z(1624) + 0.2, C.brown);
    m.box(X(x0 + 14), 1.2, Z(1624) - 0.05, X(x0 + 30), 2.2, Z(1624) + 0.15, C.glass);
    m.box(X(x1 - 30), 1.2, Z(1624) - 0.05, X(x1 - 14), 2.2, Z(1624) + 0.15, C.glass);
    L(`${n}\n${name}`, (x0 + x1) / 2, 1570, APTS.findIndex((q) => q[0] === n) % 2 ? 7.4 : 5.4, 1, 'apt');
  }
  // --- alloggi mobili: vere roulotte (rosa-arancio) ---
  for (const [name, x0, y0, x1, y1] of MOBS) {
    caravan(m, sh, X((x0 + x1) / 2), Z((y0 + y1) / 2), (y1 - y0) > (x1 - x0));
    L(name, (x0 + x1) / 2, (y0 + y1) / 2, 4.6, 1, 'mob');
  }

  // --- isola ecologica ---
  [[1315, 1520, '#2f9e44'], [1335, 1520, '#f2c230'], [1355, 1520, '#3b82c4'], [1375, 1520, '#8d6e63'], [1315, 1550, '#9aa3ad'], [1335, 1550, '#2f9e44'], [1355, 1550, '#f2c230']].forEach(([px, py, c]) => {
    const x = X(px), z = Z(py);
    const col = hex(c);
    m.box(x - 0.8, 0, z - 0.8, x + 0.8, 1.7, z + 0.8, col, lighten(col, 0.1));
  });
  [[1260, 1610], [1285, 1620], [1310, 1610], [1335, 1620], [1360, 1610], [1380, 1625], [1260, 1650], [1290, 1655], [1320, 1650], [1350, 1655]].forEach(([px, py], i) => {
    const x = X(px), z = Z(py);
    const col = hex(['#2f9e44', '#f2c230', '#3b82c4', '#8d6e63', '#9aa3ad'][i % 5]);
    m.box(x - 0.8, 0, z - 0.8, x + 0.8, 1.7, z + 0.8, col, lighten(col, 0.1));
  });
  L('Isola ecologica', 1320, 1580, 3.4, 1, 'poi');

  // --- cancelli ---
  const gate = (px, py, label) => {
    const x = X(px), z = Z(py);
    m.box(x - 3, 0, z - 0.4, x - 2.2, 3.0, z + 0.4, C.red);
    m.box(x + 2.2, 0, z - 0.4, x + 3, 3.0, z + 0.4, C.red);
    m.box(x - 3, 2.6, z - 0.4, x + 3, 3.2, z + 0.4, C.white);
    L(label, px, py, 4.6, 1, 'poi');
  };
  gate(358, 585, 'Cancello principale');
  gate(780, 1688, 'Cancello pontile');
    L('Via Argine Po', 850, 1760, 0.8, 1, 'road');

  // --- alberi ---
  [[895, 490], [925, 532], [935, 610], [930, 698], [912, 775], [548, 822], [612, 826], [680, 826], [750, 826], [820, 830], [893, 832], [285, 1512], [290, 1578]]
    .forEach(([px, py], i) => tree(m, sh, px, py, 1.1, i));
  [[252, 1470], [250, 1505], [240, 1550], [245, 1640], [275, 1640], [303, 1640], [330, 1640], [1000, 1345], [1020, 1345]]
    .forEach(([px, py], i) => tree(m, sh, px, py, 0.7, i + 1));
  row((px, py, i) => tree(m, sh, px, py, 0.55, i), 380, 790, 380, 900, 8);
  row((px, py, i) => tree(m, sh, px, py, 0.5, i), 476, 640, 476, 725, 5);
  row((px, py, i) => tree(m, sh, px, py, 0.5, i), 1245, 1525, 1340, 1530, 7);
  row((px, py, i) => tree(m, sh, px, py, 0.5, i), 1235, 1540, 1235, 1625, 7);
  row((px, py, i) => tree(m, sh, px, py, 0.5, i), 1258, 1395, 1328, 1428, 5);
  row((px, py, i) => tree(m, sh, px, py, 0.5, i), 1350, 1438, 1405, 1468, 4);

  return { solid: new Float32Array(m.d), shadow: new Float32Array(sh.d), labels };
}

// ------------------------------------------------------------------
//  Matematica minima (matrici in colonna)
// ------------------------------------------------------------------
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

const FOV = (42 * Math.PI) / 180;
const NEAR = 2;
const FAR = 700;

function camState(c, aspect) {
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const eye = [c.tx + c.dist * cp * Math.sin(c.yaw), c.dist * sp, c.tz + c.dist * cp * Math.cos(c.yaw)];
  const f = norm([c.tx - eye[0], -eye[1], c.tz - eye[2]]);
  const r = norm(cross3(f, [0, 1, 0]));
  const u = cross3(r, f);
  const view = new Float32Array([
    r[0], u[0], -f[0], 0,
    r[1], u[1], -f[1], 0,
    r[2], u[2], -f[2], 0,
    -dot3(r, eye), -dot3(u, eye), dot3(f, eye), 1
  ]);
  const t = 1 / Math.tan(FOV / 2);
  const proj = new Float32Array([
    t / aspect, 0, 0, 0,
    0, t, 0, 0,
    0, 0, (FAR + NEAR) / (NEAR - FAR), -1,
    0, 0, (2 * FAR * NEAR) / (NEAR - FAR), 0
  ]);
  return { eye, f, r, u, vp: mul(proj, view) };
}

const DEFAULT_CAM = { yaw: 0, pitch: 0.92, dist: 175, tx: 0, tz: 4 };

const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
uniform mat4 uVP; varying vec3 vCol; varying float vL;
void main(){
  gl_Position = uVP * vec4(aPos, 1.0);
  vec3 L = normalize(vec3(0.45, 1.0, 0.35));
  float d = max(dot(normalize(aNor), L), 0.0);
  vL = 0.6 + 0.4 * d;
  vCol = aCol;
}`;
const FS = `
precision mediump float;
varying vec3 vCol; varying float vL; uniform float uAlpha;
void main(){ gl_FragColor = vec4(vCol * vL, uAlpha); }`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

// ------------------------------------------------------------------
//  Componente
// ------------------------------------------------------------------
/**
 * pins: [{id, type, name, x, z}]   pinTypes: { tipo: {emoji, color} }
 * editMode: i pallini si trascinano e un tocco sul terreno chiama onGround(x, z)
 */
export default function VillageMap({ pins = [], pinTypes = {}, editMode = false, selectedId = null, onPinClick, onGround, onPinMove }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const glRef = useRef(null);
  const cam = useRef({ ...DEFAULT_CAM });
  const dirty = useRef(true);
  const rafRef = useRef(0);
  const labelEls = useRef([]);
  const pinEls = useRef(new Map());
  const override = useRef({});
  const dragPin = useRef(null);
  const sizeRef = useRef({ w: 1, h: 1 });
  const stateRef = useRef(null);
  const props = useRef({});
  props.current = { pins, editMode, onPinClick, onGround, onPinMove };

  const scene = useMemo(() => buildScene(), []);
  const [noGL, setNoGL] = React.useState(false);

  const requestRender = useCallback(() => {
    dirty.current = true;
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      if (dirty.current) draw();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // la posizione dei pallini arriva dal database: finito il salvataggio si toglie lo spostamento provvisorio
  useEffect(() => { override.current = {}; requestRender(); }, [pins, requestRender]);

  function groundAt(clientX, clientY) {
    const el = canvasRef.current;
    if (!el || !stateRef.current) return null;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = 1 - ((clientY - rect.top) / rect.height) * 2;
    const { eye, f, r, u } = stateRef.current;
    const th = Math.tan(FOV / 2);
    const aspect = rect.width / rect.height;
    const d = norm([
      f[0] + r[0] * nx * th * aspect + u[0] * ny * th,
      f[1] + r[1] * nx * th * aspect + u[1] * ny * th,
      f[2] + r[2] * nx * th * aspect + u[2] * ny * th
    ]);
    if (d[1] >= -0.0001) return null;
    const t = -eye[1] / d[1];
    return { x: eye[0] + d[0] * t, z: eye[2] + d[2] * t };
  }

  function draw() {
    dirty.current = false;
    const gl = glRef.current;
    const g = gl && gl.g;
    if (!g) return;
    const { w, h } = sizeRef.current;
    const st = camState(cam.current, w / h);
    stateRef.current = st;
    g.viewport(0, 0, g.canvas.width, g.canvas.height);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.useProgram(gl.prog);
    g.uniformMatrix4fv(gl.uVP, false, st.vp);

    const bind = (buf) => {
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.enableVertexAttribArray(gl.aPos); g.vertexAttribPointer(gl.aPos, 3, g.FLOAT, false, 36, 0);
      g.enableVertexAttribArray(gl.aNor); g.vertexAttribPointer(gl.aNor, 3, g.FLOAT, false, 36, 12);
      g.enableVertexAttribArray(gl.aCol); g.vertexAttribPointer(gl.aCol, 3, g.FLOAT, false, 36, 24);
    };
    g.enable(g.DEPTH_TEST);
    g.disable(g.BLEND);
    g.uniform1f(gl.uAlpha, 1);
    bind(gl.solidBuf);
    g.drawArrays(g.TRIANGLES, 0, gl.solidCount);
    g.enable(g.BLEND);
    g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    g.depthMask(false);
    g.uniform1f(gl.uAlpha, 0.2);
    bind(gl.shadowBuf);
    g.drawArrays(g.TRIANGLES, 0, gl.shadowCount);
    g.depthMask(true);

    // etichette e pallini sopra la scena (HTML)
    const m = st.vp;
    const proj = (x, y, z) => {
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.01) return null;
      const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw;
      const cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
      return [(cx * 0.5 + 0.5) * w, (1 - (cy * 0.5 + 0.5)) * h];
    };
    const near = cam.current.dist < 112;
    scene.labels.forEach((lb, i) => {
      const el = labelEls.current[i];
      if (!el) return;
      const p = lb.lvl === 2 && !near ? null : proj(lb.x, lb.y, lb.z);
      if (!p || p[0] < -80 || p[0] > w + 80 || p[1] < -30 || p[1] > h + 30) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -50%)`;
    });
    pinEls.current.forEach((el, id) => {
      const pin = props.current.pins.find((q) => q.id === id);
      if (!pin) return;
      const o = override.current[id];
      const p = proj(o ? o.x : pin.x, 0.2, o ? o.z : pin.z);
      if (!p || p[0] < -60 || p[0] > w + 60 || p[1] < -60 || p[1] > h + 120) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`;
    });
  }

  // --- WebGL: preparazione e ridimensionamento ---
  useEffect(() => {
    const canvas = canvasRef.current;
    let g = null;
    try {
      g = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false }) || canvas.getContext('experimental-webgl');
      if (!g) throw new Error('no webgl');
      const prog = g.createProgram();
      g.attachShader(prog, compile(g, g.VERTEX_SHADER, VS));
      g.attachShader(prog, compile(g, g.FRAGMENT_SHADER, FS));
      g.linkProgram(prog);
      if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog));
      const mk = (data) => { const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW); return b; };
      glRef.current = {
        g, prog,
        aPos: g.getAttribLocation(prog, 'aPos'), aNor: g.getAttribLocation(prog, 'aNor'), aCol: g.getAttribLocation(prog, 'aCol'),
        uVP: g.getUniformLocation(prog, 'uVP'), uAlpha: g.getUniformLocation(prog, 'uAlpha'),
        solidBuf: mk(scene.solid), solidCount: scene.solid.length / 9,
        shadowBuf: mk(scene.shadow), shadowCount: scene.shadow.length / 9
      };
    } catch (e) {
      setNoGL(true);
      return undefined;
    }
    const resize = () => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      requestRender();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(wrapRef.current);
    const onLost = (e) => e.preventDefault();
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      if (ro) ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      glRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  useEffect(() => { requestRender(); }, [pins, editMode, selectedId, requestRender]);

  // --- gesti: un dito = ruota, due dita = zoom e sposta, rotella = zoom ---
  const pointers = useRef(new Map());
  const gesture = useRef({ moved: 0, t0: 0, startDist: 0, startCamDist: 0, lastMid: null });

  const onDown = (e) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    const gs = gesture.current;
    if (pointers.current.size === 1) { gs.moved = 0; gs.t0 = Date.now(); }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gs.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      gs.startCamDist = cam.current.dist;
      gs.lastMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      gs.moved = 99;
    }
  };
  const onMove = (e) => {
    const p = pointers.current.get(e.pointerId);
    if (!p) return;
    const gs = gesture.current;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    const c = cam.current;
    if (pointers.current.size === 1) {
      gs.moved += Math.abs(dx) + Math.abs(dy);
      if (gs.moved > 6) {
        c.yaw -= dx * 0.006;
        c.pitch = Math.min(1.45, Math.max(0.35, c.pitch + dy * 0.004));
        requestRender();
      }
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      c.dist = Math.min(260, Math.max(22, gs.startCamDist * (gs.startDist / d)));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (gs.lastMid) {
        const k = c.dist * 0.0017;
        const right = [Math.cos(c.yaw), -Math.sin(c.yaw)];
        const fwd = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
        c.tx = Math.min(75, Math.max(-75, c.tx - (mid.x - gs.lastMid.x) * k * right[0] + (mid.y - gs.lastMid.y) * k * fwd[0] * -1 * -1));
        c.tz = Math.min(75, Math.max(-75, c.tz - (mid.x - gs.lastMid.x) * k * right[1] + (mid.y - gs.lastMid.y) * k * fwd[1] * -1 * -1));
      }
      gs.lastMid = mid;
      requestRender();
    }
  };
  const onUp = (e) => {
    const had = pointers.current.has(e.pointerId);
    pointers.current.delete(e.pointerId);
    const gs = gesture.current;
    if (had && pointers.current.size === 0 && gs.moved <= 6 && Date.now() - gs.t0 < 600) {
      const { editMode: em, onGround: og } = props.current;
      if (em && og) {
        const gnd = groundAt(e.clientX, e.clientY);
        if (gnd) og(gnd.x, gnd.z);
      }
    }
    if (pointers.current.size < 2) gs.lastMid = null;
  };
  const onWheel = (e) => {
    cam.current.dist = Math.min(260, Math.max(22, cam.current.dist * (1 + Math.sign(e.deltaY) * 0.1)));
    requestRender();
  };
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const h = (e) => { e.preventDefault(); onWheel(e); };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zoom = (k) => { cam.current.dist = Math.min(260, Math.max(22, cam.current.dist * k)); requestRender(); };
  const rotate = (d) => { cam.current.yaw += d; requestRender(); };
  const reset = () => { cam.current = { ...DEFAULT_CAM }; requestRender(); };

  // --- pallini: tocco = apri, in modifica = trascina ---
  const pinDown = (e, pin) => {
    e.stopPropagation();
    if (!props.current.editMode) return;
    dragPin.current = { id: pin.id, sx: e.clientX, sy: e.clientY, moved: false };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
  };
  const pinMove = (e, pin) => {
    const d = dragPin.current;
    if (!d || d.id !== pin.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    d.moved = true;
    const gnd = groundAt(e.clientX, e.clientY);
    if (gnd) { override.current[pin.id] = gnd; requestRender(); }
  };
  const pinUp = (e, pin) => {
    e.stopPropagation();
    const d = dragPin.current;
    dragPin.current = null;
    if (d && d.id === pin.id && d.moved) {
      const o = override.current[pin.id];
      if (o && props.current.onPinMove) props.current.onPinMove(pin, o.x, o.z);
    } else if (props.current.onPinClick) props.current.onPinClick(pin);
  };

  const btn = { width: 44, height: 44, borderRadius: 14, border: 'none', background: 'rgba(255,255,255,0.92)', boxShadow: '0 2px 8px rgba(0,0,0,.2)', fontSize: 20, fontWeight: 900, color: '#0f172a', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' };

  return (
    <div
      ref={wrapRef}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', background: 'linear-gradient(#bfe6ff 0%, #e6f6ff 45%, #cdeec0 100%)', cursor: editMode ? 'crosshair' : 'grab' }}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      {noGL && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', fontWeight: 800, color: '#334155' }}>
          Questo dispositivo non riesce a mostrare la mappa 3D.
        </div>
      )}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {scene.labels.map((lb, i) => (
          <div
            key={i}
            ref={(el) => { labelEls.current[i] = el; }}
            style={{
              position: 'absolute', left: 0, top: 0, display: 'none', whiteSpace: 'pre', textAlign: 'center', lineHeight: 1.15,
              fontSize: lb.kind === 'big' ? 14 : lb.lvl === 2 ? 10 : 11, fontWeight: lb.kind === 'big' ? 900 : 800, letterSpacing: lb.kind === 'big' ? 0.6 : 0.2,
              padding: lb.kind === 'big' ? '5px 14px' : lb.lvl === 2 ? '1px 6px' : '2px 8px', borderRadius: 999,
              background: lb.kind === 'big' ? '#f97316' : lb.kind === 'road' ? 'rgba(15,23,42,.6)' : lb.kind === 'plot' ? 'rgba(255,255,255,.75)' : 'rgba(255,255,255,.92)',
              color: lb.kind === 'road' || lb.kind === 'big' ? '#fff' : '#0f172a', boxShadow: '0 2px 6px rgba(0,0,0,.3)', border: lb.kind === 'big' ? '2px solid #fff' : 'none'
            }}
          >{lb.text}</div>
        ))}
        {pins.map((pin) => {
          const t = pinTypes[pin.type] || pinTypes.altro || { emoji: '📍', color: '#64748b' };
          const sel = selectedId === pin.id;
          return (
            <div
              key={pin.id}
              ref={(el) => { if (el) pinEls.current.set(pin.id, el); else pinEls.current.delete(pin.id); }}
              onPointerDown={(e) => pinDown(e, pin)}
              onPointerMove={(e) => pinMove(e, pin)}
              onPointerUp={(e) => pinUp(e, pin)}
              style={{ position: 'absolute', left: 0, top: 0, display: 'none', pointerEvents: 'auto', cursor: editMode ? 'move' : 'pointer', touchAction: 'none', zIndex: sel ? 5 : 2 }}
              title={pin.name}
            >
              <div style={{ position: 'relative', width: 46, height: 54 }}>
                <div style={{
                  position: 'absolute', left: 3, top: 0, width: 40, height: 40, borderRadius: '50%', background: t.color,
                  border: `3px solid ${sel ? '#fde047' : '#fff'}`, boxShadow: sel ? '0 0 0 3px #0f172a, 0 4px 10px rgba(0,0,0,.35)' : '0 3px 8px rgba(0,0,0,.35)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, lineHeight: 1,
                  outline: editMode ? '2px dashed #0f172a' : 'none', outlineOffset: 2
                }}>{t.emoji}</div>
                <div style={{ position: 'absolute', left: 16, top: 36, width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: `12px solid ${t.color}` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', right: 12, bottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }} onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
        <button type="button" style={btn} onClick={() => zoom(0.8)} aria-label="Avvicina">＋</button>
        <button type="button" style={btn} onClick={() => zoom(1.25)} aria-label="Allontana">－</button>
        <button type="button" style={btn} onClick={() => rotate(Math.PI / 4)} aria-label="Ruota a sinistra">⟲</button>
        <button type="button" style={btn} onClick={() => rotate(-Math.PI / 4)} aria-label="Ruota a destra">⟳</button>
        <button type="button" style={{ ...btn, fontSize: 13 }} onClick={reset} aria-label="Vista iniziale">Reset</button>
      </div>
    </div>
  );
}
