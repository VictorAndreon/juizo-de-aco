import { expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { tiltyardWorld } from '../src/sim/world/arenas.ts';
import { neutralInput, BTN } from '../src/sim/input.ts';
import { B } from '../src/sim/skeleton.ts';

it('o cavaleiro fica na sela no passo, no galope e nas curvas (sem escorregar à frente)', async () => {
  const sim = await Sim.create({ seed: 1, mode: 'sandbox', world: tiltyardWorld() });
  const k = sim.addKnight({ x: -20, y: 0, z: -20 }, 0, 'duelist', 'V');
  sim.addHorse({ x: -18.6, y: 0, z: -20 }, 0);
  const ik = neutralInput(0);
  for (let i = 0; i < 90; i++) { ik.buttons = i < 2 ? BTN.INTERACT : 0; sim.step([ik]); }
  const h = sim.horses[0], v = { x: 0, y: 0, z: 0 };
  expect(k.mount).toBe(0);
  for (const [btn, turn] of [[0, 0], [BTN.SPRINT | BTN.JOG, 0], [BTN.SPRINT | BTN.JOG, 0.5], [0, 1.2]] as const) {
    let along = 0, side = 0;
    for (let i = 0; i < 150; i++) {
      ik.moveZ = 1; ik.buttons = btn; ik.yaw = h.yaw + turn;
      sim.step([ik]);
      h.saddle(v);
      const p = k.body.pos[B.Pelvis], fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
      const dx = p.x - v.x, dz = p.z - v.z;
      along = Math.max(along, Math.abs(dx * fx + dz * fz)); side = Math.max(side, Math.abs(dx * fz - dz * fx));
    }
    expect(k.mount).toBe(0);
    expect(along).toBeLessThan(0.05);
    expect(side).toBeLessThan(0.06);
  }
  sim.dispose();
});
