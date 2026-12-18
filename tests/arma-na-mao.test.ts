import { expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { neutralInput } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import { B } from '../src/sim/skeleton.ts';

/** Ângulo mediano (graus) entre a mão direita física e a do fantasma enquanto o bot atira (fora da recarga). */
async function weaponTilt(loadout: string) {
  const { DuelBot } = await import('../src/sim/ai/duelist.ts');
  const sim = await Sim.create({ seed: 11, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, loadout, 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: 10 }, Math.PI, 'duelist', 'V');
  v.hp = 1e5;
  const bot = new DuelBot(a, 'campeao', 4);
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  const ang: number[] = [];
  for (let i = 0; i < 60 * 10; i++) {
    bot.think(v, ia);
    sim.step([ia, iv]);
    if (i < 60 || a.state !== 'stand' || a.combat.act === 'reload') continue;
    const q = a.body.rot[B.HandR], g = a.ghost.rot[B.HandR];
    ang.push(2 * Math.acos(Math.min(1, Math.abs(q.x * g.x + q.y * g.y + q.z * g.z + q.w * g.w))) * 57.3);
  }
  sim.dispose();
  ang.sort((m, n) => m - n);
  return ang[ang.length >> 1];
}

// a junta do pulso físico torce ±12° e dobra 70°/40°: a besta segurada "de lado" (como espada) ficava de coronha em pé
// (~70° fora da mira) e o cajado ~60° fora; agora o fantasma só pede o que o braço alcança
it('a besta fica deitada na mira e o cajado onde a animação põe', async () => {
  expect(await weaponTilt('crossbowman')).toBeLessThan(25);
  expect(await weaponTilt('sorcerer')).toBeLessThan(15);
}, 120000);
