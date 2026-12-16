// F1: cavaleiro com ragdoll ativo. Fica em pé, anda, rola e levanta sem explodir.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { B, BONE_COUNT } from '../src/sim/skeleton.ts';
import { vIsFinite, v3 } from '../src/sim/math.ts';
import { LOADOUTS } from '../src/sim/data.ts';
import type { Knight } from '../src/sim/knight/knight.ts';

const LOADS = Object.keys(LOADOUTS);

function finite(k: Knight) {
  for (let i = 0; i < BONE_COUNT; i++) if (!vIsFinite(k.body.pos[i])) return false;
  return vIsFinite(k.pos);
}

/** Cria um cavaleiro por carga, longe dos obstáculos do sandbox. */
async function lineup(n = 1) {
  const sim = await Sim.create({ seed: 7, mode: 'sandbox' });
  const ks: Knight[] = [];
  for (let r = 0; r < n; r++) for (let i = 0; i < LOADS.length; i++) ks.push(sim.addKnight(v3(i * 5 - 10, 0, 20 + r * 5), 0, LOADS[i], LOADS[i]));
  const inputs = ks.map(() => neutralInput());
  return { sim, ks, inputs };
}

describe('cavaleiro', () => {
  it('ragdoll parado 10 s sem cair nem explodir', async () => {
    const { sim, ks, inputs } = await lineup();
    const minHead = ks.map(() => 9), maxHead = ks.map(() => 0), maxErr = ks.map(() => 0);
    for (let i = 0; i < 600; i++) {
      sim.step(inputs);
      if (i < 30) continue;
      ks.forEach((k, j) => {
        minHead[j] = Math.min(minHead[j], k.headHeight());
        maxHead[j] = Math.max(maxHead[j], k.headHeight());
        for (let b = 0; b < BONE_COUNT; b++) {
          const e = Math.hypot(k.body.pos[b].x - k.ghost.pos[b].x, k.body.pos[b].y - k.ghost.pos[b].y, k.body.pos[b].z - k.ghost.pos[b].z);
          maxErr[j] = Math.max(maxErr[j], e);
        }
      });
    }
    ks.forEach((k, j) => {
      expect(finite(k), k.name).toBe(true);
      expect(k.state, k.name).toBe('stand');
      expect(minHead[j], k.name).toBeGreaterThan(1.4);
      expect(maxHead[j], k.name).toBeLessThan(1.65);
      expect(maxErr[j], k.name).toBeLessThan(0.12);
      expect(Math.hypot(k.pos.x - (LOADS.indexOf(k.name) * 5 - 10), k.pos.z - 20), k.name).toBeLessThan(0.05);
    });
    sim.dispose();
  });

  it('cambalhota termina em pé (todas as cargas e direções)', async () => {
    const dirs: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const { sim, ks, inputs } = await lineup(dirs.length);
    const start = ks.map((k) => v3(k.pos.x, 0, k.pos.z));
    const rolled = ks.map(() => false);
    for (let i = 0; i < 240; i++) {
      ks.forEach((k, j) => {
        const d = dirs[Math.floor(j / LOADS.length)];
        const inp = inputs[j];
        inp.buttons = i === 30 ? BTN.ROLL : 0;
        inp.moveX = i >= 29 && i <= 30 ? d[0] : 0;
        inp.moveZ = i >= 29 && i <= 30 ? d[1] : 0;
      });
      sim.step(inputs);
      ks.forEach((k, j) => { if (k.state === 'roll') rolled[j] = true; });
    }
    ks.forEach((k, j) => {
      const tag = `${k.name} dir ${Math.floor(j / LOADS.length)}`;
      expect(rolled[j], tag).toBe(true);
      expect(finite(k), tag).toBe(true);
      expect(k.state, tag).toBe('stand');
      expect(k.headHeight(), tag).toBeGreaterThan(1.38);
      const moved = Math.hypot(k.pos.x - start[j].x, k.pos.z - start[j].z);
      expect(moved, tag).toBeGreaterThan(1.3);
      expect(moved, tag).toBeLessThan(3.2);
    });
    sim.dispose();
  });

  it('cai (de frente e de costas) e levanta', async () => {
    const { sim, ks, inputs } = await lineup(2);
    const fell = ks.map(() => false);
    for (let i = 0; i < 480; i++) {
      if (i === 30) ks.forEach((k, j) => {
        // empurrão no peito: metade cai de costas, metade de frente
        const dir = j < LOADS.length ? -1 : 1;
        k.fall();
        k.rag!.impulse(B.Chest, k.body.pos[B.Chest], v3(0, 0, dir * 60));
      });
      sim.step(inputs);
      ks.forEach((k, j) => { if (k.state === 'down') fell[j] = true; });
    }
    ks.forEach((k, j) => {
      expect(fell[j], k.name).toBe(true);
      expect(finite(k), k.name).toBe(true);
      expect(k.state, k.name).toBe('stand');
      expect(k.headHeight(), k.name).toBeGreaterThan(1.38);
    });
    sim.dispose();
  });

  it('anda e corre sem tropeçar', async () => {
    const { sim, ks, inputs } = await lineup();
    const z0 = ks.map((k) => k.pos.z);
    let minHead = 9;
    for (let i = 0; i < 360; i++) {
      inputs.forEach((inp: InputFrame) => { inp.moveZ = 1; inp.buttons = i > 180 ? BTN.SPRINT : 0; });
      sim.step(inputs);
      if (i > 30) for (const k of ks) minHead = Math.min(minHead, k.headHeight());
    }
    ks.forEach((k, j) => {
      expect(k.state, k.name).toBe('stand');
      expect(k.pos.z - z0[j], k.name).toBeGreaterThan(8);
    });
    expect(minHead).toBeGreaterThan(1.25);
    sim.dispose();
  });
});
