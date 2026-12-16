// Pose do esqueleto fantasma: rotações locais por osso + deslocamento da pelve. FK para mundo.
import { BONES, BONE_COUNT, B } from '../skeleton.ts';
import { q4, qCopy, qIdentity, qMul, qRot, qSlerp, v3, vAdd, vCopy, vLerp, type Q4, type V3 } from '../math.ts';

export class Pose {
  /** Rotação local de cada osso relativa ao pai (repouso = identidade). Para a pelve, relativa ao referencial de yaw. */
  readonly rot: Q4[] = [];
  /** Posição da junta da pelve no referencial de yaw (origem no pé da cápsula, no chão). */
  readonly pelvis: V3 = v3(0, 1.0, 0);
  constructor() { for (let i = 0; i < BONE_COUNT; i++) this.rot.push(q4()); }
  reset(): this { for (const q of this.rot) qIdentity(q); this.pelvis.x = 0; this.pelvis.y = 1.0; this.pelvis.z = 0; return this; }
  copy(o: Pose): this { for (let i = 0; i < BONE_COUNT; i++) qCopy(this.rot[i], o.rot[i]); vCopy(this.pelvis, o.pelvis); return this; }
  /** this = lerp(a, b, t) */
  blend(a: Pose, b: Pose, t: number): this {
    for (let i = 0; i < BONE_COUNT; i++) qSlerp(this.rot[i], a.rot[i], b.rot[i], t);
    vLerp(this.pelvis, a.pelvis, b.pelvis, t);
    return this;
  }
  /** Mistura só um conjunto de ossos. */
  blendBones(b: Pose, t: number, bones: readonly number[]): this {
    for (const i of bones) qSlerp(this.rot[i], this.rot[i], b.rot[i], t);
    return this;
  }
}

/** Transformações de mundo de cada osso. */
export class WorldPose {
  readonly pos: V3[] = [];
  readonly rot: Q4[] = [];
  constructor() { for (let i = 0; i < BONE_COUNT; i++) { this.pos.push(v3()); this.rot.push(q4()); } }
  copy(o: WorldPose): this { for (let i = 0; i < BONE_COUNT; i++) { vCopy(this.pos[i], o.pos[i]); qCopy(this.rot[i], o.rot[i]); } return this; }
}

const _t = v3();
/** FK: pose local -> mundo, dado o referencial raiz (posição da base e rotação de yaw/corpo). */
export function forwardKinematics(pose: Pose, rootPos: V3, rootRot: Q4, out: WorldPose): WorldPose {
  // pelve
  qRot(_t, rootRot, pose.pelvis);
  vAdd(out.pos[B.Pelvis], rootPos, _t);
  qMul(out.rot[B.Pelvis], rootRot, pose.rot[B.Pelvis]);
  for (let i = 1; i < BONE_COUNT; i++) {
    const p = BONES[i].parent;
    qRot(_t, out.rot[p], BONES[i].offset);
    vAdd(out.pos[i], out.pos[p], _t);
    qMul(out.rot[i], out.rot[p], pose.rot[i]);
  }
  return out;
}

/** Ponto local do osso -> mundo. */
export function boneToWorld(o: V3, wp: WorldPose, bone: number, local: V3): V3 {
  qRot(o, wp.rot[bone], local);
  return vAdd(o, o, wp.pos[bone]);
}

export const UPPER_BODY: readonly number[] = [B.Abdomen, B.Chest, B.Neck, B.Head, B.UpperArmR, B.ForearmR, B.HandR, B.UpperArmL, B.ForearmL, B.HandL];
export const ARMS: readonly number[] = [B.UpperArmR, B.ForearmR, B.HandR, B.UpperArmL, B.ForearmL, B.HandL];
export const LEGS: readonly number[] = [B.ThighR, B.ShinR, B.FootR, B.ThighL, B.ShinL, B.FootL];
