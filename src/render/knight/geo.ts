// Geometria procedural de armadura: tornos (lathe) com seção elíptica, quilha, faixa de ângulo; caixas e elipsoides.
// Tudo é escrito no referencial local do osso (pose de repouso = eixos do mundo) e depois juntado por material
// numa malha com skinning rígido (cada vértice preso a um osso, opcionalmente misturado com outro).
import * as THREE from 'three/webgpu';
import { BONE_COUNT, REST_POS } from '../../sim/skeleton.ts';

export type Axis = 'y' | 'z' | 'x';

export interface LatheOpts {
  segs?: number;
  /** faixa angular (rad). 0 = frente (+Z no eixo y). */
  phi0?: number; phi1?: number;
  sx?: number; sz?: number;
  /** quilha frontal: desloca para fora perto de phi=0 */
  ridge?: number; ridgeSharp?: number;
  /** achata a parte de trás (z<0) */
  backFlat?: number;
  axis?: Axis;
  offset?: [number, number, number];
  /** rotação extra (graus em X, Y, Z) aplicada após o eixo */
  rot?: [number, number, number];
}

export interface Geo { pos: number[]; nrm: number[]; uv: number[]; idx: number[] }

function emptyGeo(): Geo { return { pos: [], nrm: [], uv: [], idx: [] }; }

const _e = new THREE.Euler(), _m = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3();

/** Torno: perfil [raio, altura] percorrido com o lado de fora à direita (de baixo para cima numa casca convexa). */
export function lathe(profile: [number, number][], o: LatheOpts = {}): Geo {
  const segs = o.segs ?? 24;
  const phi0 = o.phi0 ?? -Math.PI, phi1 = o.phi1 ?? Math.PI;
  const full = Math.abs(phi1 - phi0 - Math.PI * 2) < 1e-6;
  const sx = o.sx ?? 1, sz = o.sz ?? 1;
  const g = emptyGeo();
  const rMax = Math.max(...profile.map((p) => p[0]), 0.01);
  let arc = 0;
  const rings = profile.length;
  for (let i = 0; i < rings; i++) {
    const [r, h] = profile[i];
    if (i > 0) arc += Math.hypot(r - profile[i - 1][0], h - profile[i - 1][1]);
    for (let j = 0; j <= segs; j++) {
      const phi = phi0 + ((phi1 - phi0) * j) / segs;
      let a = r * Math.sin(phi) * sx;
      let b = r * Math.cos(phi) * sz;
      if (o.ridge) b += o.ridge * r * Math.pow(Math.max(0, Math.cos(phi)), o.ridgeSharp ?? 6);
      if (o.backFlat && b < 0) b *= 1 - o.backFlat;
      let x: number, y: number, z: number;
      if (o.axis === 'z') { x = a; y = b; z = h; } // frente = +Y
      else if (o.axis === 'x') { x = h; y = b; z = a; }
      else { x = a; y = h; z = b; }
      g.pos.push(x, y, z);
      g.uv.push(phi * rMax, arc);
    }
  }
  const row = segs + 1;
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * row + j, b = a + 1, d = a + row, c = d + 1;
    g.idx.push(a, b, d, b, c, d);
  }
  computeNormals(g);
  // orientação: confere um quad do meio contra a normal analítica do perfil
  const mi = Math.floor((rings - 1) / 2), mj = Math.floor(segs / 2);
  const pa = mi * row + mj;
  const dr = profile[mi + 1][0] - profile[mi][0], dh = profile[mi + 1][1] - profile[mi][1];
  // normal esperada no plano (r,h): (dh, -dr); converte para 3D no ângulo do meio
  const phi = phi0 + ((phi1 - phi0) * mj) / segs;
  const rr = dh, hh = -dr;
  let ex: number, ey: number, ez: number;
  const ra = Math.sin(phi) * rr, rb = Math.cos(phi) * rr;
  if (o.axis === 'z') { ex = ra; ey = rb; ez = hh; } else if (o.axis === 'x') { ex = hh; ey = rb; ez = ra; } else { ex = ra; ey = hh; ez = rb; }
  if (g.nrm[pa * 3] * ex + g.nrm[pa * 3 + 1] * ey + g.nrm[pa * 3 + 2] * ez < 0) flip(g);
  if (full) weldSeam(g, rings, row);
  transform(g, o.offset, o.rot);
  return g;
}

function flip(g: Geo) {
  for (let i = 0; i < g.idx.length; i += 3) { const t = g.idx[i + 1]; g.idx[i + 1] = g.idx[i + 2]; g.idx[i + 2] = t; }
  for (let i = 0; i < g.nrm.length; i++) g.nrm[i] = -g.nrm[i];
}

function weldSeam(g: Geo, rings: number, row: number) {
  for (let i = 0; i < rings; i++) {
    const a = i * row, b = i * row + row - 1;
    const nx = g.nrm[a * 3] + g.nrm[b * 3], ny = g.nrm[a * 3 + 1] + g.nrm[b * 3 + 1], nz = g.nrm[a * 3 + 2] + g.nrm[b * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    g.nrm[a * 3] = g.nrm[b * 3] = nx / l; g.nrm[a * 3 + 1] = g.nrm[b * 3 + 1] = ny / l; g.nrm[a * 3 + 2] = g.nrm[b * 3 + 2] = nz / l;
  }
}

export function computeNormals(g: Geo) {
  const n = new Float32Array(g.pos.length);
  const p = g.pos;
  for (let i = 0; i < g.idx.length; i += 3) {
    const a = g.idx[i] * 3, b = g.idx[i + 1] * 3, c = g.idx[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  g.nrm = [];
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    g.nrm.push(n[i] / l, n[i + 1] / l, n[i + 2] / l);
  }
}

export function transform(g: Geo, offset?: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]): Geo {
  if (!offset && !rot && !scale) return g;
  _e.set(((rot?.[0] ?? 0) * Math.PI) / 180, ((rot?.[1] ?? 0) * Math.PI) / 180, ((rot?.[2] ?? 0) * Math.PI) / 180, 'YXZ');
  _m.makeRotationFromEuler(_e);
  if (scale) _m.scale(new THREE.Vector3(...scale));
  _m.setPosition(offset?.[0] ?? 0, offset?.[1] ?? 0, offset?.[2] ?? 0);
  _n3.getNormalMatrix(_m);
  for (let i = 0; i < g.pos.length; i += 3) {
    _v.set(g.pos[i], g.pos[i + 1], g.pos[i + 2]).applyMatrix4(_m);
    g.pos[i] = _v.x; g.pos[i + 1] = _v.y; g.pos[i + 2] = _v.z;
    _v.set(g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]).applyMatrix3(_n3).normalize();
    g.nrm[i] = _v.x; g.nrm[i + 1] = _v.y; g.nrm[i + 2] = _v.z;
  }
  return g;
}

/** Converte uma geometria do three em Geo. */
export function fromThree(t: THREE.BufferGeometry, uvScale = 1): Geo {
  const ng = t.index ? t : t;
  const pos = Array.from(ng.getAttribute('position').array as Float32Array);
  const nrm = Array.from(ng.getAttribute('normal').array as Float32Array);
  const uvA = ng.getAttribute('uv');
  const uv = uvA ? Array.from(uvA.array as Float32Array).map((v) => v * uvScale) : new Array((pos.length / 3) * 2).fill(0);
  const idx = ng.index ? Array.from(ng.index.array as Uint16Array) : pos.map((_, i) => i).filter((i) => i < pos.length / 3);
  t.dispose();
  return { pos, nrm, uv, idx };
}

/** Caixa (opcionalmente chanfrada pelo arredondamento do three). */
export function box(w: number, h: number, d: number, offset?: [number, number, number], rot?: [number, number, number]): Geo {
  const g = fromThree(new THREE.BoxGeometry(w, h, d), Math.max(w, h, d));
  return transform(g, offset, rot);
}

/** Elipsoide (ou parte dele). */
export function ellipsoid(rx: number, ry: number, rz: number, offset?: [number, number, number], o: { ws?: number; hs?: number; theta0?: number; theta1?: number; phi0?: number; phiLen?: number; rot?: [number, number, number] } = {}): Geo {
  const sg = new THREE.SphereGeometry(1, o.ws ?? 16, o.hs ?? 10, o.phi0 ?? 0, o.phiLen ?? Math.PI * 2, o.theta0 ?? 0, (o.theta1 ?? Math.PI) - (o.theta0 ?? 0));
  const g = fromThree(sg, Math.max(rx, ry, rz) * 3);
  // escala não uniforme com normais corretas
  for (let i = 0; i < g.pos.length; i += 3) {
    g.pos[i] *= rx; g.pos[i + 1] *= ry; g.pos[i + 2] *= rz;
    const nx = g.nrm[i] / rx, ny = g.nrm[i + 1] / ry, nz = g.nrm[i + 2] / rz;
    const l = Math.hypot(nx, ny, nz) || 1;
    g.nrm[i] = nx / l; g.nrm[i + 1] = ny / l; g.nrm[i + 2] = nz / l;
  }
  return transform(g, offset, o.rot);
}

/** Cilindro (tubo fechado ou aberto) ao longo de Y. */
export function cylinder(r0: number, r1: number, h: number, segs = 12, offset?: [number, number, number], rot?: [number, number, number], open = false): Geo {
  const g = fromThree(new THREE.CylinderGeometry(r1, r0, h, segs, 1, open), Math.max(r0, r1) * 6);
  return transform(g, offset, rot);
}

// ---------------- acumulador por material, com skinning ----------------

export type MatId = 'plate' | 'mail' | 'cloth' | 'leather' | 'skin' | 'dark' | 'brass';
export const MAT_IDS: MatId[] = ['plate', 'mail', 'cloth', 'leather', 'skin', 'dark', 'brass'];

export interface Blend { bone: number; w: (x: number, y: number, z: number) => number }

interface Accum { pos: number[]; nrm: number[]; uv: number[]; col: number[]; si: number[]; sw: number[]; idx: number[] }

export class ModelBuilder {
  private acc = new Map<MatId, Accum>();

  /** Adiciona uma peça presa ao osso (coordenadas locais do osso). */
  add(mat: MatId, bone: number, g: Geo, color: THREE.ColorRepresentation = 0xffffff, blend?: Blend | Blend[], mirrorX = false) {
    const bl = blend ? (Array.isArray(blend) ? blend : [blend]).slice(0, 3) : [];
    let a = this.acc.get(mat);
    if (!a) { a = { pos: [], nrm: [], uv: [], col: [], si: [], sw: [], idx: [] }; this.acc.set(mat, a); }
    const c = new THREE.Color(color);
    const base = a.pos.length / 3;
    const rp = REST_POS[bone];
    for (let i = 0; i < g.pos.length; i += 3) {
      const x = mirrorX ? -g.pos[i] : g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2];
      a.pos.push(x + rp.x, y + rp.y, z + rp.z);
      a.nrm.push(mirrorX ? -g.nrm[i] : g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]);
      a.col.push(c.r, c.g, c.b);
      // até 3 ossos vizinhos puxam o vértice (pano e malha dobram contínuos na junta, sem emenda)
      const ws = [0, 0, 0], ids = [0, 0, 0];
      let sum = 0;
      for (let k = 0; k < bl.length; k++) { ws[k] = Math.min(1, Math.max(0, bl[k].w(x, y, z))); ids[k] = bl[k].bone; sum += ws[k]; }
      if (sum > 0.95) { const f = 0.95 / sum; for (let k = 0; k < 3; k++) ws[k] *= f; sum = 0.95; }
      a.si.push(bone, ids[0], ids[1], ids[2]); a.sw.push(1 - sum, ws[0], ws[1], ws[2]);
    }
    for (let i = 0; i < g.uv.length; i++) a.uv.push(g.uv[i]);
    if (mirrorX) for (let i = 0; i < g.idx.length; i += 3) a.idx.push(base + g.idx[i], base + g.idx[i + 2], base + g.idx[i + 1]);
    else for (const i of g.idx) a.idx.push(base + i);
  }

  geometries(): Map<MatId, THREE.BufferGeometry> {
    const out = new Map<MatId, THREE.BufferGeometry>();
    for (const [mat, a] of this.acc) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(a.si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(a.sw, 4));
      g.setIndex(a.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(a.idx, 1) : new THREE.Uint16BufferAttribute(a.idx, 1));
      out.set(mat, g);
    }
    return out;
  }
}

export const BONES_N = BONE_COUNT;
