// Arqueiro: arco (segurar tensiona, soltar atira), flechas com queda, dano por camada, munição e recolher do chão.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import type { SimEvent } from '../src/sim/events.ts';
import { ARROW } from '../src/sim/data.ts';
import { Equipment } from '../src/sim/knight/equipment.ts';
import { computeStrike, type StrikeInput } from '../src/sim/combat/damage.ts';
import { B } from '../src/sim/skeleton.ts';

type Ev<T extends SimEvent['type']> = Extract<SimEvent, { type: T }>;

async function range(foe: string, dist: number, seed = 3) {
  const sim = await Sim.create({ seed, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'archer', 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: dist }, Math.PI, foe, 'V');
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([ia, iv]);
  const ev: SimEvent[] = [];
  const run = (n: number, f?: (i: number, inp: InputFrame) => void) => {
    for (let i = 0; i < n; i++) { f?.(i, ia); sim.step([ia, iv]); ev.push(...sim.events); }
  };
  /** tensiona `hold` s e solta */
  const shoot = (hold: number, pitch = 0) => {
    run(Math.round(hold * 60), (_i, inp) => { inp.buttons = BTN.ATTACK; inp.pitch = pitch; });
    run(90, (_i, inp) => { inp.buttons = 0; inp.pitch = pitch; });
  };
  return { sim, a, v, ia, ev, run, shoot };
}
const of = <T extends SimEvent['type']>(ev: SimEvent[], t: T) => ev.filter((e): e is Ev<T> => e.type === t);

describe('arqueiro', () => {
  it('nasce com arco e flechas; tensionar e soltar gasta uma flecha', async () => {
    const r = await range('gambeson', 12);
    expect(r.a.eq.weapon?.type).toBe('bow');
    expect(r.a.eq.arrows).toBe(ARROW.start);
    r.shoot(1.0);
    expect(of(r.ev, 'arrowShot').length).toBe(1);
    expect(r.a.eq.arrows).toBe(ARROW.start - 1);
    r.sim.dispose();
  });

  it('soltar cedo demais não atira', async () => {
    const r = await range('gambeson', 12);
    r.shoot(0.1);
    expect(of(r.ev, 'arrowShot').length).toBe(0);
    expect(r.a.eq.arrows).toBe(ARROW.start);
    r.sim.dispose();
  });

  it('a flecha cai com a gravidade (tiro reto acerta o chão longe)', async () => {
    const r = await range('gambeson', 200);
    r.shoot(1.0, 0);
    const shot = of(r.ev, 'arrowShot')[0];
    r.run(240);
    const stick = of(r.ev, 'arrowStick').find((e) => e.arrow === shot.arrow);
    expect(stick).toBeTruthy();
    // do peito (~1,5 m) cai no chão entre 15 e 45 m
    expect(stick!.pos.z).toBeGreaterThan(15);
    expect(stick!.pos.z).toBeLessThan(45);
    expect(stick!.pos.y).toBeLessThan(0.3);
    r.sim.dispose();
  });

  it('acerta um gibão em cheio e fere; placa quase sempre resvala', async () => {
    const soft = await range('gambeson', 10);
    soft.shoot(1.0, 0.0);
    soft.run(60);
    const hs = of(soft.ev, 'hit').filter((h) => h.arrow);
    expect(hs.length).toBe(1);
    expect(hs[0].damage).toBeGreaterThan(15);
    soft.sim.dispose();

  });

  it('contra placa: resvala na chapa, fere na fresta', () => {
    const plate = Equipment.fromLoadout('fullplate');
    const base: StrikeInput = {
      kind: 'thrust', speed: ARROW.speedMax * ARROW.speedScale, weapon: null, quality: 'common', power: ARROW.power, grip: 'normal',
      bone: B.Chest, region: 'torso', t: 0.7, angle: 0, edge: 1, layers: plate.layersAt('torso'), roll: 0.5, roll2: 0.5,
      victimWeight: 1, closedHelmet: true,
    };
    const flat = computeStrike(base);
    const soft = computeStrike({ ...base, layers: Equipment.fromLoadout('gambeson').layersAt('torso') });
    expect(flat.damage).toBeLessThan(soft.damage * 0.2);
    // fresta do pescoço (gorjal fora) ou axila: passa
    const neck = computeStrike({ ...base, bone: B.Neck, region: 'neck', t: 0.5, layers: Equipment.fromLoadout('archer').layersAt('neck') });
    expect(neck.damage).toBeGreaterThan(flat.damage * 3);
  });

  it('flecha no chão é recolhida por quem tem arco', async () => {
    const r = await range('gambeson', 200);
    for (let i = 0; i < 4 && !r.sim.arrows.list.some((x) => x.state === 'ground'); i++) { r.shoot(0.5, -0.12); r.run(60); }
    const ground = r.sim.arrows.list.find((x) => x.state === 'ground');
    expect(ground).toBeTruthy();
    const before = r.a.eq.arrows;
    // anda até ela
    r.run(900, (_i, inp) => {
      const dx = ground!.pos.x - r.a.pos.x, dz = ground!.pos.z - r.a.pos.z, d = Math.hypot(dx, dz);
      inp.yaw = Math.atan2(dx, dz); inp.moveZ = d > 0.3 ? 1 : 0; inp.buttons = 0;
    });
    expect(of(r.ev, 'arrowPickup').length).toBeGreaterThan(0);
    expect(r.a.eq.arrows).toBe(before + 1);
    r.sim.dispose();
  });

  it('é determinístico', async () => {
    const go = async () => { const r = await range('mail', 14, 9); r.shoot(1.2, 0.03); r.run(60); const h = r.sim.stateHash(); r.sim.dispose(); return h; };
    expect(await go()).toBe(await go());
  });
});

describe('arqueiro (IA)', () => {
  it('o bot arqueiro mantém distância, atira e acerta um alvo parado', async () => {
    const { DuelBot } = await import('../src/sim/ai/duelist.ts');
    const sim = await Sim.create({ seed: 11, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'archer', 'A');
    const v = sim.addKnight({ x: 0, y: 0, z: 9 }, Math.PI, 'mail', 'V');
    const bot = new DuelBot(a, 'campeao', 4);
    const ia = neutralInput(0), iv = neutralInput(Math.PI);
    const ev: SimEvent[] = [];
    let far = 0, n = 0;
    for (let i = 0; i < 60 * 14 && !v.dead; i++) {
      bot.think(v, ia);
      sim.step([ia, iv]);
      ev.push(...sim.events);
      if (i > 240) { n++; if (a.distanceTo(v) > 6) far++; }
    }
    const shots = of(ev, 'arrowShot').length;
    const hitsN = of(ev, 'hit').filter((h) => h.arrow && h.victim === v.id).length;
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(hitsN).toBeGreaterThanOrEqual(2);
    expect(far / n).toBeGreaterThan(0.9);
    sim.dispose();
  });

  it('perto demais, o arqueiro saca a adaga', async () => {
    const { DuelBot } = await import('../src/sim/ai/duelist.ts');
    const sim = await Sim.create({ seed: 12, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'archer', 'A');
    const v = sim.addKnight({ x: 0, y: 0, z: 2 }, Math.PI, 'mail', 'V');
    const bot = new DuelBot(a, 'cavaleiro', 4);
    const ia = neutralInput(0), iv = neutralInput(Math.PI);
    for (let i = 0; i < 30; i++) { bot.think(v, ia); sim.step([ia, iv]); }
    expect(a.eq.weapon?.type).toBe('dagger');
    sim.dispose();
  });
});
