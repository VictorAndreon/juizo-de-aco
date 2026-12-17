// Cavalos de guerra, visual sombrio: pelagem quase preta, testeira de ferro em forma de caveira com chifre,
// olhos de brasa, crina e cauda longas, manta esfarrapada e sela de couro escuro.
// Só lê `sim.horses`: posição, rumo, andamento (fase da passada), empinada, inclinação na curva e queda ao morrer.
import * as THREE from 'three/webgpu';
import type { Sim } from '../sim/sim.ts';
import type { Horse } from '../sim/horse.ts';
import { HORSE } from '../sim/horse.ts';
import { surfaceMaterial } from './materials.ts';

/** pelagens (por `look`): negro, castanho-escuro, cinza-cinza de cinzas, negro avermelhado */
const COATS = [0x0d0c0e, 0x1a110c, 0x26252a, 0x170b0b];
/** mantas: preta, carmim queimado, preta, verde-musgo morto */
const CLOTHS = [0x141113, 0x2c0a0c, 0x18151a, 0x1a1e14];

const TAU = Math.PI * 2;
/** desvio de fase de cada pata [diant. esq., diant. dir., tras. esq., tras. dir.] por andamento */
const PHASE: Record<number, number[]> = {
  1: [0.25, 0.75, 0, 0.5], // passo: lateral em quatro tempos
  2: [0, 0.5, 0.5, 0], // trote: diagonais juntas
  3: [0.38, 0.48, 0, 0.1], // galope: as de trás empurram, as da frente recebem
};
const AMP = [0, 0.32, 0.5, 0.82];

interface Leg { hip: THREE.Group; knee: THREE.Group; front: boolean; side: number }

interface Entry {
  h: Horse;
  root: THREE.Group;
  fall: THREE.Group;
  body: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  legs: Leg[];
  eyes: THREE.MeshBasicNodeMaterial;
  cloth: THREE.Mesh;
}

export class HorsesView {
  readonly group = new THREE.Group();
  private entries: Entry[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly iron = surfaceMaterial('metal', { scale: 0.6, tint: 0x2b2724 });
  private readonly bone = surfaceMaterial('plaster', { scale: 0.5, tint: 0x8c8274 });
  private readonly leather = surfaceMaterial('wood', { scale: 0.7, tint: 0x24170f });

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T { this.geos.push(g); return g; }
  private mat<T extends THREE.Material>(m: T): T { this.mats.push(m); return m; }

  private mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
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
      // a barra (embaixo) desce em tiras irregulares
      if (y < -0.3) {
        const a = Math.atan2(p.getZ(i), p.getX(i));
        const k = Math.round(((a + Math.PI) / TAU) * 28);
        p.setY(i, y - cut[k % 29]);
      }
    }
    g.computeVertexNormals();
    return g;
  }

  private build(h: Horse): Entry {
    const coat = this.mat(new THREE.MeshStandardNodeMaterial({ color: COATS[h.look % COATS.length], roughness: 0.48, metalness: 0.05 }));
    const mane = this.mat(new THREE.MeshStandardNodeMaterial({ color: 0x060506, roughness: 0.9, metalness: 0 }));
    const clothMat = this.mat(new THREE.MeshStandardNodeMaterial({ color: CLOTHS[h.look % CLOTHS.length], roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
    const eyes = this.mat(new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0.9, 0.12, 0.04) }));
    const sph = this.geo(new THREE.SphereGeometry(1, 16, 12));
    const cyl = this.geo(new THREE.CylinderGeometry(1, 0.8, 1, 10));
    const cone = this.geo(new THREE.ConeGeometry(1, 1, 8));
    const box = this.geo(new THREE.BoxGeometry(1, 1, 1));

    const root = new THREE.Group();
    const fall = new THREE.Group();
    root.add(fall);
    // corpo gira (empinar) em volta do quadril de trás
    const hipZ = -0.55, hipY = 0.9;
    const pivot = new THREE.Group();
    pivot.position.set(0, hipY, hipZ);
    fall.add(pivot);
    const body = new THREE.Group();
    body.position.set(0, -hipY, -hipZ);
    pivot.add(body);

    // tronco: barril, peito e anca
    this.mesh(body, sph, coat, 0, 0.93, 0, 0.36, 0.31, 0.78);
    this.mesh(body, sph, coat, 0, 0.98, 0.52, 0.38, 0.36, 0.36);
    this.mesh(body, sph, coat, 0, 1.0, -0.56, 0.4, 0.34, 0.4);
    // sela e manta
    this.mesh(body, box, this.leather, 0, 1.26, HORSE.saddleZ, 0.42, 0.08, 0.5);
    this.mesh(body, box, this.leather, 0, 1.3, HORSE.saddleZ - 0.24, 0.3, 0.12, 0.06);
    this.mesh(body, box, this.leather, 0, 1.27, HORSE.saddleZ + 0.24, 0.26, 0.1, 0.05);
    const cloth = this.mesh(body, this.geo(this.clothGeometry(h.id + 1)), clothMat, 0, 0.98, -0.12, 0.82, 1, 1.75);
    cloth.scale.set(0.78, 0.62, 1.55);
    cloth.position.set(0, 0.96, -0.1);
    // peitoral de ferro com rebites
    this.mesh(body, sph, this.iron, 0, 0.98, 0.72, 0.33, 0.3, 0.18);

    // pescoço e cabeça
    const neck = new THREE.Group();
    neck.position.set(0, 1.12, 0.66);
    body.add(neck);
    const nk = this.mesh(neck, cyl, coat, 0, 0.32, 0.12, 0.17, 0.7, 0.21);
    nk.rotation.x = 0.5;
    for (let i = 0; i < 7; i++) {
      const m = this.mesh(neck, box, mane, 0, 0.12 + i * 0.09, -0.06 + i * 0.045, 0.05, 0.22 + (i % 2) * 0.08, 0.07);
      m.rotation.x = -0.4;
    }
    const head = new THREE.Group();
    head.position.set(0, 0.64, 0.3);
    neck.add(head);
    // cabeça comprida apontando para a frente e para baixo
    const hd = this.mesh(head, sph, coat, 0, -0.05, 0.22, 0.13, 0.15, 0.32);
    hd.rotation.x = 0.55;
    this.mesh(head, sph, coat, 0, -0.22, 0.42, 0.1, 0.09, 0.12);
    // orelhas
    for (const s of [-1, 1]) {
      const e = this.mesh(head, cone, coat, s * 0.07, 0.15, 0.02, 0.035, 0.14, 0.03);
      e.rotation.z = -s * 0.25;
    }
    // testeira: placa de ferro e uma máscara de osso com chifre
    const plate = this.mesh(head, box, this.iron, 0, 0.0, 0.33, 0.2, 0.09, 0.34);
    plate.rotation.x = 0.55;
    const skull = this.mesh(head, sph, this.bone, 0, 0.04, 0.2, 0.12, 0.08, 0.13);
    skull.rotation.x = 0.4;
    const horn = this.mesh(head, cone, this.iron, 0, 0.18, 0.18, 0.04, 0.24, 0.04);
    horn.rotation.x = 0.5;
    for (const s of [-1, 1]) {
      // órbitas fundas com brasa dentro
      this.mesh(head, sph, mane, s * 0.11, 0.0, 0.18, 0.04, 0.04, 0.04);
      this.mesh(head, sph, eyes, s * 0.125, 0.0, 0.19, 0.022, 0.022, 0.022);
    }
    // rédeas
    const rein = this.mesh(head, box, this.leather, 0, -0.18, 0.35, 0.26, 0.02, 0.02);
    rein.rotation.x = 0.4;

    // cauda: tiras longas que balançam
    const tail = new THREE.Group();
    tail.position.set(0, 1.12, -0.92);
    body.add(tail);
    for (let i = 0; i < 5; i++) {
      const m = this.mesh(tail, box, mane, (i - 2) * 0.03, -0.34, -0.08 - (i % 2) * 0.03, 0.05, 0.72 + (i % 3) * 0.1, 0.05);
      m.rotation.x = 0.25;
    }

    // patas: quadril/ombro → joelho/jarrete → casco
    const legs: Leg[] = [];
    for (const [front, side, z] of [[true, 1, 0.5], [true, -1, 0.5], [false, 1, -0.6], [false, -1, -0.6]] as [boolean, number, number][]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.2, 0.86, z);
      body.add(hip);
      this.mesh(hip, cyl, coat, 0, -0.2, 0, 0.1, 0.44, 0.12);
      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);
      this.mesh(knee, cyl, coat, 0, -0.19, 0, 0.06, 0.38, 0.065);
      // boleto peludo e casco com ferradura
      this.mesh(knee, cyl, mane, 0, -0.32, 0, 0.075, 0.12, 0.08);
      this.mesh(knee, cyl, this.iron, 0, -0.41, 0.015, 0.075, 0.06, 0.085);
      legs.push({ hip, knee, front, side });
    }

    this.group.add(root);
    return { h, root, fall, body: pivot, neck, head, tail, legs, eyes, cloth };
  }

  /** Por quadro: posição e pose de cada cavalo (alpha interpola entre os dois últimos passos da sim). */
  sync(sim: Sim, alpha: number, t: number) {
    while (this.entries.length < sim.horses.length) this.entries.push(this.build(sim.horses[this.entries.length]));
    for (const e of this.entries) {
      const h = e.h;
      const lp = (a: number, b: number) => a + (b - a) * alpha;
      e.root.position.set(lp(h.prevPos.x, h.pos.x), lp(h.prevPos.y, h.pos.y), lp(h.prevPos.z, h.pos.z));
      let dy = h.yaw - h.prevYaw;
      if (dy > Math.PI) dy -= TAU; else if (dy < -Math.PI) dy += TAU;
      e.root.rotation.y = h.prevYaw + dy * alpha;
      const rear = lp(h.prevRear, h.rear), lean = lp(h.prevLean, h.lean), fallT = lp(h.prevFallT, h.fallT);
      const ph = h.gaitPhase, gait = h.gait, amp = AMP[gait];
      const gal = gait === 3 ? 1 : 0;
      // galope balança o corpo para a frente e para trás; o trote sacode
      const rock = gal * Math.sin(ph) * 0.07;
      e.body.rotation.x = -rear * 0.85 + rock;
      e.body.position.y = 0.9 + h.bob() * 0.6;
      e.fall.rotation.z = lean;
      // morte: tomba para o lado em volta do casco de fora
      if (fallT > 0) {
        const s = h.fallSide, th = fallT * Math.PI * 0.47;
        e.fall.position.set(s * 0.45 * (1 - Math.cos(th)) + s * Math.sin(th) * 0.1, -Math.sin(th) * 0.28, 0);
        e.fall.rotation.z = -s * th;
      } else e.fall.position.set(0, 0, 0);
      // pescoço: no galope estica, parado baixa a cabeça às vezes; empinado joga para trás
      const graze = gait === 0 && h.state === 'stand' ? Math.max(0, Math.sin(t * 0.3 + h.id * 1.7) - 0.6) * 1.2 : 0;
      const hurt = Math.max(0, 1 - (h.time - h.hurtT) * 3);
      e.neck.rotation.x = graze * 0.8 + gal * 0.3 + Math.sin(ph * (gait === 2 ? 2 : 1)) * amp * 0.12 - rear * 0.45 - hurt * 0.5 + fallT * 0.6;
      e.head.rotation.x = graze * 0.5 - gal * 0.2 + rear * 0.3 - hurt * 0.3;
      e.head.rotation.y = Math.sin(t * 0.7 + h.id) * 0.08 * (gait === 0 ? 1 : 0.2);
      e.tail.rotation.x = 0.15 + gal * 0.7 + (gait > 0 ? 0.2 : 0) + rear * 0.4;
      e.tail.rotation.z = Math.sin(t * 2.3 + h.id) * 0.1 + Math.sin(ph * 2) * amp * 0.1;
      // olhos: brasa que pulsa, mais forte com dor ou empinado; apagam ao morrer
      const glow = h.dead ? 0.05 : 0.55 + 0.25 * Math.sin(t * 2.1 + h.id) + rear * 0.6 + hurt;
      e.eyes.color.setRGB(0.9 * glow, 0.12 * glow, 0.04 * glow);
      // manta ondula com o vento da corrida
      e.cloth.rotation.x = -Math.min(0.25, Math.abs(h.speed) * 0.025);
      for (const L of e.legs) {
        let hip = 0, knee = 0;
        if (gait > 0 && !h.dead) {
          const a = (ph / TAU + PHASE[gait][(L.front ? 0 : 2) + (L.side > 0 ? 0 : 1)]) * TAU;
          hip = Math.sin(a) * amp;
          // dobra na volta (pata no ar); joelho da frente dobra para trás, jarrete para a frente
          const lift = Math.max(0, Math.cos(a)) * amp * 1.4;
          knee = L.front ? lift : -lift * 0.8;
        }
        if (L.front) {
          // empinado: as da frente pedalam no ar
          const kick = rear * (0.9 + Math.sin(h.time * 14 + L.side) * 0.5);
          hip += rear * 0.4 + kick * 0.3;
          knee += rear * 1.6;
        } else {
          // as de trás seguram o peso: compensam a inclinação do corpo
          hip += -rear * 0.85 + rock;
          knee += -rear * 0.35;
        }
        if (h.dead) { hip += fallT * (L.front ? 0.5 : -0.4) * L.side * 0.4; knee += fallT * 0.3; }
        // rotation.x positivo leva o casco para trás (a pata aponta para baixo, -Y)
        L.hip.rotation.x = -hip;
        L.knee.rotation.x = knee;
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
