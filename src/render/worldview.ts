// Malhas do mapa estático (a partir do WorldDef) e dos objetos soltos da sim.
import * as THREE from 'three/webgpu';
import type { StaticBox, WorldDef } from '../sim/world/types.ts';
import type { Sim } from '../sim/sim.ts';
import { surfaceMaterial, worldBoxGeometry } from './materials.ts';
import { buildSwordObject } from './knight/view.ts';

export class WorldView {
  readonly group = new THREE.Group();
  private propMeshes = new Map<number, THREE.Object3D>();
  constructor(scene: THREE.Scene) { scene.add(this.group); }

  dispose() {
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
    this.group.removeFromParent();
    this.propMeshes.clear();
  }

  build(world: WorldDef) {
    for (const s of world.statics) {
      if (s.tag === 'brazier') { this.group.add(brazier(s)); continue; }
      const isGround = s.tag === 'ground';
      const geo = worldBoxGeometry(s.half.x, s.half.y, s.half.z);
      const mesh = new THREE.Mesh(geo, surfaceMaterial(s.mat, { scale: isGround ? 3 : 2 }));
      mesh.position.set(s.pos.x, s.pos.y, s.pos.z);
      mesh.quaternion.set(s.rot.x, s.rot.y, s.rot.z, s.rot.w);
      mesh.castShadow = !isGround;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.decorate(world);
  }

  /** Detalhe só visual a partir das tags: ameias, janelas acesas, estandartes, porta, suportes de tocha. */
  private decorate(world: WorldDef) {
    const merlons: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), v = new THREE.Vector3();
    const addMerlon = (s: StaticBox, lx: number, lz: number, sx: number, sz: number) => {
      q.set(s.rot.x, s.rot.y, s.rot.z, s.rot.w);
      v.set(lx, s.half.y + 0.32, lz).applyQuaternion(q).add(new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z));
      merlons.push(new THREE.Matrix4().compose(v.clone(), q.clone(), new THREE.Vector3(sx, 0.64, sz)));
    };
    for (const s of world.statics) {
      if (s.tag !== 'wall' && s.tag !== 'tower' && s.tag !== 'keep') continue;
      const { x: hx, z: hz } = s.half;
      const edge = (along: 'x' | 'z', off: number, len: number) => {
        const n = Math.max(1, Math.floor(len / 1.1));
        for (let i = 0; i < n; i++) {
          const t = -len + (i + 0.5) * (2 * len / n);
          if (along === 'x') addMerlon(s, t, off, 0.55, 0.42); else addMerlon(s, off, t, 0.42, 0.55);
        }
      };
      if (s.tag === 'tower') { edge('x', hz - 0.21, hx); edge('x', -hz + 0.21, hx); edge('z', hx - 0.21, hz - 0.42); edge('z', -hx + 0.21, hz - 0.42); }
      // parapeito do lado de fora (longe do centro do mapa)
      else if (hx >= hz) edge('x', s.pos.z >= 0 ? hz - 0.21 : -hz + 0.21, hx);
      else edge('z', s.pos.x >= 0 ? hx - 0.21 : -hx + 0.21, hz);
    }
    if (merlons.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surfaceMaterial('stone', { scale: 2 }), merlons.length);
      merlons.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true; im.receiveShadow = true;
      this.group.add(im);
    }
    // janelas acesas e suportes de tocha
    const glow = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.0, 0.55, 0.22).multiplyScalar(2.2), fog: true });
    const frame = surfaceMaterial('wood', { scale: 1, tint: 0x3a2a20 });
    const iron = surfaceMaterial('metal', { scale: 1, tint: 0x222222 });
    for (const l of world.lights) {
      const toC = Math.atan2(-l.pos.x, -l.pos.z);
      if (l.kind === 'window') {
        const g = new THREE.Group();
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.3), glow);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.05), frame);
        const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 0.05), frame);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.25), surfaceMaterial('stone', { scale: 2 }));
        bar.position.z = bar2.position.z = 0.02; sill.position.set(0, -0.72, 0.05);
        g.add(pane, bar, bar2, sill);
        g.position.set(l.pos.x, l.pos.y, l.pos.z - 0.08 * Math.sign(l.pos.z));
        g.rotation.y = Math.abs(l.pos.z) > Math.abs(l.pos.x) ? (l.pos.z > 0 ? Math.PI : 0) : (l.pos.x > 0 ? -Math.PI / 2 : Math.PI / 2);
        this.group.add(g);
      } else if (l.kind === 'torch') {
        // tocha inclinada para fora, presa por um suporte de ferro na parede
        const c = new THREE.Vector3(Math.sin(toC), 0, Math.cos(toC));
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.024, 0.5, 6), frame);
        stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(c.x * 0.4, 1, c.z * 0.4).normalize());
        stick.position.set(l.pos.x - c.x * 0.1, l.pos.y - 0.3, l.pos.z - c.z * 0.1);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.36), iron);
        arm.position.set(l.pos.x - c.x * 0.2, l.pos.y - 0.4, l.pos.z - c.z * 0.2);
        arm.rotation.y = toC;
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.03), iron);
        plate.position.set(l.pos.x - c.x * 0.36, l.pos.y - 0.4, l.pos.z - c.z * 0.36);
        plate.rotation.y = toC;
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.04, 0.1, 7), iron);
        cup.position.set(l.pos.x, l.pos.y - 0.06, l.pos.z);
        this.group.add(stick, arm, plate, cup);
      }
    }
    // estandartes e porta na fachada da menagem
    const keep = world.statics.find((s) => s.tag === 'keep');
    if (keep) {
      const front = keep.pos.z - keep.half.z * Math.sign(keep.pos.z) - 0.03 * Math.sign(keep.pos.z);
      const face = keep.pos.z > 0 ? Math.PI : 0;
      const cloth = new THREE.MeshStandardNodeMaterial({ color: 0x7a1212, roughness: 0.92, side: THREE.DoubleSide });
      const pale = new THREE.MeshStandardNodeMaterial({ color: 0xb0a488, roughness: 0.9, side: THREE.DoubleSide });
      for (const x of [-2.3, 2.3, -8.6, 8.6]) {
        const g = new THREE.Group();
        const sh = new THREE.Shape();
        sh.moveTo(-0.575, 2.3); sh.lineTo(0.575, 2.3); sh.lineTo(0.575, -2.3); sh.lineTo(0, -1.7); sh.lineTo(-0.575, -2.3); sh.closePath();
        const geo = new THREE.ShapeGeometry(sh);
        const ban = new THREE.Mesh(geo, cloth);
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 3.6), pale);
        stripe.position.set(0, 0.1, 0.012);
        const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.16), pale);
        cross.position.set(0, 0.9, 0.014);
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), iron);
        rod.rotation.z = Math.PI / 2; rod.position.y = 2.35;
        ban.castShadow = true;
        g.add(ban, stripe, cross, rod);
        g.position.set(x, 7.2, front + 0.08 * -Math.sign(keep.pos.z));
        g.rotation.set(-0.025, face, 0);
        this.group.add(g);
      }
      const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.6, 0.2), surfaceMaterial('wood', { scale: 1, tint: 0x4a3a2e }));
      door.position.set(0, 1.8, front - 0.05 * Math.sign(keep.pos.z));
      const arch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.35), surfaceMaterial('stone', { scale: 2 }));
      arch.position.set(0, 3.8, front - 0.1 * Math.sign(keep.pos.z));
      door.receiveShadow = arch.castShadow = true;
      this.group.add(door, arch);
    }
  }

  syncProps(sim: Sim, alpha: number) {
    for (const p of sim.props) {
      let m = this.propMeshes.get(p.id);
      if (!m) {
        if (p.kind === 'weapon' && p.item) m = buildSwordObject(p.item);
        else {
          const box = new THREE.Mesh(worldBoxGeometry(p.half.x, p.half.y, p.half.z), surfaceMaterial('wood', { scale: 1 }));
          box.castShadow = true; box.receiveShadow = true;
          m = box;
        }
        this.group.add(m);
        this.propMeshes.set(p.id, m);
      }
      m.position.set(
        p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha,
        p.prevPos.y + (p.pos.y - p.prevPos.y) * alpha,
        p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha,
      );
      const qa = new THREE.Quaternion(p.prevRot.x, p.prevRot.y, p.prevRot.z, p.prevRot.w);
      const qb = new THREE.Quaternion(p.rot.x, p.rot.y, p.rot.z, p.rot.w);
      m.quaternion.copy(qa.slerp(qb, alpha));
    }
  }
}

/** Braseiro: bacia de ferro em três pés com brasas acesas (o fogo vem de fire.ts). */
function brazier(s: StaticBox): THREE.Group {
  const g = new THREE.Group();
  const iron = surfaceMaterial('metal', { scale: 1, tint: 0x2a2724 });
  const top = s.half.y * 2;
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.2, 0.26, 14, 1, true), iron);
  bowl.position.y = top - 0.13;
  (bowl.material as THREE.Material).side = THREE.DoubleSide;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 6, 20), iron);
  rim.rotation.x = Math.PI / 2; rim.position.y = top;
  const coals = new THREE.Mesh(new THREE.CircleGeometry(0.38, 14), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.0, 0.32, 0.06).multiplyScalar(1.6) }));
  coals.rotation.x = -Math.PI / 2; coals.position.y = top - 0.05;
  g.add(bowl, rim, coals);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, top - 0.1, 0.045), iron);
    leg.position.set(Math.cos(a) * 0.24, (top - 0.1) / 2, Math.sin(a) * 0.24);
    leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
    g.add(leg);
  }
  g.traverse((o) => { o.castShadow = true; });
  coals.castShadow = false;
  g.position.set(s.pos.x, s.pos.y - s.half.y, s.pos.z);
  return g;
}
