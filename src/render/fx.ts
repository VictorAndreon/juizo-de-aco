// Efeitos de impacto: faíscas (riscos aditivos HDR que o bloom pega), gotas de sangue e clarão de luz.
// Só reage aos SimEvents; nunca escreve na sim. Partículas na CPU num único LineSegments por tipo (1 draw call cada).
import * as THREE from 'three/webgpu';
import type { SimEvent } from '../sim/events.ts';
import type { Gfx } from './gfx.ts';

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
  if (additive) mat.blending = THREE.AdditiveBlending;
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.frustumCulled = false;
  return {
    n, pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), life: new Float32Array(n), max: new Float32Array(n).fill(1),
    seed: new Float32Array(n), geo, vp, vc, mesh, next: 0,
  };
}

/** Gerador simples só para o visual (não é a sim: pode ser Math.random). */
const rnd = Math.random;

/** Gotas de sangue: esferas instanciadas esticadas na direção do movimento. */
class Drops {
  readonly n: number;
  readonly mesh: THREE.InstancedMesh;
  readonly pos: Float32Array; readonly vel: Float32Array; readonly life: Float32Array; readonly size: Float32Array;
  next = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private sc = new THREE.Vector3(); private p = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0); private v = new THREE.Vector3();
  constructor(n: number) {
    this.n = n;
    const mat = new THREE.MeshStandardNodeMaterial({ color: 0x7a0707, roughness: 0.22, metalness: 0, emissive: 0x1a0000 });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.size = new Float32Array(n);
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.m);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.size[i] = size;
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        if (this.size[i] > 0) { this.size[i] = 0; this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); any = true; }
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const j = i * 3;
      const onGround = this.pos[j + 1] <= 0.012;
      if (!onGround) {
        this.vel[j + 1] -= 9.8 * dt;
        const d = Math.exp(-0.4 * dt);
        this.vel[j] *= d; this.vel[j + 1] *= d; this.vel[j + 2] *= d;
        this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
        if (this.pos[j + 1] <= 0.012) { this.pos[j + 1] = 0.006; this.vel[j] = this.vel[j + 1] = this.vel[j + 2] = 0; }
      }
      const r = this.size[i] * Math.min(1, this.life[i] * 2 + 0.3);
      this.v.set(this.vel[j], this.vel[j + 1], this.vel[j + 2]);
      const sp = this.v.length();
      if (onGround || sp < 0.05) { this.q.identity(); this.sc.set(r * 2.2, r * 0.25, r * 2.2); }
      else { this.q.setFromUnitVectors(this.up, this.v.multiplyScalar(1 / sp)); this.sc.set(r, r * (1 + Math.min(4, sp * 0.5)), r); }
      this.p.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]);
      this.m.compose(this.p, this.q, this.sc);
      this.mesh.setMatrixAt(i, this.m);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class Fx {
  private sparks: Pool;
  private blood: Drops;
  private flash: THREE.PointLight;
  private flashT = 0;
  private flashI = 0;

  constructor(gfx: Gfx) {
    const k = Math.max(0.4, gfx.preset.particleScale);
    this.sparks = makePool(Math.round(420 * k), true);
    this.blood = new Drops(Math.round(600 * k));
    gfx.scene.add(this.sparks.mesh, this.blood.mesh);
    this.flash = new THREE.PointLight(0xffc070, 0, 6, 2);
    this.flash.castShadow = false;
    gfx.scene.add(this.flash);
  }

  private emit(p: Pool, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) {
    const i = p.next; p.next = (p.next + 1) % p.n;
    p.pos[i * 3] = x; p.pos[i * 3 + 1] = y; p.pos[i * 3 + 2] = z;
    p.vel[i * 3] = vx; p.vel[i * 3 + 1] = vy; p.vel[i * 3 + 2] = vz;
    p.life[i] = life; p.max[i] = life; p.seed[i] = rnd();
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

  /** Gotas de sangue: jato na direção do golpe e respingo. */
  bloodAt(pos: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const s = speed * (0.2 + rnd() * 0.8);
      const vx = dir.x * s + (rnd() - 0.5) * s * 0.8, vy = dir.y * s + rnd() * s * 0.6, vz = dir.z * s + (rnd() - 0.5) * s * 0.8;
      this.blood.emit(pos.x, pos.y, pos.z, vx, vy, vz, 2.5 + rnd() * 3, 0.006 + rnd() * rnd() * 0.016);
    }
  }

  flashAt(pos: { x: number; y: number; z: number }, intensity: number) {
    if (intensity < this.flashI * (1 - this.flashT / 0.09)) return;
    this.flash.position.set(pos.x, pos.y, pos.z);
    this.flashI = intensity; this.flashT = 0;
  }

  onEvents(events: SimEvent[]) {
    for (const e of events) {
      if (e.type === 'hit') {
        const n = { x: -e.dir.x, y: -e.dir.y + 0.3, z: -e.dir.z };
        if (e.spark) this.sparksAt(e.pos, reflect(e.dir), Math.round(10 + Math.min(40, e.speed * 2)), 2.5 + e.speed * 0.35);
        if (!e.deflected && e.damage > 2 && (e.armorLayer === 'gambeson' || e.gap || e.bleed > 0)) {
          this.bloodAt(e.pos, { x: e.dir.x * 0.6 + n.x * 0.4, y: 0.3, z: e.dir.z * 0.6 + n.z * 0.4 }, Math.round(8 + Math.min(70, e.damage * 1.6)), 1.5 + e.speed * 0.18);
        }
      } else if (e.type === 'clash') {
        this.sparksAt(e.pos, { x: 0, y: 0.5, z: 0 }, Math.round(14 + Math.min(40, e.speed * 2.2)), 3 + e.speed * 0.3);
      } else if (e.type === 'sever') {
        this.bloodAt(e.pos, { x: e.dir.x * 0.4, y: 0.7, z: e.dir.z * 0.4 }, 120, 4);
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
    this.blood.update(dt);
  }

  private stepPool(p: Pool, dt: number, spark: boolean) {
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
      if (p.pos[j + 1] < 0.01) {
        // chão: faísca quica e morre; sangue para
        p.pos[j + 1] = 0.01;
        if (spark) { p.vel[j + 1] *= -0.3; p.vel[j] *= 0.5; p.vel[j + 2] *= 0.5; } else { p.vel[j] = p.vel[j + 1] = p.vel[j + 2] = 0; }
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
