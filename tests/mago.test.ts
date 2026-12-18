// Feiticeiro: cajado com essência que volta sozinha, brasa (segurar concentra, soltar lança; vai reta e atravessa a
// armadura em parte) e repulsão (R: empurra e desequilibra quem está no cone da frente). Sem essência, o cajado é bordão.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import type { SimEvent } from '../src/sim/events.ts';
import { SPELL } from '../src/sim/data.ts';
import { Equipment, makeWeapon, rangedSlot } from '../src/sim/knight/equipment.ts';
import { planTake, itemName } from '../src/sim/br/loot.ts';

type Ev<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;
const of = <T extends SimEvent['type']>(ev: SimEvent[], t: T) => ev.filter((e): e is Ev<T> => e.type === t);

async function range(foe: string, dist: number, seed = 3) {
  const sim = await Sim.create({ seed, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'sorcerer', 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: dist }, Math.PI, foe, 'V');
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([ia, iv]);
  const ev: SimEvent[] = [];
  const run = (n: number, f?: (i: number, inp: InputFrame) => void) => {
    for (let i = 0; i < n; i++) { f?.(i, ia); sim.step([ia, iv]); ev.push(...sim.events); }
  };
  const press = (btn: number, hold: number, pitch = 0, after = 60) => {
    run(Math.max(1, Math.round(hold * 60)), (_i, inp) => { inp.buttons = btn; inp.pitch = pitch; });
    run(after, (_i, inp) => { inp.buttons = 0; inp.pitch = pitch; });
    ia.buttons = 0;
  };
  return { sim, a, v, ia, ev, run, press };
}

describe('feiticeiro', () => {
  it('nasce de capuz e manto, com o cajado e a essência cheia', async () => {
    const r = await range('gambeson', 12);
    expect(r.a.eq.weapon?.type).toBe('staff');
    expect(r.a.eq.armor.helmet?.piece).toBe('hood');
    expect(r.a.eq.armor.chest?.piece).toBe('robe');
    expect(r.a.eq.essence).toBe(SPELL.max);
    expect(r.a.combat.ranged).toBe(true);
    r.sim.dispose();
  });

  it('um clique concentra e lança uma brasa depois do tempo de conjuração; gasta essência', async () => {
    const r = await range('gambeson', 30);
    r.press(BTN.ATTACK, 0.05, 0, 0);
    // ainda concentrando
    r.run(Math.round(SPELL.ember.castSec * 60 * 0.5));
    expect(of(r.ev, 'arrowShot').length).toBe(0);
    r.run(Math.round(SPELL.ember.castSec * 60) + 6);
    const shots = of(r.ev, 'arrowShot');
    expect(shots.length).toBe(1);
    expect(shots[0].ember).toBe(true);
    expect(of(r.ev, 'cast').some((c) => c.spell === 'ember')).toBe(true);
    expect(r.a.eq.essence).toBeLessThanOrEqual(SPELL.max - SPELL.ember.cost + 1);
    r.sim.dispose();
  });

  it('a brasa voa reta (sem queda) e some ao fim do alcance', async () => {
    const r = await range('gambeson', 200);
    r.press(BTN.ATTACK, 0.05, 0, 0);
    r.run(Math.round(SPELL.ember.castSec * 60) + 4);
    const e = r.sim.arrows.list.find((x) => x.ember && x.state === 'fly');
    expect(e).toBeTruthy();
    const y0 = e!.pos.y;
    r.run(30);
    expect(Math.abs(e!.pos.y - y0)).toBeLessThan(0.05);
    r.run(Math.round(SPELL.ember.life * 60));
    expect(of(r.ev, 'emberBurst').some((b) => b.what === 'air')).toBe(true);
    r.sim.dispose();
  });

  it('a essência volta sozinha depois de uma pausa', async () => {
    const r = await range('gambeson', 30);
    r.press(BTN.ATTACK, 0.05, 0, 40);
    const low = r.a.eq.essence;
    expect(low).toBeLessThan(SPELL.max);
    r.run(Math.round((SPELL.regenDelay + 2) * 60));
    expect(r.a.eq.essence).toBeGreaterThan(low + SPELL.regen * 1.5);
    r.sim.dispose();
  });

  it('sem essência o clique vira golpe de bordão (nenhuma brasa)', async () => {
    const r = await range('gambeson', 30);
    r.a.eq.essence = 10;
    r.a.eq.essenceDelay = 99;
    r.press(BTN.ATTACK, 0.05, 0, 10);
    expect(r.a.combat.act).not.toBe('draw');
    r.run(60);
    expect(of(r.ev, 'arrowShot').length).toBe(0);
    r.sim.dispose();
  });

  it('a brasa fere quem está de placa, mas menos que quem está sem armadura, ', async () => {
    const hit = async (foe: string) => {
      const r = await range(foe, 9);
      r.press(BTN.ATTACK, 0.05, -0.02, 70);
      const hs = of(r.ev, 'hit').filter((h) => h.arrow && h.victim === r.v.id);
      const burst = of(r.ev, 'emberBurst').some((b) => b.what === 'knight');
      r.sim.dispose();
      return { dmg: hs.reduce((s, h) => s + h.damage, 0), n: hs.length, burst };
    };
    const plate = await hit('fullplate');
    const soft = await hit('gambeson');
    expect(plate.n).toBe(1);
    expect(plate.burst).toBe(true);
    expect(plate.dmg).toBeGreaterThan(12);
    expect(soft.dmg).toBeGreaterThan(plate.dmg);
  });

  it('a repulsão empurra e desequilibra quem está na frente, e não quem está atrás', async () => {
    const sim = await Sim.create({ seed: 4, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'sorcerer', 'A');
    const f = sim.addKnight({ x: 0, y: 0, z: 2.4 }, Math.PI, 'duelist', 'F');
    const b = sim.addKnight({ x: 0, y: 0, z: -2.4 }, 0, 'duelist', 'B');
    const ins = [neutralInput(0), neutralInput(Math.PI), neutralInput(0)];
    for (let i = 0; i < 60; i++) sim.step(ins);
    const f0 = { ...f.pos }, b0 = { ...b.pos };
    const ev: SimEvent[] = [];
    ins[0].buttons = BTN.THRUST;
    sim.step(ins); ev.push(...sim.events);
    ins[0].buttons = 0;
    for (let i = 0; i < 60; i++) { sim.step(ins); ev.push(...sim.events); }
    expect(of(ev, 'wave').length).toBe(1);
    expect(a.eq.essence).toBeLessThanOrEqual(SPELL.max - SPELL.wave.cost + 1);
    expect(f.pos.z - f0.z).toBeGreaterThan(0.6);
    expect(Math.abs(b.pos.z - b0.z)).toBeLessThan(0.15);
    const hits = of(ev, 'hit').filter((h) => h.attacker === a.id);
    expect(hits.some((h) => h.victim === f.id)).toBe(true);
    expect(hits.some((h) => h.victim === b.id)).toBe(false);
    sim.dispose();
  });

  it('guarda durante a concentração desiste da brasa', async () => {
    const r = await range('gambeson', 30);
    r.run(Math.round(SPELL.ember.castSec * 60 * 0.4), (_i, inp) => { inp.buttons = BTN.ATTACK; });
    expect(r.a.combat.act).toBe('draw');
    r.run(2, (_i, inp) => { inp.buttons = BTN.ATTACK | BTN.GUARD; });
    r.run(60, (_i, inp) => { inp.buttons = 0; });
    expect(of(r.ev, 'arrowShot').length).toBe(0);
    expect(r.a.eq.essence).toBeGreaterThan(SPELL.max - 1);
    r.sim.dispose();
  });

  it('saque: o cajado é arma de tiro para o bot e tem nome', () => {
    const st = makeWeapon('staff');
    expect(itemName(st)).toContain('Cajado');
    const fake = { eq: Equipment.fromLoadout('mail'), severed: new Array(32).fill(false) } as never;
    expect(planTake(fake, [st]).weapons).toBe(1);
    const e = Equipment.fromLoadout('sorcerer');
    expect(rangedSlot(e)).toBe(0);
    e.essence = 0;
    expect(rangedSlot(e)).toBe(-1);
  });

  it('é determinístico', async () => {
    const go = async () => {
      const r = await range('mail', 10, 9);
      r.press(BTN.ATTACK, 0.6, 0.02); r.press(BTN.THRUST, 0.05, 0, 90); r.press(BTN.ATTACK, 0.1, 0.0); r.run(60);
      const h = r.sim.stateHash(); r.sim.dispose(); return h;
    };
    expect(await go()).toBe(await go());
  });
});

describe('feiticeiro (IA)', () => {
  it('o bot feiticeiro lança brasas num alvo parado e acerta', async () => {
    const { DuelBot } = await import('../src/sim/ai/duelist.ts');
    const sim = await Sim.create({ seed: 11, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'sorcerer', 'A');
    const v = sim.addKnight({ x: 0, y: 0, z: 10 }, Math.PI, 'duelist', 'V');
    const bot = new DuelBot(a, 'campeao', 4);
    const ia = neutralInput(0), iv = neutralInput(Math.PI);
    const ev: SimEvent[] = [];
    for (let i = 0; i < 60 * 10 && !v.dead; i++) {
      bot.think(v, ia);
      sim.step([ia, iv]);
      ev.push(...sim.events);
    }
    const shots = of(ev, 'arrowShot').filter((e) => e.ember).length;
    const hitsN = of(ev, 'hit').filter((h) => h.arrow && h.victim === v.id).length;
    expect(shots).toBeGreaterThanOrEqual(3);
    expect(hitsN).toBeGreaterThanOrEqual(2);
    sim.dispose();
  });

  it('perto, o bot usa a repulsão', async () => {
    const { DuelBot } = await import('../src/sim/ai/duelist.ts');
    const sim = await Sim.create({ seed: 12, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'sorcerer', 'A');
    const v = sim.addKnight({ x: 0, y: 0, z: 2.2 }, Math.PI, 'duelist', 'V');
    const bot = new DuelBot(a, 'campeao', 4);
    const ia = neutralInput(0), iv = neutralInput(Math.PI);
    const ev: SimEvent[] = [];
    for (let i = 0; i < 60 * 4; i++) { bot.think(v, ia); sim.step([ia, iv]); ev.push(...sim.events); }
    expect(of(ev, 'wave').length).toBeGreaterThanOrEqual(1);
    sim.dispose();
  });
});
