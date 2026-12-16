// Esqueleto do cavaleiro: ossos, formas de colisão, massas, limites de junta e regiões de dano.
// Convenção: Y para cima, o cavaleiro olha para +Z, o lado DIREITO fica em -X.
// Na pose de repouso todos os ossos têm rotação identidade (alinhados ao mundo), braços caídos ao lado do corpo.
import { v3, type V3 } from './math.ts';

export const B = {
  Pelvis: 0, Abdomen: 1, Chest: 2, Neck: 3, Head: 4,
  UpperArmR: 5, ForearmR: 6, HandR: 7, UpperArmL: 8, ForearmL: 9, HandL: 10,
  ThighR: 11, ShinR: 12, FootR: 13, ThighL: 14, ShinL: 15, FootL: 16,
} as const;
export const BONE_COUNT = 17;

export type Region =
  | 'head' | 'neck' | 'torso' | 'groin'
  | 'armR' | 'forearmR' | 'handR' | 'armL' | 'forearmL' | 'handL'
  | 'thighR' | 'shinR' | 'footR' | 'thighL' | 'shinL' | 'footL';

export const REGIONS: Region[] = ['head', 'neck', 'torso', 'groin', 'armR', 'forearmR', 'handR', 'armL', 'forearmL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL'];

export const REGION_NAMES_PT: Record<Region, string> = {
  head: 'cabeça', neck: 'pescoço', torso: 'tronco', groin: 'virilha',
  armR: 'braço direito', forearmR: 'antebraço direito', handR: 'mão direita',
  armL: 'braço esquerdo', forearmL: 'antebraço esquerdo', handL: 'mão esquerda',
  thighR: 'coxa direita', shinR: 'canela direita', footR: 'pé direito',
  thighL: 'coxa esquerda', shinL: 'canela esquerda', footL: 'pé esquerdo',
};

export interface JointDef {
  /** Eixo de twist no referencial de repouso do osso filho (direção principal do osso). */
  twistAxis: V3;
  /** Eixo do plano (perpendicular ao twist). Rotação em torno dele é limitada por planeCone. */
  planeAxis: V3;
  /** Rotação (eixo-ângulo em graus, em torno de planeAxis) do centro do cone em relação ao repouso. */
  centerDeg: number;
  /** Rotação extra do centro em torno do eixo normal (abdução), graus. */
  centerNormalDeg?: number;
  planeConeDeg: number;
  normalConeDeg: number;
  twistMinDeg: number;
  twistMaxDeg: number;
  /** Torque máximo do motor com força total (N·m). */
  torque: number;
  /** Frequência da mola do motor (Hz). */
  freq: number;
}

export interface BoneDef {
  name: string;
  parent: number;
  /** Posição da junta em relação à junta do pai, na pose de repouso. */
  offset: V3;
  /** Cápsula de carne no referencial do osso: segmento a-b e raio. */
  capA: V3; capB: V3; radius: number;
  /** Massa do corpo sem armadura (kg). */
  mass: number;
  region: Region;
  /** -1 direita, +1 esquerda, 0 centro */
  side: number;
  joint: JointDef | null;
  /** Limiar de velocidade (m/s) do fio para decepar carne exposta nesta região. 0 = não decepa. */
  severSpeed: number;
}

const J = (
  twistAxis: V3, planeAxis: V3, centerDeg: number, planeConeDeg: number, normalConeDeg: number,
  twistMinDeg: number, twistMaxDeg: number, torque: number, freq: number, centerNormalDeg = 0,
): JointDef => ({ twistAxis, planeAxis, centerDeg, planeConeDeg, normalConeDeg, twistMinDeg, twistMaxDeg, torque, freq, centerNormalDeg });

const UP = v3(0, 1, 0), DOWN = v3(0, -1, 0), X = v3(1, 0, 0), Z = v3(0, 0, 1);

export const BONES: BoneDef[] = [
  { name: 'pelvis', parent: -1, offset: v3(0, 1.0, 0), capA: v3(0.085, -0.03, 0), capB: v3(-0.085, -0.03, 0), radius: 0.115, mass: 12, region: 'groin', side: 0, joint: null, severSpeed: 0 },
  { name: 'abdomen', parent: B.Pelvis, offset: v3(0, 0.08, 0), capA: v3(0.07, 0.1, 0), capB: v3(-0.07, 0.1, 0), radius: 0.12, mass: 8, region: 'torso', side: 0, joint: J(UP, X, 0, 28, 22, -30, 30, 900, 14), severSpeed: 0 },
  { name: 'chest', parent: B.Abdomen, offset: v3(0, 0.2, 0), capA: v3(0.1, 0.1, -0.005), capB: v3(-0.1, 0.1, -0.005), radius: 0.135, mass: 15, region: 'torso', side: 0, joint: J(UP, X, 0, 28, 22, -30, 30, 900, 14), severSpeed: 0 },
  { name: 'neck', parent: B.Chest, offset: v3(0, 0.24, 0), capA: v3(0, 0.0, 0), capB: v3(0, 0.07, 0), radius: 0.06, mass: 2, region: 'neck', side: 0, joint: J(UP, X, 0, 30, 25, -40, 40, 260, 14), severSpeed: 9 },
  { name: 'head', parent: B.Neck, offset: v3(0, 0.09, 0), capA: v3(0, 0.08, 0.015), capB: v3(0, 0.13, 0.015), radius: 0.112, mass: 5, region: 'head', side: 0, joint: J(UP, X, 0, 35, 25, -45, 45, 220, 14), severSpeed: 0 },

  { name: 'upperArmR', parent: B.Chest, offset: v3(-0.2, 0.19, 0), capA: v3(0, -0.02, 0), capB: v3(0, -0.27, 0), radius: 0.06, mass: 2.5, region: 'armR', side: -1, joint: J(DOWN, X, -75, 100, 100, -80, 80, 520, 16, -20), severSpeed: 13 },
  { name: 'forearmR', parent: B.UpperArmR, offset: v3(0, -0.3, 0), capA: v3(0, -0.01, 0), capB: v3(0, -0.24, 0), radius: 0.05, mass: 1.7, region: 'forearmR', side: -1, joint: J(DOWN, X, -72, 76, 4, -85, 85, 380, 16), severSpeed: 11 },
  { name: 'handR', parent: B.ForearmR, offset: v3(0, -0.27, 0), capA: v3(0, -0.03, 0), capB: v3(0, -0.08, 0), radius: 0.045, mass: 0.6, region: 'handR', side: -1, joint: J(DOWN, X, 0, 70, 40, -12, 12, 260, 18), severSpeed: 8 },

  { name: 'upperArmL', parent: B.Chest, offset: v3(0.2, 0.19, 0), capA: v3(0, -0.02, 0), capB: v3(0, -0.27, 0), radius: 0.06, mass: 2.5, region: 'armL', side: 1, joint: J(DOWN, X, -75, 100, 100, -80, 80, 520, 16, 20), severSpeed: 13 },
  { name: 'forearmL', parent: B.UpperArmL, offset: v3(0, -0.3, 0), capA: v3(0, -0.01, 0), capB: v3(0, -0.24, 0), radius: 0.05, mass: 1.7, region: 'forearmL', side: 1, joint: J(DOWN, X, -72, 76, 4, -85, 85, 380, 16), severSpeed: 11 },
  { name: 'handL', parent: B.ForearmL, offset: v3(0, -0.27, 0), capA: v3(0, -0.03, 0), capB: v3(0, -0.08, 0), radius: 0.045, mass: 0.6, region: 'handL', side: 1, joint: J(DOWN, X, 0, 70, 40, -12, 12, 260, 18), severSpeed: 8 },

  { name: 'thighR', parent: B.Pelvis, offset: v3(-0.1, -0.05, 0), capA: v3(0, -0.04, 0), capB: v3(0, -0.4, 0), radius: 0.085, mass: 9, region: 'thighR', side: -1, joint: J(DOWN, X, -30, 75, 40, -40, 40, 1100, 14), severSpeed: 17 },
  { name: 'shinR', parent: B.ThighR, offset: v3(0, -0.46, 0), capA: v3(0, -0.03, 0), capB: v3(0, -0.36, 0), radius: 0.06, mass: 4, region: 'shinR', side: -1, joint: J(DOWN, X, 70, 72, 4, -8, 8, 800, 14), severSpeed: 14 },
  { name: 'footR', parent: B.ShinR, offset: v3(0, -0.41, 0), capA: v3(0, -0.035, -0.03), capB: v3(0, -0.035, 0.13), radius: 0.045, mass: 1.2, region: 'footR', side: -1, joint: J(DOWN, X, 0, 35, 18, -12, 12, 300, 14), severSpeed: 10 },

  { name: 'thighL', parent: B.Pelvis, offset: v3(0.1, -0.05, 0), capA: v3(0, -0.04, 0), capB: v3(0, -0.4, 0), radius: 0.085, mass: 9, region: 'thighL', side: 1, joint: J(DOWN, X, -30, 75, 40, -40, 40, 1100, 14), severSpeed: 17 },
  { name: 'shinL', parent: B.ThighL, offset: v3(0, -0.46, 0), capA: v3(0, -0.03, 0), capB: v3(0, -0.36, 0), radius: 0.06, mass: 4, region: 'shinL', side: 1, joint: J(DOWN, X, 70, 72, 4, -8, 8, 800, 14), severSpeed: 14 },
  { name: 'footL', parent: B.ShinL, offset: v3(0, -0.41, 0), capA: v3(0, -0.035, -0.03), capB: v3(0, -0.035, 0.13), radius: 0.045, mass: 1.2, region: 'footL', side: 1, joint: J(DOWN, X, 0, 35, 18, -12, 12, 300, 14), severSpeed: 10 },
];

/** Posição de repouso (mundo, com a pelve em y=1.0) de cada junta. */
export const REST_POS: V3[] = (() => {
  const out: V3[] = [];
  for (let i = 0; i < BONES.length; i++) {
    const b = BONES[i];
    const p = b.parent < 0 ? v3(0, 0, 0) : out[b.parent];
    out.push(v3(p.x + b.offset.x, p.y + b.offset.y, p.z + b.offset.z));
  }
  return out;
})();

/** Filhos de cada osso (para desmembramento: cortar um osso leva a subárvore junto). */
export const CHILDREN: number[][] = BONES.map((_, i) => BONES.map((b, j) => (b.parent === i ? j : -1)).filter((j) => j >= 0));
export function subtree(bone: number): number[] {
  const out = [bone];
  for (let i = 0; i < out.length; i++) out.push(...CHILDREN[out[i]]);
  return out;
}

/** Ponto da empunhadura no referencial da mão (centro do punho fechado). */
export const GRIP_LOCAL = v3(0, -0.075, 0.0);
export const PELVIS_REST_HEIGHT = REST_POS[B.Pelvis].y;
export const SHOULDER_R = REST_POS[B.UpperArmR];
export const UPPER_ARM_LEN = 0.3;
export const FOREARM_LEN = 0.27;
export const THIGH_LEN = 0.46;
export const SHIN_LEN = 0.41;
export const ANKLE_HEIGHT = 0.08;
export const TOTAL_BODY_MASS = BONES.reduce((s, b) => s + b.mass, 0);
export const UP_AXIS = UP;
export const Z_AXIS = Z;
