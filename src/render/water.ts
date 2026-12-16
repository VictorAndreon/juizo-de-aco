// Rio raso: fita de água ao longo da linha central, escura, com correnteza, ondinhas e a chuva picotando a superfície.
// Opaca (barata): a cor funda e o reflexo do céu/fogo fazem o trabalho; no Alto o SSR reflete o resto.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, vec4, float, mix, time, positionWorld, normalMap, smoothstep, uniform, attribute } from 'three/tsl';
import type { WaterDef } from '../sim/world/types.ts';
import { tex } from './materials.ts';

export class WaterView {
  readonly group = new THREE.Group();
  /** chuva 0..1 (picota a superfície) */
  readonly rain = uniform(0);

  constructor(scene: THREE.Scene, defs: WaterDef[]) {
    for (const w of defs) this.group.add(this.ribbon(w));
    scene.add(this.group);
  }

  private ribbon(w: WaterDef): THREE.Mesh {
    const pts = w.points;
    const half = w.width * 0.5 + 3.5; // passa por baixo das margens: o terreno recorta a borda
    const pos: number[] = [], edge: number[] = [], idx: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const p = pts[i];
      for (let s = -2; s <= 2; s++) {
        const k = s / 2;
        pos.push(p.x - tz * half * k, w.level, p.z + tx * half * k);
        edge.push(Math.abs(k));
      }
      if (i > 0) for (let s = 0; s < 4; s++) {
        const o = (i - 1) * 5 + s, n = i * 5 + s;
        idx.push(o, n + 1, n, o, o + 1, n + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.MeshStandardNodeMaterial();
    const noise = tex('noise_rgba');
    const p = positionWorld.xz;
    // correnteza para leste, duas camadas em velocidades diferentes
    const n1 = texture(noise, p.div(7).add(vec2(time.mul(-0.045), time.mul(0.01))));
    const n2 = texture(noise, p.div(3.1).add(vec2(time.mul(-0.09), time.mul(-0.02))));
    const rainN = texture(noise, p.div(0.9).add(vec2(time.mul(1.7), time.mul(2.3)))).a;
    const nx = n1.r.sub(0.5).mul(0.5).add(n2.g.sub(0.5).mul(0.35)).add(rainN.sub(0.5).mul(this.rain.mul(0.9)));
    const nz = n1.a.sub(0.5).mul(0.5).add(n2.r.sub(0.5).mul(0.35)).add(rainN.sub(0.5).mul(this.rain.mul(0.9)));
    m.normalNode = normalMap(vec4(vec3(nx.mul(0.5).add(0.5), nz.mul(0.5).add(0.5), 1), 1), float(1));
    const e = attribute<'float'>('edge', 'float');
    const silt = smoothstep(0.55, 0.95, e);
    m.colorNode = mix(vec3(0.012, 0.018, 0.02), vec3(0.05, 0.045, 0.035), silt.add(n1.b.mul(0.2)));
    m.roughnessNode = mix(float(0.04), float(0.16), this.rain).add(silt.mul(0.2));
    m.metalnessNode = float(0);
    m.envMapIntensity = 1.4;
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }

  dispose() {
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.group.removeFromParent();
  }
}
