// Efeitos de impacto: faíscas (riscos aditivos HDR que o bloom pega) e clarão de luz. O sangue fica em gore.ts.
// Só reage aos SimEvents; nunca escreve na sim. Partículas na CPU num único LineSegments por tipo (1 draw call cada).
import * as THREE from 'three/webgpu';
import type { SimEvent } from '../sim/events.ts';
import { effectOutputs, type Gfx } from './gfx.ts';

interface Pool {
  n: number;
  pos: Float32Array; vel: Float32Array; life: Float32Array; max: Float32Array; seed: Float32Array;
  geo: THREE.BufferGeometry; vp: Float32Array; vc: Float32Array; mesh: THREE.LineSegments; next: number;
}

function makePool(n: number, additive: boolean): Pool {
  const geo = new THREE.BufferGeometry();
  const vp = new Float32Array(n * 6), vc = new Float32Array(n * 6);
  geo.setAttribute('position', new THREE.BufferAttribute(vp, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(vc, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.LineBasicNodeMaterial({ vertexColors: true, transparent: additive, depthWrite: !additive });
  if (additive) { mat.blending = THREE.AdditiveBlending; mat.mrtNode = effectOutputs(); }
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.frustumCulled = false;
  return {
    n, pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n).fill(1),
    seed: new Float32Array(n), geo, vp, vc, mesh, next: 0,
  };
}

/** Gerador simples só para o visual (não é a sim: pode ser Math.random). */
const rnd = Math.random;

export class Fx {
  private sparks: Pool;
  private drops: Pool;
  /** altura do chão (terreno) */
  groundAt: (x: number, z: number) => number = () => 0;
  private flash: THREE.PointLight;
  private flashT = 0;
  private flashI = 0;

  constructor(gfx: Gfx) {
    const k = Math.max(0.25, gfx.preset.particleScale);
    this.sparks = makePool(Math.round(420 * k), true);
    gfx.scene.add(this.sparks.mesh);
    this.drops = makePool(Math.round(160 * k), false);
    gfx.scene.add(this.drops.mesh);
    this.flash = new THREE.PointLight(0xffc070, 0, 6, 2);
    this.flash.castShadow = false;
    // no Mínimo nenhuma luz pontual: cada uma pesa em todo pixel iluminado (fica fora da cena, sem custo)
    if (gfx.preset.maxPointLights > 0) gfx.scene.add(this.flash);
  }

  private emit(p: Pool, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const i = p.next; p.next = (p.next + 1) % p.n;
    p.pos[i * 3] = x; p.pos[i * 3 + 1] = y; p.pos[i * 3 + 2] = z;
    p.vel[i * 3] = vx; p.vel[i * 3 + 1] = vy; p.vel[i * 3 + 2] = vz;
    p.life[i] = life; p.max[i] = life; p.seed[i] = rnd();
  }

  dispose() {
    this.sparks.mesh.removeFromParent(); this.sparks.mesh.geometry.dispose();
    this.drops.mesh.removeFromParent(); this.drops.mesh.geometry.dispose();
    this.flash.removeFromParent();
  }

  /** Faíscas saindo do ponto, espalhadas em volta da normal/reflexão. */
  sparksAt(pos: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const s = speed * (0.35 + rnd() * 0.9);
      const vx = dir.x * s * 0.6 + (rnd() - 0.5) * s, vy = dir.y * s * 0.6 + (rnd() - 0.2) * s * 0.9, vz = dir.z * s * 0.6 + (rnd() - 0.5) * s;
      this.emit(this.sparks, pos.x, pos.y, pos.z, vx, vy, vz, 0.18 + rnd() * 0.45);
    }
    this.flashAt(pos, Math.min(9, 2 + count * 0.25));
  }

  flashAt(pos: { x: number; y: number; z: number }, intensity: number) {
    if (intensity < this.flashI * (1 - this.flashT / 0.09)) return;
    this.flash.position.set(pos.x, pos.y, pos.z);
    this.flashI = intensity; this.flashT = 0;
  }

  onEvents(events: SimEvent[]) {
    for (const e of events) {
      if (e.type === 'hit') {
        if (e.spark) this.sparksAt(e.pos, reflect(e.dir), Math.round(10 + Math.min(40, e.speed * 2)), 2.5 + e.speed * 0.35);
      } else if (e.type === 'footstep' && e.surface === 'water') {
        // respingo do pé na água rasa
        for (let i = 0; i < 9; i++) {
          const a = rnd() * 6.28, sp = 0.6 + rnd() * 1.2;
          this.emit(this.drops, e.pos.x, e.pos.y + 0.05, e.pos.z, Math.cos(a) * sp, 1.4 + rnd() * 1.6, Math.sin(a) * sp, 0.35 + rnd() * 0.3);
        }
      } else if (e.type === 'clash') {
        this.sparksAt(e.pos, { x: 0, y: 0.5, z: 0 }, Math.round(14 + Math.min(40, e.speed * 2.2)), 3 + e.speed * 0.3);
      } else if (e.type === 'parry') {
        // aparo: chuveiro de faíscas maior e clarão mais forte (perfeito: anel de faíscas em volta do ponto)
        this.sparksAt(e.pos, { x: 0, y: 0.7, z: 0 }, e.perfect ? 70 : 34, e.perfect ? 9 : 6);
        if (e.perfect) {
          for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2, sp = 5 + rnd() * 2;
            this.emit(this.sparks, e.pos.x, e.pos.y, e.pos.z, Math.cos(a) * sp, Math.sin(a) * sp * 0.8 + 1, (rnd() - 0.5) * 2, 0.12 + rnd() * 0.12);
          }
        }
        this.flashAt(e.pos, e.perfect ? 16 : 11);
      }
    }
  }

  update(dt: number) {
    // clarão
    if (this.flashI > 0) {
      this.flashT += dt;
      const f = Math.max(0, 1 - this.flashT / 0.09);
      this.flash.intensity = this.flashI * f * f;
      if (f <= 0) this.flashI = 0;
    } else this.flash.intensity = 0;
    this.stepPool(this.sparks, dt, true);
    this.stepPool(this.drops, dt, false, true);
  }

  private stepPool(p: Pool, dt: number, spark: boolean, water = false) {
    const drag = spark ? 2.2 : 0.6;
    let any = false;
    for (let i = 0; i < p.n; i++) {
      const o = i * 6;
      if (p.life[i] <= 0) {
        if (p.vp[o] !== 0 || p.vp[o + 3] !== 0) { p.vp.fill(0, o, o + 6); p.vc.fill(0, o, o + 6); any = true; }
        continue;
      }
      any = true;
      p.life[i] -= dt;
      const j = i * 3;
      const vx = p.vel[j], vy = p.vel[j + 1], vz = p.vel[j + 2];
      const d = Math.exp(-drag * dt);
      p.vel[j] = vx * d; p.vel[j + 1] = (vy - 9.8 * dt) * d; p.vel[j + 2] = vz * d;
      p.pos[j] += p.vel[j] * dt; p.pos[j + 1] += p.vel[j + 1] * dt; p.pos[j + 2] += p.vel[j + 2] * dt;
      const gy = this.groundAt(p.pos[j], p.pos[j + 2]) + 0.01;
      if (p.pos[j + 1] < gy) {
        // chão: faísca quica e morre; gota para
        p.pos[j + 1] = gy;
        if (spark) { p.vel[j + 1] *= -0.3; p.vel[j] *= 0.5; p.vel[j + 2] *= 0.5; } else { p.vel[j] = p.vel[j + 1] = p.vel[j + 2] = 0; if (water) p.life[i] = 0; }
      }
      const t = Math.max(0, p.life[i] / p.max[i]);
      const len = spark ? 0.022 : 0.012;
      p.vp[o] = p.pos[j]; p.vp[o + 1] = p.pos[j + 1]; p.vp[o + 2] = p.pos[j + 2];
      p.vp[o + 3] = p.pos[j] - p.vel[j] * len; p.vp[o + 4] = p.pos[j + 1] - p.vel[j + 1] * len - (spark ? 0 : 0.006); p.vp[o + 5] = p.pos[j + 2] - p.vel[j + 2] * len;
      if (spark) {
        // branco-amarelo quente esfriando para laranja; HDR para o bloom
        const h = t * t;
        const r = 1.2 + 5 * h, g = 0.35 + 3.6 * h * h, b = 0.06 + 1.6 * h * h * h;
        const a = Math.min(1, t * 3);
        p.vc[o] = r * a; p.vc[o + 1] = g * a; p.vc[o + 2] = b * a;
        p.vc[o + 3] = r * a * 0.35; p.vc[o + 4] = g * a * 0.25; p.vc[o + 5] = b * a * 0.2;
      } else if (water) {
        const s = (0.5 + p.seed[i] * 0.4) * Math.min(1, t * 2);
        p.vc[o] = 0.42 * s; p.vc[o + 1] = 0.46 * s; p.vc[o + 2] = 0.5 * s;
        p.vc[o + 3] = 0.3 * s; p.vc[o + 4] = 0.33 * s; p.vc[o + 5] = 0.36 * s;
      } else {
        const s = 0.75 + p.seed[i] * 0.5;
        p.vc[o] = 0.3 * s; p.vc[o + 1] = 0.015 * s; p.vc[o + 2] = 0.012 * s;
        p.vc[o + 3] = 0.22 * s; p.vc[o + 4] = 0.01 * s; p.vc[o + 5] = 0.01 * s;
      }
    }
    if (any) {
      (p.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (p.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}

function reflect(d: { x: number; y: number; z: number }) {
  return { x: -d.x * 0.5, y: Math.abs(d.y) * 0.5 + 0.4, z: -d.z * 0.5 };
}
