// Silhueta dos cavaleiros: cada armadura reconhecível de longe (ombreira, sobreveste na cor, penacho),
// sem passar do nível moderado e sem deixar peça solta quando a dona quebra.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { buildKnightModel, HERALDRY, TEAM_COLORS, lookFor, type KnightLook } from '../src/render/knight/model.ts';
import { Equipment } from '../src/sim/knight/equipment.ts';
import { B, REST_POS } from '../src/sim/skeleton.ts';

/** vértices de cada loadout antes da silhueta (lookFor(3, 0)) */
const BASE: Record<string, number> = {
  gambeson: 5250, mail: 8128, duelist: 8758, fullplate: 8830, brute: 9308,
  axeman: 8168, maceman: 8758, spearman: 9268, archer: 6301,
};

const TORSO = new Set<number>([B.Chest, B.Abdomen]);

function stats(loadout: string, look: KnightLook, mutate?: (eq: Equipment) => void) {
  const eq = Equipment.fromLoadout(loadout);
  mutate?.(eq);
  const geos = buildKnightModel(eq, look).geometries();
  const herHex = look.team >= 0 ? TEAM_COLORS[look.team % TEAM_COLORS.length][0] : HERALDRY[look.heraldry][0];
  const her = new THREE.Color(herHex);
  const isHer = (c: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
    Math.abs(c.getX(i) - her.r) < 1e-4 && Math.abs(c.getY(i) - her.g) < 1e-4 && Math.abs(c.getZ(i) - her.b) < 1e-4;
  let verts = 0, shoulderOut = 0, herOnTorso = 0, herOnChest = 0, herOnHead = 0, nan = 0;
  let headPlateR = 0, herMinYPelvis = 0, leatherOnArm = 0;
  for (const [mat, g] of geos) {
    const pos = g.getAttribute('position'), col = g.getAttribute('color'), si = g.getAttribute('skinIndex');
    verts += pos.count;
    for (let i = 0; i < pos.count; i++) {
      if (!Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))) nan++;
      const bone = si.getX(i);
      const arm = bone === B.UpperArmR || bone === B.UpperArmL;
      if (mat === 'plate' && arm) shoulderOut = Math.max(shoulderOut, Math.abs(pos.getX(i)) - 0.2);
      if (mat === 'plate' && bone === B.Head) headPlateR = Math.max(headPlateR, Math.hypot(pos.getX(i) - REST_POS[bone].x, pos.getZ(i) - REST_POS[bone].z));
      if (mat === 'leather' && arm) leatherOnArm++;
      if (!isHer(col, i)) continue;
      if (TORSO.has(bone)) herOnTorso++;
      if (bone === B.Chest) herOnChest++;
      if (bone === B.Head) herOnHead++;
      if (bone === B.Pelvis) herMinYPelvis = Math.min(herMinYPelvis, pos.getY(i) - REST_POS[bone].y);
    }
  }
  return { verts, shoulderOut, herOnTorso, herOnChest, herOnHead, nan, headPlateR, herMinYPelvis, leatherOnArm };
}

const HER = lookFor(3, -1);

describe('silhueta da placa', () => {
  it('ombreira de placa ~20% maior', () => {
    const fp = stats('fullplate', HER).shoulderOut, du = stats('duelist', HER).shoulderOut;
    expect(fp).toBeGreaterThan(0.137 * 1.15);
    expect(fp).toBeLessThan(0.137 * 1.25);
    expect(du).toBeGreaterThan(0.124 * 1.15);
    expect(du).toBeLessThan(0.124 * 1.25);
  });

  it('armet tem penacho na cor heráldica', () => {
    expect(stats('fullplate', HER).herOnHead).toBeGreaterThan(0);
  });

  it('sobreveste na placa', () => {
    for (const lo of ['fullplate', 'duelist', 'maceman']) expect(stats(lo, HER).herOnChest, lo).toBeGreaterThan(0);
  });

  it('peças novas somem quando a dona quebra', () => {
    expect(stats('fullplate', HER, (eq) => { eq.armor.chest!.integrity.torso = 0; }).herOnTorso).toBe(0);
    expect(stats('fullplate', HER, (eq) => { eq.armor.helmet!.integrity.head = 0; }).herOnHead).toBe(0);
  });

  it('orçamento de vértices e sem NaN', () => {
    for (const [lo, base] of Object.entries(BASE)) {
      const s = stats(lo, lookFor(3, 0));
      expect(s.verts, lo).toBeLessThanOrEqual(base * 1.15);
      expect(s.nan, lo).toBe(0);
    }
  });
});

describe('silhueta das outras armaduras', () => {
  it('chapéu de ferro com aba mais larga', () => {
    for (const lo of ['archer', 'spearman', 'brute']) {
      const r = stats(lo, HER).headPlateR;
      expect(r, lo).toBeGreaterThanOrEqual(0.235 * 1.12);
      expect(r, lo).toBeLessThanOrEqual(0.235 * 1.2);
    }
  });

  it('cota de malha com sobreveste até o joelho', () => {
    for (const lo of ['mail', 'axeman']) expect(stats(lo, HER).herMinYPelvis, lo).toBeLessThanOrEqual(-0.55);
  });

  it('brigantina com ombreira de couro', () => {
    for (const lo of ['brute', 'spearman', 'crossbowman']) expect(stats(lo, HER).leatherOnArm, lo).toBeGreaterThan(0);
    expect(stats('brute', HER, (eq) => { eq.armor.chest!.integrity.torso = 0; }).leatherOnArm).toBe(0);
  });

  it('bacinete com tufo na cor heráldica', () => {
    for (const lo of ['duelist', 'maceman']) expect(stats(lo, HER).herOnHead, lo).toBeGreaterThan(0);
    expect(stats('duelist', HER, (eq) => { eq.armor.helmet!.integrity.head = 0; }).herOnHead).toBe(0);
  });
});
