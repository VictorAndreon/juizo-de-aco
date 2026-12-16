// F4: IA de duelo. Percepção com atraso, mira na fresta, parry no tempo; dificuldade muda reação e erro.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput } from '../src/sim/input.ts';
import { courtyardWorld, flatWorld } from '../src/sim/world/arenas.ts';
import { DIFFICULTIES, DuelBot } from '../src/sim/ai/duelist.ts';

describe('IA de duelo', () => {
  it('dificuldades: reação e erro crescem do carrasco ao escudeiro', () => {
    const order = ['carrasco', 'campeao', 'cavaleiro', 'escudeiro'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(DIFFICULTIES[order[i]].reaction).toBeGreaterThan(DIFFICULTIES[order[i - 1]].reaction);
      expect(DIFFICULTIES[order[i]].error).toBeGreaterThan(DIFFICULTIES[order[i - 1]].error);
    }
  });

  it('contra placa o bot estoca nas frestas; contra gibão corta', async () => {
    for (const [foe, want] of [['fullplate', 'thrust'], ['gambeson', 'cut']] as const) {
      const sim = await Sim.create({ seed: 4, mode: 'duel', world: flatWorld() });
      const a = sim.addKnight({ x: 0, y: 0, z: -2 }, 0, 'duelist', 'A');
      const v = sim.addKnight({ x: 0, y: 0, z: 2 }, Math.PI, foe, 'V');
      const bot = new DuelBot(a, 'carrasco', 9);
      const ia = neutralInput(), iv = neutralInput(Math.PI);
      const techs: string[] = [];
      for (let i = 0; i < 60 * 25 && !v.dead; i++) {
        bot.think(v, ia);
        sim.step([ia, iv]);
        for (const e of sim.events) if (e.type === 'swing' && e.knight === 0) techs.push(bot.lastTech);
      }
      const thrusts = techs.filter((t) => /visor|garganta|virilha|peito|rosto/.test(t)).length;
      const cuts = techs.filter((t) => /vertical|alto|medio|baixo/.test(t)).length;
      expect(techs.length).toBeGreaterThan(0);
      if (want === 'thrust') expect(thrusts).toBeGreaterThan(cuts);
      else expect(cuts).toBeGreaterThan(0);
      // o boneco parado não sobrevive a um bot carrasco
      expect(v.dead || v.hp < 60).toBe(true);
      sim.dispose();
    }
  }, 60_000);

  it('o carrasco faz parry de cortes repetidos; o escudeiro bem menos', async () => {
    const parries: Record<string, number> = {};
    for (const d of ['carrasco', 'escudeiro'] as const) {
      let n = 0;
      for (const seed of [1, 2, 3]) {
        const sim = await Sim.create({ seed, mode: 'duel', world: courtyardWorld() });
        const a = sim.addKnight({ x: 0, y: 0, z: -0.8 }, 0, 'duelist', 'A');
        const v = sim.addKnight({ x: 0, y: 0, z: 0.85 }, Math.PI, 'duelist', 'V');
        const bot = new DuelBot(v, d, seed);
        const ia = neutralInput(0), iv = neutralInput(Math.PI);
        for (let i = 0; i < 60 * 14; i++) {
          // o atacante corta a cada 1,2 s, alternando a altura
          const ph = i % 72;
          ia.buttons = ph < 2 ? BTN.ATTACK : 0;
          ia.pitch = [0, 0.4, -0.3][Math.floor(i / 72) % 3];
          ia.lockTarget = v.id;
          bot.think(a, iv);
          sim.step([ia, iv]);
          for (const e of sim.events) if (e.type === 'parry' && e.knight === v.id) n++;
          if (v.dead || a.dead) break;
        }
        sim.dispose();
      }
      parries[d] = n;
    }
    expect(parries.carrasco).toBeGreaterThan(2);
    expect(parries.carrasco).toBeGreaterThan(parries.escudeiro);
  }, 60_000);
});
