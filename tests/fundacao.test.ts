import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Sim } from '../src/sim/sim';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('fundação', () => {
  it('src/sim não importa three.js nem APIs do DOM', () => {
    for (const f of walk('src/sim').filter((f) => f.endsWith('.ts'))) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/from ['"]three/);
      expect(src, f).not.toMatch(/\bdocument\.|\bwindow\.|Math\.random/);
    }
  });

  it('Jolt carrega e a sim dá passos', async () => {
    const sim = await Sim.create({ seed: 1, mode: 'sandbox', testProps: 6 });
    for (let i = 0; i < 120; i++) sim.step();
    expect(sim.tick).toBe(120);
    for (const p of sim.props) {
      expect(Number.isFinite(p.pos.y)).toBe(true);
      expect(p.pos.y).toBeGreaterThan(-0.1);
    }
    sim.dispose();
  });

  it('mesmo seed, mesmo estado', async () => {
    const run = async () => {
      const sim = await Sim.create({ seed: 42, mode: 'sandbox', testProps: 8 });
      for (let i = 0; i < 300; i++) sim.step();
      const h = sim.stateHash();
      sim.dispose();
      return h;
    };
    expect(await run()).toBe(await run());
  });
});
