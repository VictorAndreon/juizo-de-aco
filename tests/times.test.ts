import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import { BTN, neutralInput } from '../src/sim/input.ts';
import { Match } from '../src/game/match.ts';

/** A golpeia B de perto (cortes e chutes alternados) por 4 s; devolve o dano que B levou. */
async function strike(teamA: number, teamB: number): Promise<{ hp: number; hits: number; kicks: number }> {
  const sim = await Sim.create({ seed: 4, mode: 'duel', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: -0.65 }, 0, 'duelist', 'A');
  const b = sim.addKnight({ x: 0, y: 0, z: 0.65 }, Math.PI, 'gambeson', 'B');
  a.team = teamA; b.team = teamB;
  const ins = [neutralInput(0), neutralInput(Math.PI)];
  let hits = 0, kicks = 0;
  for (let i = 0; i < 240; i++) {
    const ph = i % 60;
    ins[0].buttons = ph < 2 ? (i % 120 < 60 ? BTN.ATTACK : BTN.KICK) : 0;
    sim.step(ins);
    for (const e of sim.events) {
      if (e.type === 'hit' && e.victim === b.id) hits++;
      if (e.type === 'kick' && e.knight === a.id && e.victim === b.id) kicks++;
    }
  }
  const hp = b.hp;
  sim.dispose();
  return { hp, hits, kicks };
}

describe('batalha em times', () => {
  it('aliado não é inimigo: lâmina e chute passam reto; sem time, todos contra todos', async () => {
    const enemy = await strike(0, 1);
    expect(enemy.hits).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThan(100);
    const ally = await strike(0, 0);
    expect(ally.hits).toBe(0);
    expect(ally.kicks).toBe(0);
    expect(ally.hp).toBe(100);
    const ffa = await strike(-1, -1);
    expect(ffa.hits).toBeGreaterThan(0);
  });

  it('4×4 só de bots termina com um lado de pé, sem fogo amigo nem NaN', async () => {
    const m = await Match.create({ mode: 'team', seed: 2, loadout: 'duelist', foe: 'duelist', difficulty: 'cavaleiro', ai: 'bot', teamSize: 4, allBots: true });
    const ks = m.sim.knights;
    expect(ks.length).toBe(8);
    expect(ks.filter((k) => k.team === 0).length).toBe(4);
    let friendly = 0, nan = false;
    for (let i = 0; i < 60 * 180 && !m.result; i++) {
      m.step(null);
      for (const e of m.sim.events) {
        if (e.type === 'hit' && ks[e.attacker].team === ks[e.victim].team) friendly++;
        if (e.type === 'execution' && ks[e.knight].team === ks[e.victim].team) friendly++;
        if (e.type === 'parry' && ks[e.knight].team === ks[e.victim].team) friendly++;
      }
      for (const k of ks) if (!Number.isFinite(k.pos.x) || !Number.isFinite(k.hp)) nan = true;
      if (nan) break;
    }
    expect(nan).toBe(false);
    expect(friendly).toBe(0);
    expect(m.result).not.toBeNull();
    const w = m.result!.team!;
    expect(w === 0 || w === 1).toBe(true);
    expect(m.teamAlive(w)).toBeGreaterThan(0);
    expect(m.teamAlive(1 - w)).toBe(0);
    // abates batem com as mortes (quem morreu de golpe tem matador)
    const deaths = ks.filter((k) => k.dead).length;
    expect(m.stats.reduce((n, s) => n + s.kills, 0)).toBeLessThanOrEqual(deaths);
    m.dispose();
  }, 60_000);
});
