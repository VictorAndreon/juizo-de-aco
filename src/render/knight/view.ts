// Visual dos cavaleiros: uma malha com skinning rígido por material (poucos draw calls) + espada na mão.
// Lê só o estado da sim (pose real interpolada); nunca escreve nela.
import * as THREE from 'three/webgpu';
import { attribute, color, float, mix, normalMap, texture, uv, vec3 } from 'three/tsl';
import { BONES, BONE_COUNT, B, REST_POS } from '../../sim/skeleton.ts';
import type { Knight } from '../../sim/knight/knight.ts';
import type { Sim } from '../../sim/sim.ts';
import { WEAPONS } from '../../sim/data.ts';
import { matSet, wetness } from '../materials.ts';
import { MAT_IDS, ModelBuilder, type Geo, type MatId } from './geo.ts';
import { buildKnightModel, buildSwordGeometry, lookFor } from './model.ts';

let MATS: Record<MatId, THREE.MeshStandardNodeMaterial> | null = null;

function makeMaterials(): Record<MatId, THREE.MeshStandardNodeMaterial> {
  const vcol = attribute('color', 'vec3') as any;
  const tm = (name: string, scale: number, o: { metal?: number; roughMul?: number; roughAdd?: number; normal?: number; darken?: number }) => {
    const s = matSet(name);
    const m = new THREE.MeshStandardNodeMaterial();
    const st = uv().mul(scale);
    const orm = texture(s.orm, st);
    const wet = wetness.mul(0.6);
    m.colorNode = texture(s.map, st).rgb.mul(vcol).mul(mix(float(1), float(0.7), wet)).mul(o.darken ?? 1);
    m.roughnessNode = mix(orm.g.mul(o.roughMul ?? 1).add(o.roughAdd ?? 0), float(0.12), wet);
    m.metalnessNode = o.metal !== undefined ? orm.b.mul(o.metal) : float(0);
    m.aoNode = orm.r;
    m.normalNode = normalMap(texture(s.normalMap, st), float(o.normal ?? 1));
    return m;
  };
  const plain = (c: number, rough: number, metal: number) => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.colorNode = color(c).mul(vcol);
    m.roughnessNode = float(rough);
    m.metalnessNode = float(metal);
    return m;
  };
  const plate = tm('metal', 1.4, { metal: 1, roughMul: 0.7, roughAdd: 0.04, normal: 0.3 });
  // aço: albedo do metal fica perto do branco; a cor vem do vértice (aço claro / escurecido)
  plate.colorNode = texture(matSet('metal').map, uv().mul(1.4)).rgb.mul(vcol).mul(vec3(1.05, 1.06, 1.1));
  const mail = tm('mail', 2.8, { metal: 0.75, roughMul: 1.1, normal: 1.0 });
  const cloth = tm('cloth', 3.6, { roughMul: 1, normal: 1, darken: 1.25 });
  const leather = tm('leather', 3, { roughMul: 1, normal: 1, darken: 3.2 });
  const skin = plain(0xffffff, 0.62, 0);
  const dark = plain(0x070606, 1, 0);
  dark.colorNode = color(0x070606);
  const brass = plain(0xa0803c, 0.35, 1);
  for (const m of [cloth, skin, dark]) m.side = THREE.DoubleSide;
  return { plate, mail, cloth, leather, skin, dark, brass };
}

export function knightMaterials() { return (MATS ??= makeMaterials()); }

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();

class KnightVisual {
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;
  readonly meshes: THREE.SkinnedMesh[] = [];
  sword: THREE.Group | null = null;
  swordKey = '';
  armorKey = '';
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.6);

  constructor(parent: THREE.Object3D) {
    for (let i = 0; i < BONE_COUNT; i++) {
      const b = new THREE.Bone();
      b.name = BONES[i].name;
      this.bones.push(b);
      this.root.add(b);
    }
    const inv = REST_POS.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    this.skeleton = new THREE.Skeleton(this.bones, inv);
    parent.add(this.root);
  }

  rebuild(k: Knight) {
    for (const m of this.meshes) { this.root.remove(m); m.geometry.dispose(); }
    this.meshes.length = 0;
    const mats = knightMaterials();
    const mb: ModelBuilder = buildKnightModel(k.eq, lookFor(k.id));
    for (const [mat, geo] of mb.geometries()) {
      const mesh = new THREE.SkinnedMesh(geo, mats[mat]);
      mesh.bind(this.skeleton, new THREE.Matrix4());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.boundingSphere = this.sphere;
      this.meshes.push(mesh);
      this.root.add(mesh);
    }
  }

  rebuildSword(k: Knight) {
    if (this.sword) {
      this.root.remove(this.sword);
      this.sword.traverse((o) => { if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose(); });
      this.sword = null;
    }
    const w = k.eq.weapon;
    if (!w) return;
    const def = WEAPONS[w.type];
    const { steel, grip } = buildSwordGeometry(def, w.type);
    const mats = knightMaterials();
    const g = new THREE.Group();
    const toMesh = (parts: Geo[], mat: MatId, col: number) => {
      const mb = new ModelBuilder();
      for (const p of parts) mb.add(mat, B.Pelvis, p, col);
      const geo = mb.geometries().get(mat)!;
      // ModelBuilder soma REST_POS do osso; aqui queremos o referencial da mão
      const rp = REST_POS[B.Pelvis];
      geo.translate(-rp.x, -rp.y, -rp.z);
      geo.deleteAttribute('skinIndex'); geo.deleteAttribute('skinWeight');
      const m = new THREE.Mesh(geo, mats[mat]);
      m.castShadow = true;
      g.add(m);
    };
    const tint = w.quality === 'rusty' ? 0x8a6a58 : w.quality === 'fine' ? 0xd8dce2 : 0xc0c4ca;
    toMesh(steel, 'plate', tint);
    toMesh(grip, 'leather', w.quality === 'fine' ? 0x5a2a1a : 0x6a5040);
    this.sword = g;
    this.root.add(g);
  }

  sync(k: Knight, alpha: number) {
    const a = k.prevBody, b = k.body;
    for (let i = 0; i < BONE_COUNT; i++) {
      const bone = this.bones[i];
      const pa = a.pos[i], pb = b.pos[i];
      bone.position.set(pa.x + (pb.x - pa.x) * alpha, pa.y + (pb.y - pa.y) * alpha, pa.z + (pb.z - pa.z) * alpha);
      _qa.set(a.rot[i].x, a.rot[i].y, a.rot[i].z, a.rot[i].w);
      _qb.set(b.rot[i].x, b.rot[i].y, b.rot[i].z, b.rot[i].w);
      bone.quaternion.copy(_qa.slerp(_qb, alpha));
    }
    this.sphere.center.copy(this.bones[B.Pelvis].position);
    if (this.sword) {
      this.sword.position.copy(this.bones[B.HandR].position);
      this.sword.quaternion.copy(this.bones[B.HandR].quaternion);
    }
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.root.removeFromParent();
  }
}

export class KnightsView {
  readonly group = new THREE.Group();
  private readonly views = new Map<number, KnightVisual>();
  constructor(scene: THREE.Scene) { scene.add(this.group); }

  sync(sim: Sim, alpha: number) {
    for (const k of sim.knights) {
      let v = this.views.get(k.id);
      if (!v) { v = new KnightVisual(this.group); this.views.set(k.id, v); }
      const ak = armorKey(k);
      if (ak !== v.armorKey) { v.armorKey = ak; v.rebuild(k); }
      const sk = k.eq.weapon ? `${k.eq.weapon.uid}` : '';
      if (sk !== v.swordKey) { v.swordKey = sk; v.rebuildSword(k); }
      v.sync(k, alpha);
    }
  }

  /** Posição interpolada de um osso (para câmera e efeitos). */
  bonePos(id: number, bone: number): THREE.Vector3 | null {
    return this.views.get(id)?.bones[bone].position ?? null;
  }

  dispose() { for (const v of this.views.values()) v.dispose(); this.views.clear(); }
}

function armorKey(k: Knight): string {
  return Object.values(k.eq.armor).map((a) => (a ? `${a.uid}` : '-')).join(',') + '|' + MAT_IDS.length;
}
