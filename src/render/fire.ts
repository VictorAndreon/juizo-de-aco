// Fogo das tochas, braseiros e incêndios: línguas de chama e brasas subindo, tudo calculado na GPU
// (cada partícula nasce, sobe e morre num ciclo próprio pelo tempo; a CPU só passa a orientação da câmera).
import * as THREE from 'three/webgpu';
import { instancedBufferAttribute, uniform, time, fract, sin, vec3, vec2, float, mix, smoothstep, uv, texture, positionLocal, pow } from 'three/tsl';
import type { LightDef } from '../sim/world/types.ts';
import { tex } from './materials.ts';
import { effectOutputs } from './gfx.ts';

export class Fires {
  readonly mesh: THREE.InstancedMesh;
  private uRight = uniform(new THREE.Vector3(1, 0, 0));
  private uUp = uniform(new THREE.Vector3(0, 1, 0));

  constructor(scene: THREE.Scene, defs: LightDef[], scale: number) {
    const q = Math.max(0.5, Math.min(1.5, scale));
    const items: number[][] = [];
    const add = (d: LightDef, flames: number, embers: number, size: number, height: number, spread: number) => {
      for (let i = 0; i < Math.round(flames * q); i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
        items.push([d.pos.x + Math.cos(a) * r, d.pos.y - 0.12, d.pos.z + Math.sin(a) * r, Math.random(), size * (0.7 + Math.random() * 0.6), height * (0.7 + Math.random() * 0.6), 1.3 + Math.random() * 1.1, 0]);
      }
      for (let i = 0; i < Math.round(embers * q); i++) {
        items.push([d.pos.x + (Math.random() - 0.5) * spread, d.pos.y, d.pos.z + (Math.random() - 0.5) * spread, Math.random(), 0.018 + Math.random() * 0.014, height * 4, 0.35 + Math.random() * 0.35, 1]);
      }
    };
    for (const d of defs) {
      if (d.kind === 'torch') add(d, 10, 2, 0.21, 0.34, 0.04);
      else if (d.kind === 'brazier') add(d, 22, 8, 0.3, 0.6, 0.22);
      else if (d.kind === 'fire') add(d, 30, 12, 0.5, 1.1, 0.7);
    }
    const n = Math.max(1, items.length);
    const A = new Float32Array(n * 4), Bf = new Float32Array(n * 4);
    items.forEach((it, i) => { A.set(it.slice(0, 4), i * 4); Bf.set(it.slice(4, 8), i * 4); });
    const geo = new THREE.PlaneGeometry(1, 1);
    const attrA = new THREE.InstancedBufferAttribute(A, 4), attrB = new THREE.InstancedBufferAttribute(Bf, 4);
    const a = instancedBufferAttribute(attrA, 'vec4') as any;
    const b = instancedBufferAttribute(attrB, 'vec4') as any;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const ember = b.w;
    const seed = a.w;
    const life = fract(time.mul(b.z).add(seed));
    // chama: sobe rápido e afina; brasa: sobe longe balançando
    const rise = mix(pow(life, float(0.8)).mul(b.y), life.mul(b.y), ember);
    const sway = mix(float(0.035), float(0.25), ember).mul(life);
    const ox = sin(time.mul(6.3).add(seed.mul(40))).mul(sway);
    const oz = sin(time.mul(5.1).add(seed.mul(23))).mul(sway);
    const center = vec3(a.x.add(ox), a.y.add(rise), a.z.add(oz));
    const grow = smoothstep(0, 0.12, life);
    const size = b.x.mul(mix(float(1).sub(life.mul(0.75)).mul(grow), float(1), ember));
    const stretch = mix(float(1.7), float(1), ember);
    mat.positionNode = center.add(this.uRight.mul(positionLocal.x.mul(size))).add(this.uUp.mul(positionLocal.y.mul(size).mul(stretch)));
    const hot = vec3(1.0, 0.72, 0.36).mul(1.9), mid = vec3(1.0, 0.36, 0.06).mul(1.5), cool = vec3(0.45, 0.06, 0.02);
    const col = mix(mix(hot, mid, smoothstep(0, 0.45, life)), cool, smoothstep(0.45, 1, life));
    const p = uv().sub(0.5).mul(vec2(2, 2));
    const shape = float(1).sub(smoothstep(0.15, 1, p.length()));
    const flick = texture(tex('noise_rgba'), uv().mul(0.6).add(vec2(seed, time.mul(-1.6)))).r.mul(0.7).add(0.45);
    mat.colorNode = mix(col, vec3(1.0, 0.55, 0.2).mul(3), ember);
    mat.opacityNode = shape.mul(mix(pow(float(1).sub(life), float(1.3)).mul(flick).mul(0.75), float(1).sub(life), ember));
    mat.mrtNode = effectOutputs();
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    if (!items.length) this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }

  update(cam: THREE.Camera) {
    const e = cam.matrixWorld.elements;
    this.uRight.value.set(e[0], e[1], e[2]);
    this.uUp.value.set(e[4], e[5], e[6]);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
