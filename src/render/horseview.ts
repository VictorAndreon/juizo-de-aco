// Cavalos de guerra num mundo de fantasia sombria: pelagens naturais (negro, castanho, alazão, baio, tordilho, branco,
// ruão, pampa malhado; com meias e estrela/listra na cara), arreios escuros (sela, testeira de ferro, manta esfarrapada
// ou couraça no pescoço). Raro: o "pesadelo", negro com máscara de osso, chifre e olhos de brasa.
// Anatomia: barril, peito, cernelha, garupa e nádegas; pescoço arqueado em três partes; cabeça em cunha (ganacha,
// chanfro, focinho); patas com ombro/coxa, joelho/jarrete, boleto e quartela, casco. Andaduras com o padrão real das
// patas (passo em 4 tempos, trote em diagonais, meio-galope em 3, galope em 4), apoio e voo de cada pata, mistura
// suave entre elas; cabeça que acena no passo e acompanha o galope; crina e cauda com atraso de mola.
// Só lê `sim.horses`.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sim } from '../sim/sim.ts';
import type { Horse } from '../sim/horse.ts';
import { HORSE, HORSE_STRIDE } from '../sim/horse.ts';
import { surfaceMaterial } from './materials.ts';

const TAU = Math.PI * 2;

interface Coat {
  name: string;
  base: number;
  /** extremidades escuras (canelas, orelhas, focinho): castanho, baio */
  points?: number;
  hair: number;
  /** branco malhado (pampa) */
  pinto?: boolean;
  /** pintas claras (tordilho) */
  dapple?: boolean;
  /** pelos brancos misturados (ruão) */
  roan?: boolean;
  /** meias brancas: bit por pata [DE, DD, TE, TD] */
  socks?: number;
  /** listra branca na cara */
  blaze?: boolean;
  /** o raro: olhos de brasa, máscara de osso e chifre */
  nightmare?: boolean;
}

/** por `look` (0..15, sorteado na sim) */
const COATS: Coat[] = [
  { name: 'negro', base: 0x15110f, hair: 0x0a0807 },
  { name: 'castanho', base: 0x4a2716, points: 0x120c09, hair: 0x0d0907 },
  { name: 'castanho-escuro', base: 0x2c1810, points: 0x0f0a08, hair: 0x0a0706 },
  { name: 'alazão', base: 0x7a3d1c, hair: 0x5e2c14, socks: 0b0010 },
  { name: 'tordilho', base: 0x9a968e, points: 0x4a4644, hair: 0xb8b4ac, dapple: true },
  { name: 'branco', base: 0xd8d2c6, hair: 0xe6e0d4 },
  { name: 'pampa negro', base: 0x16120f, hair: 0x1a1512, pinto: true },
  { name: 'pampa castanho', base: 0x5a3018, hair: 0x2a170c, pinto: true, blaze: true },
  { name: 'baio', base: 0xa07a4a, points: 0x1a120c, hair: 0x140d09 },
  { name: 'ruão', base: 0x4e3a30, points: 0x1c1410, hair: 0x15100d, roan: true },
  { name: 'negro calçado', base: 0x13100e, hair: 0x0a0807, socks: 0b1001, blaze: true },
  { name: 'castanho estrelado', base: 0x55301a, points: 0x140d09, hair: 0x0e0907, blaze: true, socks: 0b0100 },
  { name: 'alazão calçado', base: 0x6a3418, hair: 0x7a4a26, socks: 0b1111, blaze: true },
  { name: 'tordilho escuro', base: 0x5e5c58, points: 0x2a2826, hair: 0x2e2c2a, dapple: true },
  { name: 'pampa baio', base: 0x9a7244, hair: 0x6a4a28, pinto: true, socks: 0b0011 },
  { name: 'pesadelo', base: 0x0d0c0e, hair: 0x060506, nightmare: true },
];
const CLOTHS = [0x141113, 0x2c0a0c, 0x18151a, 0x1a1e14, 0x20160e];

/** [DE, DD, TE, TD] fase de cada pata por andadura; duty = fração da passada com a pata no chão; flex = dobra no voo */
interface GaitDef { off: number[]; duty: number; flex: number; stride: number }
export const WALK: GaitDef = { off: [0.25, 0.75, 0, 0.5], duty: 0.6, flex: 0.7, stride: HORSE_STRIDE[1] };
const TROT: GaitDef = { off: [0, 0.5, 0.5, 0], duty: 0.38, flex: 1.15, stride: HORSE_STRIDE[2] };
/** meio-galope à direita: TE; depois TD e DE juntas; DD (a mão que lidera) por último */
const CANTER: GaitDef = { off: [0.33, 0.6, 0, 0.33], duty: 0.32, flex: 1.25, stride: HORSE_STRIDE[3] };
/** galope (4 tempos): TE, TD, DE, DD, e o voo */
const GALLOP: GaitDef = { off: [0.42, 0.55, 0, 0.12], duty: 0.28, flex: 1.45, stride: HORSE_STRIDE[3] };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Perna no plano do corpo: do quadril ao casco em repouso (R, ângulo a0 a partir da vertical, + = para a frente) e a
 * quartela+casco que gira no boleto (comprimento pl, ângulo beta).
 */
interface Bones { R: number; a0: number; pl: number; beta: number }
const bones = (z: number, y: number, pz: number, py: number): Bones => ({ R: Math.hypot(z, y), a0: Math.atan2(z, -y), pl: Math.hypot(pz, py), beta: Math.atan2(pz, py) });
/** diant.: ombro 0,5 + canela 0,3 + quartela/casco; tras.: coxa 0,5 (jarrete 12 cm atrás) + canela 0,33 + quartela/casco */
export const FRONT = bones(0.065, -0.993, 0.065, 0.193);
const HIND = bones(-0.055, -1.0075, 0.065, 0.1775);

/**
 * Casco plantado em (z, y) relativo ao quadril (y < 0): a pata de apoio vai esticada (joelho e jarrete como em
 * repouso) e gira no quadril até o casco; sobrando perna, o boleto cede (como sob o peso de verdade); faltando, o
 * casco descola um pouco nas pontas da passada (a pinça sai por último).
 */
export function ik(b: Bones, z: number, y: number, pitch: number, out: { hip: number; knee: number; fet: number }) {
  const ang = Math.asin(Math.max(-0.95, Math.min(0.95, z / b.R)));
  const short = Math.max(0, b.R * Math.cos(ang) + y);
  const f = Math.min(0.95, Math.max(0, Math.acos(Math.max(-1, Math.min(1, Math.cos(b.beta) - short / b.pl))) - b.beta));
  // o corpo inclinado (+ = frente desce) gira a pata para trás junto: compensa
  out.hip = -(ang - b.a0 + pitch);
  out.knee = 0;
  out.fet = -f;
}

const _ik0 = { hip: 0, knee: 0, fet: 0 };
/** altura do casco (y < 0) em relação ao quadril para uma pose; os ângulos somam a inclinação do corpo */
function hoofY(front: boolean, a1: number, knee: number, fet: number): number {
  const a2 = a1 + knee, a3 = a2 + fet;
  // y' = y cos θ - z sin θ (rotação em x; + leva o que está abaixo para trás)
  return front
    ? -0.5 * Math.cos(a1) - 0.3 * Math.cos(a2) + (-0.193 * Math.cos(a3) - 0.065 * Math.sin(a3))
    : (-0.5 * Math.cos(a1) + 0.12 * Math.sin(a1)) - 0.33 * Math.cos(a2) + (-0.1775 * Math.cos(a3) - 0.065 * Math.sin(a3));
}
/**
 * Pose de uma pata num instante da passada (0..1), já em rotações: apoio com o casco plantado (IK, o corpo passa por
 * cima) e voo que dobra, recolhe o casco e o lança para a frente, ligando o fim do apoio ao começo do próximo.
 */
export function legPose(p: number, g: GaitDef, front: boolean, H: number, pitch: number, out: { hip: number; knee: number; fet: number }, w: number) {
  const b = front ? FRONT : HIND;
  const D = g.duty * g.stride / 2;
  const y = -(H - 0.02);
  let hip: number, knee: number, fet: number;
  if (p < g.duty) {
    const s = p / g.duty;
    ik(b, D * (1 - 2 * s), y, pitch, _ik0);
    hip = _ik0.hip; knee = _ik0.knee; fet = _ik0.fet;
  } else {
    const s = (p - g.duty) / (1 - g.duty);
    // a pata vai de onde saiu (-D) até onde vai pousar (+D); a perna esticada no ponto do meio toca o chão,
    // e as dobras (joelho/jarrete e boleto) a tiram de lá
    const e = s * s * (3 - 2 * s);
    ik(b, -D + 2 * D * e, y, pitch, _ik0);
    hip = _ik0.hip;
    const k = Math.sin(Math.PI * s);
    const fl = g.flex * k;
    // joelho da frente dobra para trás; jarrete leva a canela para a frente. A dobra conta a partir da inclinação
    // da coxa: com a perna esticada para a frente, dobrar o joelho só endireitaria a canela e o casco afundaria
    knee = _ik0.knee + (front ? fl + 2 * Math.max(0, -hip) * k : -(fl * 1.15 + 2 * Math.max(0, hip) * k));
    fet = _ik0.fet + g.flex * 0.75 * Math.sin(Math.PI * Math.min(1, s * 1.2));
    // garantia: no voo a ponta do casco não passa por dentro do chão (dobra mais joelho/jarrete se precisar)
    for (let i = 0; i < 24 && hoofY(front, hip + pitch, knee, fet) < y + 0.06 * k; i++) knee += front ? 0.08 : -0.08;
  }
  out.hip += hip * w; out.knee += knee * w; out.fet += fet * w;
}

interface Leg { hip: THREE.Group; knee: THREE.Group; fet: THREE.Group; front: boolean; side: number; i: number }

interface Entry {
  h: Horse;
  coat: Coat;
  root: THREE.Group;
  fall: THREE.Group;
  pivot: THREE.Group;
  neck: THREE.Group;
  neck2: THREE.Group;
  head: THREE.Group;
  ears: THREE.Group[];
  mane: THREE.Group[];
  tail: THREE.Group[];
  legs: Leg[];
  eyes: THREE.MeshBasicNodeMaterial | null;
  cloth: THREE.Mesh | null;
  // estado só do render (molas da cauda e da crina)
  tailA: number; tailV: number; tailS: number; tailSV: number;
  lastT: number;
}

type MatKey = 'coat' | 'hair' | 'iron' | 'leather' | 'bone' | 'eye' | 'hoof';
type Zone = 'body' | 'neck' | 'head' | 'leg' | 'hoof' | 'hair';
interface Part { geo: THREE.BufferGeometry; zone: Zone; leg: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _c = new THREE.Color(), _c2 = new THREE.Color();

export class HorsesView {
  readonly group = new THREE.Group();
  private entries: Entry[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly iron = surfaceMaterial('metal', { scale: 0.6, tint: 0x2b2724 });
  private readonly bone = surfaceMaterial('plaster', { scale: 0.5, tint: 0x8c8274 });
  private readonly leather = surfaceMaterial('wood', { scale: 0.7, tint: 0x24170f });
  private readonly coatMat: THREE.MeshStandardNodeMaterial;
  private readonly hairMat: THREE.MeshStandardNodeMaterial;
  private readonly eyeMat: THREE.MeshStandardNodeMaterial;
  private readonly clothMats = new Map<number, THREE.Material>();
  // formas-base (clonadas por peça)
  private readonly sph = new THREE.SphereGeometry(1, 14, 10);
  private readonly trunk = trunkGeometry();
  private readonly cyl = new THREE.CylinderGeometry(1, 0.85, 1, 10);
  /** antebraço e perna de cima: músculo que afina até o joelho/jarrete */
  private readonly taper = new THREE.CylinderGeometry(1, 0.5, 1, 12);
  private readonly cone = new THREE.ConeGeometry(1, 1, 8);
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly hoof = new THREE.CylinderGeometry(0.78, 1, 1, 12);
  private readonly ring = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.coatMat = this.mat(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.04 }));
    this.hairMat = this.mat(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide }));
    this.eyeMat = this.mat(new THREE.MeshStandardNodeMaterial({ color: 0x050403, roughness: 0.12, metalness: 0.1 }));
    for (const g of [this.sph, this.cyl, this.taper, this.cone, this.box, this.hoof, this.ring]) this.geos.push(g);
  }

  private mat<T extends THREE.Material>(m: T): T { this.mats.push(m); return m; }

  private clothMat(color: number) {
    let m = this.clothMats.get(color);
    if (!m) { m = this.mat(new THREE.MeshStandardNodeMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide })); this.clothMats.set(color, m); }
    return m;
  }

  /** Manta esfarrapada: um tubo aberto em volta do tronco, com a barra cortada em tiras de comprimentos diferentes. */
  private clothGeometry(seed: number): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(0.5, 0.56, 0.62, 28, 4, true);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const cut: number[] = [];
    for (let i = 0; i <= 28; i++) cut.push(rnd() * 0.22 + (i % 3 === 0 ? 0.12 : 0));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < -0.3) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const k = Math.round(((a + Math.PI) / TAU) * 28);
        p.setY(i, y - cut[k % 29]);
      }
    }
    g.computeVertexNormals();
    this.geos.push(g);
    return g;
  }

  /** Cor da pelagem num ponto (coordenadas do cavalo em repouso), com marcas brancas, extremidades e malhas. */
  private coatColor(c: Coat, seed: number, zone: Zone, leg: number, p: THREE.Vector3, n: THREE.Vector3, hp: THREE.Vector3, out: THREE.Color) {
    out.setHex(c.base);
    if (zone === 'hair') { out.setHex(c.hair); out.multiplyScalar(0.85 + 0.3 * frac(Math.sin(p.x * 91 + p.y * 37 + p.z * 53) * 4375.5)); return; }
    if (zone === 'hoof') { out.setHex(c.socks && c.socks & (1 << leg) ? 0x6e6250 : 0x1e1a17); return; }
    // sombra natural: barriga e por dentro das patas um pouco mais claras no castanho/alazão, dorso mais escuro
    if (zone === 'body' || zone === 'neck') {
      const under = smooth(0.95, 0.7, p.y) * (n.y < 0 ? 1 : 0.4);
      out.lerp(_c2.setHex(0xffffff), under * 0.06);
      out.multiplyScalar(1 - smooth(1.05, 1.3, p.y) * 0.1);
    }
    if (c.dapple && (zone === 'body' || zone === 'neck')) {
      // pintas claras numa rede escura
      const d = Math.sin(p.x * 21 + seed) * Math.sin(p.y * 19) * Math.sin(p.z * 17 + seed * 0.7);
      out.multiplyScalar(d > 0.25 ? 1.18 : 0.88);
    }
    if (c.roan) out.lerp(_c2.setHex(0xc8c0b4), frac(Math.sin(p.x * 173 + p.y * 311 + p.z * 97) * 9157.3) < 0.4 && zone !== 'head' ? 0.45 : 0);
    // extremidades escuras: canelas, ponta das orelhas, focinho
    if (c.points !== undefined) {
      let k = 0;
      if (zone === 'leg') k = smooth(0.62, 0.42, p.y);
      else if (zone === 'head') k = Math.max(smooth(0.06, 0.13, hp.y) * 0.9, smooth(-0.28, -0.36, hp.y) * 0.6);
      out.lerp(_c2.setHex(c.points), k);
    }
    if (c.pinto && zone !== 'head') {
      // malhas brancas grandes e irregulares (pampa), mais no lombo e nas patas de baixo
      const m = Math.sin(p.x * 3.1 + seed) * 0.6 + Math.sin(p.z * 4.3 - seed * 1.7) * 0.8 + Math.sin(p.y * 5.2 + p.z * 2.1 + seed * 0.3) * 0.7
        + (zone === 'leg' ? 0.5 - p.y : 0);
      out.lerp(_c2.setHex(0xe8e2d6), smooth(0.35, 0.55, m));
    }
    if (zone === 'leg' && c.socks && c.socks & (1 << leg)) out.lerp(_c2.setHex(0xe8e2d6), smooth(0.34, 0.26, p.y));
    if (zone === 'head' && c.blaze) {
      // listra: faixa estreita na frente da cara, da testa ao focinho
      const front = hp.z > -0.02 && n.dot(_v.set(0, 0.62, 0.78)) > 0.35;
      if (front && Math.abs(hp.x) < 0.032 + Math.max(0, -hp.y - 0.25) * 0.15) out.setHex(0xe6e0d4);
    }
    if (zone === 'head' && !c.nightmare) {
      // focinho mais escuro e macio
      out.multiplyScalar(1 - smooth(-0.3, -0.38, hp.y) * 0.35);
    }
  }

  private build(h: Horse): Entry {
    const coat = COATS[h.look % COATS.length];
    const trap = coat.nightmare ? 1 : h.look % 3; // 0 só sela; 1 manta esfarrapada; 2 couraça no pescoço e peitoral
    const parts = new Map<THREE.Object3D, Map<MatKey, Part[]>>();
    const add = (g: THREE.Object3D, base: THREE.BufferGeometry, key: MatKey, zone: Zone, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0, leg = -1) => {
      const geo = base.clone();
      _e.set(rx, ry, rz);
      geo.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz)));
      let byMat = parts.get(g);
      if (!byMat) { byMat = new Map(); parts.set(g, byMat); }
      let list = byMat.get(key);
      if (!list) { list = []; byMat.set(key, list); }
      list.push({ geo, zone, leg });
    };
    const grp = (parent: THREE.Object3D, x: number, y: number, z: number) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const { sph, cyl, taper, cone, box, hoof, ring } = this;

    const root = new THREE.Group();
    const fall = grp(root, 0, 0, 0);
    // o corpo gira (empinar, galope, freada) em volta do quadril de trás
    const hipZ = -0.55, hipY = 0.9;
    const pivot = grp(fall, 0, hipY, hipZ);
    const body = grp(pivot, 0, -hipY, -hipZ);

    // ── tronco numa peça só, pelo perfil de um cavalo de guerra: nádegas, garupa, lombo, sela, cernelha e peito
    add(body, this.trunk, 'coat', 'body', 0, 0, 0, 1, 1, 1);
    for (const s of [-1, 1]) {
      // paleta (escápula) e músculo da coxa marcando o contorno
      add(body, sph, 'coat', 'body', s * 0.14, 1.06, 0.42, 0.065, 0.2, 0.13, -0.35);
      // musculatura que cobre o encaixe das patas no tronco (ombro/tríceps, peitoral, coxa e glúteo):
      // a junta fica dentro de um volume contínuo e some a emenda de boneco
      add(body, sph, 'coat', 'body', s * 0.15, 0.88, 0.45, 0.075, 0.17, 0.13, -0.15);
      add(body, sph, 'coat', 'body', s * 0.075, 0.87, 0.6, 0.085, 0.15, 0.1, 0.2);
      add(body, sph, 'coat', 'body', s * 0.145, 0.93, -0.6, 0.08, 0.21, 0.19, 0.25);
      add(body, sph, 'coat', 'body', s * 0.1, 0.98, -0.8, 0.075, 0.2, 0.1, -0.25);
    }
    // raiz do pescoço: preenche a frente da cernelha quando o pescoço sobe e desce
    add(body, sph, 'coat', 'body', 0, 1.1, 0.6, 0.16, 0.2, 0.2, 0.3);
    // ── sela, cilha, estribos
    add(body, box, 'leather', 'body', 0, 1.29, HORSE.saddleZ, 0.4, 0.07, 0.52);
    add(body, box, 'leather', 'body', 0, 1.33, HORSE.saddleZ - 0.25, 0.3, 0.12, 0.06, -0.2);
    add(body, box, 'leather', 'body', 0, 1.31, HORSE.saddleZ + 0.25, 0.24, 0.1, 0.06, 0.25);
    add(body, box, 'leather', 'body', 0, 1.255, HORSE.saddleZ, 0.56, 0.03, 0.66);
    add(body, ring, 'leather', 'body', 0, 0.98, 0.14, 0.345, 0.07, 0.338, Math.PI / 2);
    for (const s of [-1, 1]) {
      add(body, box, 'leather', 'body', s * 0.3, 1.02, HORSE.saddleZ + 0.02, 0.02, 0.5, 0.035);
      add(body, box, 'iron', 'body', s * 0.3, 0.76, HORSE.saddleZ + 0.02, 0.05, 0.03, 0.12);
    }
    let cloth: THREE.Mesh | null = null;
    if (trap === 1) {
      cloth = new THREE.Mesh(this.clothGeometry(h.id + 1), this.clothMat(CLOTHS[h.look % CLOTHS.length]));
      cloth.scale.set(0.76, 0.5, 1.5);
      cloth.position.set(0, 0.98, -0.12);
      cloth.castShadow = true;
      body.add(cloth);
    }
    if (trap === 2 || coat.nightmare) {
      // peitoral de ferro sobre o peito
      add(body, sph, 'iron', 'body', 0, 0.95, 0.8, 0.17, 0.18, 0.07);
    }
    // cauda: três segmentos em mola (o sabugo sai da garupa)
    const tail: THREE.Group[] = [];
    let tp: THREE.Object3D = grp(body, 0, 1.13, -0.93);
    for (let i = 0; i < 3; i++) {
      const g = grp(tp, 0, 0, 0);
      if (i > 0) g.position.set(0, -0.26, 0);
      tail.push(g);
      if (i === 0) add(g, cyl, 'coat', 'body', 0, -0.08, 0, 0.05, 0.18, 0.045);
      // cauda: um volume de crina que abre para baixo e mechas finas soltas por cima
      add(g, cone, 'hair', 'hair', 0, -0.13, 0, 0.05 + i * 0.022, 0.3, 0.045 + i * 0.02);
      for (let j = 0; j < 5; j++) {
        const a = (j / 5) * TAU + i;
        const spread = 0.012 + i * 0.014;
        add(g, box, 'hair', 'hair', Math.cos(a) * spread, -0.15, Math.sin(a) * spread, 0.014, 0.3 + (j % 3) * 0.04, 0.014, Math.sin(a) * 0.1 * i, a, Math.cos(a) * 0.1 * i);
      }
      tp = g;
    }

    // ── pescoço arqueado (base e alto) e cabeça
    const neck = grp(body, 0, 1.1, 0.6);
    add(neck, sph, 'coat', 'neck', 0, 0.06, 0.02, 0.19, 0.31, 0.27, 0.45);
    add(neck, sph, 'coat', 'neck', 0, 0.26, 0.12, 0.15, 0.22, 0.2, 0.5);
    const neck2 = grp(neck, 0, 0.32, 0.16);
    add(neck2, sph, 'coat', 'neck', 0, 0.06, 0.06, 0.135, 0.24, 0.165, 0.5);
    // ponte entre a base e o alto do pescoço (segue o alto, cobre a dobra): volume contínuo até a nuca
    add(neck2, sph, 'coat', 'neck', 0, -0.06, -0.01, 0.15, 0.22, 0.19, 0.55);
    add(neck2, sph, 'coat', 'neck', 0, 0.24, 0.18, 0.11, 0.16, 0.13, 0.55);
    // garganta mais fina embaixo, crista em cima
    add(neck2, sph, 'coat', 'neck', 0, 0.16, 0.16, 0.09, 0.2, 0.08, 0.5);
    if (trap === 2) for (let i = 0; i < 4; i++) add(i < 2 ? neck : neck2, box, 'iron', 'neck', 0, (i % 2) * 0.16 + 0.18, (i % 2) * 0.1 - 0.06, 0.26, 0.15, 0.06, 0.6 - (i % 2) * 0.1);
    const mane: THREE.Group[] = [];
    for (let i = 0; i < 3; i++) {
      // crina caída para o lado esquerdo do cavaleiro (direita do cavalo), em três trechos que tremulam
      const g = grp(i < 1 ? neck : neck2, 0, i === 0 ? 0.24 : i === 1 ? 0.04 : 0.2, i === 0 ? -0.04 : i === 1 ? -0.06 : 0.06);
      mane.push(g);
      for (let j = 0; j < 5; j++) add(g, box, 'hair', 'hair', -0.055, 0.02 + j * 0.045, j * 0.03, 0.03, 0.2 + ((i + j) % 3) * 0.05, 0.065, 0, 0, -0.35);
    }
    const head = grp(neck2, 0, 0.36, 0.3);
    // cabeça em cunha apontando para a frente e para baixo
    add(head, sph, 'coat', 'head', 0, 0, 0.03, 0.105, 0.12, 0.14);
    add(head, sph, 'coat', 'head', 0, -0.1, -0.01, 0.095, 0.115, 0.12, 0.5);
    add(head, sph, 'coat', 'head', 0, -0.17, 0.14, 0.085, 0.09, 0.24, 0.9);
    add(head, sph, 'coat', 'head', 0, -0.33, 0.26, 0.072, 0.078, 0.1, 0.9);
    add(head, sph, 'coat', 'head', 0, -0.37, 0.21, 0.055, 0.04, 0.07, 0.9);
    for (const s of [-1, 1]) {
      add(head, sph, 'eye', 'head', s * 0.035, -0.37, 0.3, 0.018, 0.024, 0.02, 0.9);
      if (!coat.nightmare) add(head, sph, 'eye', 'head', s * 0.094, -0.02, 0.07, 0.022, 0.024, 0.022);
    }
    add(head, box, 'hair', 'hair', 0, 0.06, 0.08, 0.07, 0.16, 0.025, 0.95);
    const ears: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const e = grp(head, s * 0.055, 0.11, -0.02);
      ears.push(e);
      add(e, cone, 'coat', 'head', 0, 0.06, 0, 0.032, 0.13, 0.022, -0.15, 0, -s * 0.18);
    }
    // cabeçada e embocadura de couro escuro
    add(head, ring, 'leather', 'head', 0, -0.3, 0.22, 0.08, 0.035, 0.085, 0.9 - Math.PI / 2);
    for (const s of [-1, 1]) {
      add(head, box, 'leather', 'head', s * 0.1, -0.12, 0.09, 0.012, 0.3, 0.022, -0.46);
      add(head, sph, 'iron', 'head', s * 0.07, -0.34, 0.2, 0.018, 0.018, 0.018);
    }
    if (coat.nightmare) {
      // máscara de osso, chifre de ferro e órbitas com brasa
      add(head, sph, 'bone', 'head', 0, -0.05, 0.13, 0.11, 0.08, 0.2, 0.75);
      add(head, cone, 'iron', 'head', 0, 0.12, 0.12, 0.035, 0.26, 0.035, 0.5);
      for (const s of [-1, 1]) add(head, sph, 'hair', 'hair', s * 0.1, -0.01, 0.07, 0.036, 0.036, 0.036);
    } else {
      // testeira de ferro (chanfrão) com crista
      add(head, box, 'iron', 'head', 0, -0.1, 0.2, 0.14, 0.022, 0.3, 0.9);
      add(head, box, 'iron', 'head', 0, -0.085, 0.21, 0.02, 0.03, 0.26, 0.9);
    }

    // ── patas: ombro/coxa → joelho/jarrete → boleto → quartela e casco
    const legs: Leg[] = [];
    const LEGS: [boolean, number, number][] = [[true, 1, 0.5], [true, -1, 0.5], [false, 1, -0.62], [false, -1, -0.62]];
    LEGS.forEach(([front, side, z], i) => {
      const hip = grp(body, side * (front ? 0.16 : 0.15), 1.02, z);
      let knee: THREE.Group, fet: THREE.Group;
      if (front) {
        add(hip, sph, 'coat', 'leg', 0, -0.1, 0.03, 0.075, 0.2, 0.11, 0.1, 0, 0, i);
        add(hip, taper, 'coat', 'leg', 0, -0.29, 0.01, 0.075, 0.42, 0.095, 0.03, 0, 0, i);
        knee = grp(hip, 0, -0.5, 0);
        add(knee, sph, 'coat', 'leg', 0, 0.01, 0.005, 0.05, 0.08, 0.055, 0, 0, 0, i);
        add(knee, cyl, 'coat', 'leg', 0, -0.16, -0.005, 0.036, 0.3, 0.042, 0, 0, 0, i);
        fet = grp(knee, 0, -0.3, 0);
      } else {
        add(hip, sph, 'coat', 'leg', 0, -0.12, 0.0, 0.07, 0.22, 0.15, 0.15, 0, 0, i);
        add(hip, taper, 'coat', 'leg', 0, -0.32, -0.06, 0.075, 0.38, 0.12, 0.3, 0, 0, i);
        knee = grp(hip, 0, -0.5, -0.12);
        add(knee, sph, 'coat', 'leg', 0, 0.01, 0, 0.048, 0.075, 0.056, 0, 0, 0, i);
        add(knee, sph, 'coat', 'leg', 0, 0.03, -0.055, 0.03, 0.04, 0.03, 0, 0, 0, i);
        add(knee, cyl, 'coat', 'leg', 0, -0.165, 0, 0.037, 0.33, 0.044, 0, 0, 0, i);
        fet = grp(knee, 0, -0.33, 0);
      }
      add(fet, sph, 'coat', 'leg', 0, 0, -0.005, 0.048, 0.05, 0.052, 0, 0, 0, i);
      // pelos do boleto (cabeludo, de cavalo de guerra)
      add(fet, box, 'hair', 'hair', 0, -0.04, -0.045, 0.06, 0.1, 0.03, -0.3);
      // quartela inclinada para a frente e o casco com a sola no chão
      add(fet, cyl, 'coat', 'leg', 0, -0.055, 0.03, 0.034, 0.12, 0.036, -0.5, 0, 0, i);
      add(fet, hoof, 'hoof', 'hoof', 0, front ? -0.15 : -0.135, 0.065, 0.056, 0.085, 0.062, 0, 0, 0, i);
      legs.push({ hip, knee, fet, front, side, i });
    });

    // ── junta as peças por grupo e material; a pelagem é pintada por vértice
    root.updateMatrixWorld(true);
    const seed = h.id * 1.37 + h.look * 0.71;
    const eyes = coat.nightmare ? this.mat(new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.9, 0.12, 0.04) })) : null;
    if (eyes) for (const s of [-1, 1]) {
      const m = new THREE.Mesh(this.sph, eyes);
      m.position.set(s * 0.11, -0.01, 0.08); m.scale.setScalar(0.022);
      head.add(m);
    }
    const headInv = new THREE.Matrix4().copy(head.matrixWorld).invert();
    for (const [g, byMat] of parts) {
      _nm.getNormalMatrix(g.matrixWorld);
      for (const [key, list] of byMat) {
        if (key === 'coat' || key === 'hair' || key === 'hoof') {
          for (const pt of list) {
            const pos = pt.geo.getAttribute('position'), nor = pt.geo.getAttribute('normal');
            const col = new Float32Array(pos.count * 3);
            for (let i = 0; i < pos.count; i++) {
              _v.fromBufferAttribute(pos, i).applyMatrix4(g.matrixWorld);
              _n.fromBufferAttribute(nor, i).applyMatrix3(_nm).normalize();
              const hp = _p.copy(_v).applyMatrix4(headInv);
              this.coatColor(coat, seed, pt.zone, pt.leg, _v, _n, hp, _c);
              col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b;
            }
            pt.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
          }
        }
        const merged = mergeGeometries(list.map((p) => p.geo), false);
        for (const p of list) p.geo.dispose();
        if (!merged) continue;
        this.geos.push(merged);
        const mat = key === 'coat' || key === 'hoof' ? this.coatMat : key === 'hair' ? this.hairMat : key === 'iron' ? this.iron : key === 'leather' ? this.leather : key === 'bone' ? this.bone : this.eyeMat;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = key !== 'eye'; mesh.receiveShadow = true;
        g.add(mesh);
      }
    }

    this.group.add(root);
    return { h, coat, root, fall, pivot, neck, neck2, head, ears, mane, tail, legs, eyes, cloth, tailA: 0.2, tailV: 0, tailS: 0, tailSV: 0, lastT: -1 };
  }

  /** Por quadro: posição e pose de cada cavalo (alpha interpola entre os dois últimos passos da sim). */
  sync(sim: Sim, alpha: number, t: number) {
    while (this.entries.length < sim.horses.length) this.entries.push(this.build(sim.horses[this.entries.length]));
    const pose = { hip: 0, knee: 0, fet: 0 };
    for (const e of this.entries) {
      const h = e.h;
      const dt = e.lastT < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, t - e.lastT));
      e.lastT = t;
      const lp = (a: number, b: number) => a + (b - a) * alpha;
      e.root.position.set(lp(h.prevPos.x, h.pos.x), lp(h.prevPos.y, h.pos.y), lp(h.prevPos.z, h.pos.z));
      let dy = h.yaw - h.prevYaw;
      if (dy > Math.PI) dy -= TAU; else if (dy < -Math.PI) dy += TAU;
      e.root.rotation.y = h.prevYaw + dy * alpha;
      const rear = lp(h.prevRear, h.rear), lean = lp(h.prevLean, h.lean), fallT = lp(h.prevFallT, h.fallT);
      const sp = Math.abs(h.speed);
      const ph = h.gaitPhase / TAU;
      const moving = h.gait > 0 && !h.dead;
      // mistura das andaduras pela velocidade (sem saltos na troca)
      const wWalk = moving ? 1 - smooth(2.6, 3.4, sp) : 0;
      const wTrot = moving ? smooth(2.6, 3.4, sp) * (1 - smooth(5.8, 6.6, sp)) : 0;
      const wCanter = moving ? smooth(5.8, 6.6, sp) * (1 - smooth(7.6, 8.6, sp)) : 0;
      const wGallop = moving ? smooth(7.6, 8.6, sp) : 0;
      const ampK = moving ? smooth(0.05, 0.9, sp) : 0;
      const gal = wCanter + wGallop;
      // corpo: inclinação da sim (balanço do galope + arranque/freada) e o sobe-e-desce da passada
      e.pivot.rotation.x = -rear * 0.85 + h.pitch();
      const crouch = h.crouch();
      e.pivot.position.y = 0.9 + h.bob() - crouch;
      e.fall.rotation.z = lean;
      if (fallT > 0) {
        const s = h.fallSide, th = fallT * Math.PI * 0.47;
        e.fall.position.set(s * 0.45 * (1 - Math.cos(th)) + s * Math.sin(th) * 0.1, -Math.sin(th) * 0.28, 0);
        e.fall.rotation.z = -s * th;
      } else e.fall.position.set(0, 0, 0);

      // pescoço e cabeça: aceno no passo (duas vezes por passada), firme no trote, vai e vem no galope; estica com a
      // velocidade, levanta na freada, baixa para pastar parado, joga para trás empinando; vira para dentro da curva
      const graze = !moving && h.state === 'stand' ? Math.max(0, Math.sin(t * 0.25 + h.id * 1.7) - 0.55) * 1.6 : 0;
      const hurt = Math.max(0, 1 - (h.time - h.hurtT) * 3);
      const nod = wWalk * Math.sin(ph * TAU * 2 + 0.6) * 0.07 * ampK + wTrot * Math.sin(ph * TAU * 2) * 0.02
        + gal * Math.sin(ph * TAU - 0.4) * 0.14;
      const surge = lp(h.prevSurge, h.surge);
      e.neck.rotation.x = graze * 0.75 + gal * 0.32 + wTrot * 0.08 + nod - rear * 0.5 - hurt * 0.45 + fallT * 0.6 - surge * 0.25;
      e.neck2.rotation.x = graze * 0.4 + gal * 0.12 + nod * 0.6 - rear * 0.2 - surge * 0.15;
      e.head.rotation.x = graze * 0.35 - gal * 0.25 + rear * 0.35 - hurt * 0.3 - nod * 0.5 + surge * 0.1;
      const look = h.yawRate * 0.22 + (moving ? 0 : Math.sin(t * 0.37 + h.id * 2.3) * 0.25 * (1 - graze));
      e.neck.rotation.y = look * 0.5;
      e.head.rotation.y = look * 0.6;
      e.head.rotation.z = -look * 0.3;
      // orelhas: viram de vez em quando; deitadas no galope, com dor e empinado
      for (let i = 0; i < 2; i++) {
        const tw = Math.max(0, Math.sin(t * 0.9 + h.id * 3.1 + i * 2.2) - 0.7) * 2.5;
        const back = Math.min(1, gal * 0.6 + hurt + rear);
        e.ears[i].rotation.x = -back * 0.9 + tw * 0.4;
        e.ears[i].rotation.y = (i ? -1 : 1) * tw * 0.6;
      }
      // crina: tremula com a velocidade e com o balanço do pescoço
      for (let i = 0; i < e.mane.length; i++) {
        const f = Math.sin(t * (6 + sp * 1.2) + i * 1.7) * Math.min(1, sp / 6) * 0.3 + Math.sin(t * 1.3 + i) * 0.05;
        e.mane[i].rotation.z = f - nod * 0.8;
        e.mane[i].rotation.x = Math.min(0.5, sp * 0.05);
      }
      // cauda: mola que levanta com a velocidade (bandeira no galope), balança com a passada e espanta mosca parado
      const want = 0.18 + Math.min(1, sp / 9) * 0.55 + gal * 0.35 + rear * 0.5 - h.pitch() * 2 + (h.dead ? -0.2 : 0);
      e.tailV += ((want - e.tailA) * 60 - e.tailV * 9) * dt;
      e.tailA += e.tailV * dt;
      const swish = !moving ? Math.max(0, Math.sin(t * 0.6 + h.id * 1.1) - 0.5) * Math.sin(t * 7) * 0.9 : Math.sin(ph * TAU) * 0.15 * ampK;
      e.tailSV += (((swish - h.yawRate * 0.25) - e.tailS) * 50 - e.tailSV * 7) * dt;
      e.tailS += e.tailSV * dt;
      for (let i = 0; i < e.tail.length; i++) {
        e.tail[i].rotation.x = i === 0 ? e.tailA : -e.tailA * 0.25 * i + Math.sin(t * 3 + i - sp) * 0.04 * Math.min(1, sp / 3);
        e.tail[i].rotation.z = e.tailS * (i === 0 ? 0.6 : 0.5);
      }

      // olhos de brasa (só o pesadelo)
      if (e.eyes) {
        const glow = h.dead ? 0.05 : 0.55 + 0.25 * Math.sin(t * 2.1 + h.id) + rear * 0.6 + hurt;
        e.eyes.color.setRGB(0.9 * glow, 0.12 * glow, 0.04 * glow);
      }
      if (e.cloth) e.cloth.rotation.x = Math.min(0.2, sp * 0.02);

      const back = h.speed < 0;
      const q = -rear * 0.85 + h.pitch();
      for (const L of e.legs) {
        pose.hip = 0; pose.knee = 0; pose.fet = 0;
        if (moving) {
          // altura do quadril sobre o chão com o corpo inclinado em volta do quadril de trás
          const zr = (L.front ? 0.5 : -0.62) + 0.55;
          const H = 0.9 + h.bob() - crouch + 0.12 * Math.cos(q) - zr * Math.sin(q);
          const raw = (k: GaitDef) => { const p = ph + k.off[L.i]; return back ? 1 - (p - Math.floor(p)) : p - Math.floor(p); };
          if (wWalk > 0) legPose(raw(WALK), WALK, L.front, H, q, pose, wWalk);
          if (wTrot > 0) legPose(raw(TROT), TROT, L.front, H, q, pose, wTrot);
          if (wCanter > 0) legPose(raw(CANTER), CANTER, L.front, H, q, pose, wCanter);
          if (wGallop > 0) legPose(raw(GALLOP), GALLOP, L.front, H, q, pose, wGallop);
          // começando a andar: mistura com a pata parada
          pose.hip *= ampK; pose.knee *= ampK; pose.fet *= ampK;
        } else if (!h.dead && !L.front) {
          // parado: descansa uma pata de trás (a ponta do casco no chão), troca de vez em quando
          const r = Math.sin(t * 0.07 + h.id) * (L.i === 2 ? 1 : -1);
          const w = smooth(0, 0.3, r);
          pose.knee = -0.25 * w; pose.fet = 0.5 * w; pose.hip = -0.05 * w;
        }
        // pose já em rotações (rotation.x positivo leva o que está abaixo para trás)
        let hip = pose.hip, knee = pose.knee, fet = pose.fet;
        if (L.front) {
          // empinado: as da frente dobram e pedalam no ar
          const kick = rear * (0.9 + Math.sin(h.time * 14 + L.side) * 0.5);
          hip -= rear * 0.5 + kick * 0.3;
          knee += rear * 1.7;
          fet += rear * 0.8;
        } else if (!moving) {
          // as de trás seguram o peso: compensam a inclinação do corpo e dobram o jarrete
          hip += rear * 0.85 - h.pitch();
          knee += rear * 0.38;
        }
        if (h.dead) { hip -= fallT * (L.front ? 0.5 : -0.4) * L.side * 0.4; knee += fallT * 0.3; }
        L.hip.rotation.x = hip;
        L.knee.rotation.x = knee;
        L.fet.rotation.x = fet;
      }
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.entries = [];
  }
}

function frac(x: number) { return x - Math.floor(x); }

/** curva por pontos (z crescente), interpolação suave */
function curve(pts: [number, number][], z: number): number {
  if (z <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (z <= pts[i][0]) {
      const [z0, a] = pts[i - 1], [z1, b] = pts[i];
      const t = (z - z0) / (z1 - z0), e = t * t * (3 - 2 * t);
      return a + (b - a) * e;
    }
  }
  return pts[pts.length - 1][1];
}

/**
 * Tronco do cavalo como um tubo de seções (frente +z, chão em y = 0): linha do dorso (garupa alta, lombo, sela,
 * cernelha), linha de baixo (nádegas, flanco, barriga, cilha, peito) e largura; seção mais estreita no dorso.
 */
function trunkGeometry(): THREE.BufferGeometry {
  const TOP: [number, number][] = [[-0.98, 1.0], [-0.93, 1.16], [-0.84, 1.25], [-0.68, 1.3], [-0.52, 1.31], [-0.34, 1.27], [-0.12, 1.235], [0.1, 1.25], [0.3, 1.33], [0.44, 1.335], [0.58, 1.24], [0.7, 1.1], [0.79, 0.96]];
  const BOT: [number, number][] = [[-0.98, 0.94], [-0.93, 0.82], [-0.84, 0.76], [-0.7, 0.78], [-0.55, 0.79], [-0.4, 0.75], [-0.2, 0.68], [0.05, 0.635], [0.3, 0.64], [0.5, 0.7], [0.66, 0.8], [0.79, 0.9]];
  const WID: [number, number][] = [[-0.98, 0.05], [-0.94, 0.14], [-0.86, 0.2], [-0.7, 0.23], [-0.52, 0.235], [-0.34, 0.225], [-0.1, 0.25], [0.12, 0.255], [0.3, 0.235], [0.46, 0.2], [0.62, 0.18], [0.72, 0.14], [0.79, 0.05]];
  const NZ = 30, NR = 22;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NZ; i++) {
    const u = i / NZ, z = -0.98 + u * 1.77;
    const top = curve(TOP, z), bot = curve(BOT, z), w = curve(WID, z);
    const yc = (top + bot) / 2, hh = (top - bot) / 2;
    for (let j = 0; j <= NR; j++) {
      // costura embaixo da barriga
      const a = -Math.PI / 2 + (j / NR) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      // superelipse (mais cheia que elipse) e o dorso mais estreito que a barriga
      const ex = Math.sign(c) * Math.pow(Math.abs(c), 0.88), ey = Math.sign(sn) * Math.pow(Math.abs(sn), 0.9);
      const taper = 1 - 0.28 * Math.max(0, sn) * Math.max(0, sn);
      pos.push(ex * w * taper, yc + ey * hh, z);
      nor.push(0, 0, 0);
      uv.push(j / NR, u);
    }
  }
  const row = NR + 1;
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NR; j++) {
    const a = i * row + j, b = a + row;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // as pontas do tubo fecham num ponto de largura quase nula: basta a normal apontar para fora
  return g;
}
