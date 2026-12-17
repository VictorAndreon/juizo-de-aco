// Armas de haste: machado, maça e lança (dados, tipo de golpe, combo próprio, golpe real contra um boneco).
import { describe, expect, it } from 'vitest';
import { computeStrike, type StrikeInput } from '../src/sim/combat/damage.ts';
import { Equipment } from '../src/sim/knight/equipment.ts';
import { B, type Region } from '../src/sim/skeleton.ts';
import { WEAPONS, LOADOUTS, LOOT } from '../src/sim/data.ts';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import type { SimEvent } from '../src/sim/events.ts';
import { COMBO_FINISH } from '../src/sim/combat/combat.ts';

function strike(loadout: string, region: Region, o: Partial<StrikeInput>) {
  const eq = Equipment.fromLoadout(loadout);
  return computeStrike({
    kind: 'cut', speed: 14, weapon: 'longsword', quality: 'common', power: 1, grip: 'normal', bone: region === 'head' ? B.Head : B.Chest,
    region, t: 0.5, angle: 0, edge: 1, layers: eq.layersAt(region), roll: 0.1, roll2: 0.9, victimWeight: eq.armorMass() / 25,
    closedHelmet: eq.helmetClosed(), ...o,
  });
}

async function duel(att: string, foe: string, dist: number) {
  const sim = await Sim.create({ seed: 5, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, att, 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: dist }, Math.PI, foe, 'V');
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([ia, iv]);
  const run = (n: number, btn: number, every = 0) => {
    const ev: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      ia.buttons = i < 3 || (every > 0 && i % every < 3) ? btn : 0;
      sim.step([ia, iv]);
      ev.push(...sim.events);
    }
    return ev;
  };
  return { sim, a, v, ia, run };
}
const hits = (ev: SimEvent[]) => ev.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit');

describe('armas de haste', () => {
  it('dados: cabeça e alcance; aparecem no saque e nas classes', () => {
    expect(WEAPONS.spear.bladeLength + WEAPONS.spear.gripLength).toBeGreaterThan(1.9);
    expect(WEAPONS.mace.hands).toBe(1);
    for (const t of ['axe', 'mace', 'spear'] as const) {
      expect(WEAPONS[t].head).toBe(t);
      expect(Object.values(LOOT.kinds).some((k) => k.items.some(([it]) => it === `weapon:${t}`))).toBe(true);
      expect(Object.values(LOADOUTS).some((l) => l.weapon === t)).toBe(true);
    }
  });

  it('maça amassa a placa melhor que a espada; machado corta malha mais fundo', () => {
    const mace = strike('fullplate', 'torso', { kind: 'blunt', weapon: 'mace' });
    const sword = strike('fullplate', 'torso', { kind: 'cut', weapon: 'longsword' });
    expect(mace.damage).toBeGreaterThan(sword.damage * 1.5);
    const maceHead = strike('fullplate', 'head', { kind: 'blunt', weapon: 'mace' });
    expect(maceHead.stun).toBeGreaterThan(0);
    const axe = strike('mail', 'torso', { kind: 'cut', weapon: 'axe' });
    const ls = strike('mail', 'torso', { kind: 'cut', weapon: 'longsword' });
    expect(axe.damage).toBeGreaterThan(ls.damage * 1.15);
  });

  it('lança: o clique estoca e acerta de longe (2,2 m)', async () => {
    const d = await duel('spearman', 'gambeson', 2.2);
    const ev = d.run(60, BTN.ATTACK);
    expect(d.a.combat.act === 'thrust' || ev.some((e) => e.type === 'swing')).toBe(true);
    const hs = hits(ev);
    expect(hs.some((h) => h.kind === 'thrust' && h.damage > 8)).toBe(true);
    d.sim.dispose();
  });

  it('maça: toda pancada da cabeça é contusão', async () => {
    const d = await duel('maceman', 'gambeson', 1.15);
    const hs = hits(d.run(70, BTN.ATTACK));
    expect(hs.length).toBeGreaterThan(0);
    expect(hs.every((h) => h.kind === 'blunt')).toBe(true);
    d.sim.dispose();
  });

  it('combo do machado: o 3º golpe seguido desce de cima com mais força; F não troca a empunhadura', async () => {
    const d = await duel('axeman', 'gambeson', 6);
    d.run(5, BTN.GRIP);
    expect(d.a.combat.grip).toBe('normal');
    const seen: { chain: number; cut: string; fin: number }[] = [];
    for (let i = 0; i < 160 && seen.length < 3; i++) {
      d.ia.buttons = i % 12 < 2 ? BTN.ATTACK : 0;
      const before = d.a.combat.chain, act = d.a.combat.act, ph = d.a.combat.phase;
      d.sim.step([d.ia, neutralInput(Math.PI)]);
      const c = d.a.combat;
      if (c.act === 'cut' && c.phase === 'wind' && (act !== 'cut' || ph !== 'wind' || c.chain !== before)) seen.push({ chain: c.chain, cut: c.cut, fin: c.finisher });
    }
    expect(seen.length).toBe(3);
    expect(seen.map((s) => s.chain)).toEqual([0, 1, 2]);
    expect(seen[2].cut).toBe('v');
    expect(seen[2].fin).toBe(COMBO_FINISH.axe);
    expect(seen[0].fin).toBe(1);
    d.sim.dispose();
  });
});
