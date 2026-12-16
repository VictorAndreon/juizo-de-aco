// Malhas do mapa estático (a partir do WorldDef) e dos objetos soltos da sim.
import * as THREE from 'three/webgpu';
import type { WorldDef } from '../sim/world/types.ts';
import type { Sim } from '../sim/sim.ts';
import { surfaceMaterial, worldBoxGeometry } from './materials.ts';
import { buildSwordObject } from './knight/view.ts';

export class WorldView {
  readonly group = new THREE.Group();
  private propMeshes = new Map<number, THREE.Object3D>();
  constructor(scene: THREE.Scene) { scene.add(this.group); }

  build(world: WorldDef) {
    for (const s of world.statics) {
      const isGround = s.tag === 'ground';
      const geo = worldBoxGeometry(s.half.x, s.half.y, s.half.z);
      const mesh = new THREE.Mesh(geo, surfaceMaterial(s.mat, { scale: isGround ? 3 : 2 }));
      mesh.position.set(s.pos.x, s.pos.y, s.pos.z);
      mesh.quaternion.set(s.rot.x, s.rot.y, s.rot.z, s.rot.w);
      mesh.castShadow = !isGround;
      mesh.receiveShadow = true;
      this.group.add(mesh);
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
