// Mira do arco: o raio da câmera (sobre o ombro) pelo centro da tela define o ponto; a flecha sai do arco em direção a
// ele. O que está sob a mira é o que se acerta: de perto (onde câmera e arco divergem muito), de média distância e a cavalo.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import { B } from '../src/sim/skeleton.ts';
import { aimCast, bowAimAt, type AimHit } from '../src/sim/combat/arrows.ts';
import type { Knight } from '../src/sim/knight/knight.ts';
import type { SimEvent } from '../src/sim/events.ts';

const hit: AimHit = { t: 0, knight: null, onTarget: false };
const ang = { yaw: 0, pitch: 0 };

/** Câmera atrás e acima do ombro (lado `side`), olhando para o ponto `look` do alvo: o centro da tela. */
function aim(sim: Sim, a: Knight, look: { x: number; y: number; z: number }, side: number, inp: InputFrame) {
  const ch = a.body.pos[B.Chest];
  const yaw = Math.atan2(look.x - ch.x, look.z - ch.z);
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  const cam = { x: ch.x - fx * 2.3 + fz * 0.66 * side, y: ch.y + 0.45, z: ch.z - fz * 2.3 - fx * 0.66 * side };
  const dx = look.x - cam.x, dy = look.y - cam.y, dz = look.z - cam.z, l = Math.hypot(dx, dy, dz);
  const dir = { x: dx / l, y: dy / l, z: dz / l };
  aimCast(sim, a, cam, dir, 140, hit);
  bowAimAt(a, cam.x + dir.x * hit.t, cam.y + dir.y * hit.t, cam.z + dir.z * hit.t, ang);
  inp.yaw = ang.yaw; inp.pitch = ang.pitch;
  return hit;
}

/** Tensiona, solta e diz se a flecha acertou o alvo `v`. `look` escolhe o ponto do alvo sob a mira. */
function shootAt(sim: Sim, a: Knight, v: Knight, ia: InputFrame, others: InputFrame[], side: number,
  look: (v: Knight) => { x: number; y: number; z: number }, move?: (inp: InputFrame) => void) {
  const ev: SimEvent[] = [];
  const step = (btn: number) => { aim(sim, a, look(v), side, ia); move?.(ia); ia.buttons = btn | (ia.buttons & ~BTN.ATTACK); sim.step([ia, ...others]); ev.push(...sim.events); };
  for (let i = 0; i < 60; i++) step(BTN.ATTACK);
  for (let i = 0; i < 60; i++) step(0);
  const shots = ev.filter((e) => e.type === 'arrowShot').length;
  const hits = ev.filter((e) => e.type === 'hit' && e.arrow && e.victim === v.id).length;
  return { shots, hits, onTarget: hit.onTarget };
}

async function range(dist: number, lateral = 0, seed = 5) {
  const sim = await Sim.create({ seed, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'archer', 'A');
  const v = sim.addKnight({ x: lateral, y: 0, z: dist }, Math.PI, 'gambeson', 'V');
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([ia, iv]);
  return { sim, a, v, ia, iv };
}
const chest = (v: Knight) => v.body.pos[B.Chest];

describe('mira do arco', () => {
  for (const d of [1.6, 2.5, 3.5]) {
    for (const side of [1, -1]) {
      it(`de perto (${d} m, ombro ${side > 0 ? 'direito' : 'esquerdo'}): a mira no peito acerta`, async () => {
        const r = await range(d, 0.3 * side);
        const s = shootAt(r.sim, r.a, r.v, r.ia, [r.iv], side, chest);
        expect(s.shots).toBe(1);
        expect(s.onTarget).toBe(true);
        expect(s.hits).toBe(1);
        r.sim.dispose();
      });
    }
  }

  it('de perto, mirando na beira do ombro dele, ainda converge na profundidade dele e acerta', async () => {
    const r = await range(2.2);
    const s = shootAt(r.sim, r.a, r.v, r.ia, [r.iv], 1, (v) => { const p = v.body.pos[B.UpperArmL]; return { x: p.x, y: p.y, z: p.z }; });
    expect(s.hits).toBe(1);
    r.sim.dispose();
  });

  it('a 10 m a mira no peito acerta (sem precisar entortar)', async () => {
    for (const side of [1, -1]) {
      const r = await range(10, 1.5 * side);
      const s = shootAt(r.sim, r.a, r.v, r.ia, [r.iv], side, chest);
      expect(s.onTarget).toBe(true);
      expect(s.hits).toBe(1);
      r.sim.dispose();
    }
  });

  it('mirando no vazio ao lado dele, não acerta', async () => {
    const r = await range(6);
    const s = shootAt(r.sim, r.a, r.v, r.ia, [r.iv], 1, (v) => ({ x: v.pos.x + 2.5, y: v.body.pos[B.Chest].y, z: v.pos.z }));
    expect(s.onTarget).toBe(false);
    expect(s.hits).toBe(0);
    r.sim.dispose();
  });

  it('a cavalo, galopando com o alvo de lado, a mira no peito acerta', async () => {
    const sim = await Sim.create({ seed: 2, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: -30 }, 0, 'archer', 'A');
    sim.addHorse({ x: 1.4, y: 0, z: -30 }, 0);
    const v = sim.addKnight({ x: 9, y: 0, z: -12 }, -Math.PI / 2, 'gambeson', 'V');
    const ia = neutralInput(0), iv = neutralInput(-Math.PI / 2);
    for (let i = 0; i < 90; i++) { ia.buttons = i < 2 ? BTN.INTERACT : 0; sim.step([ia, iv]); }
    expect(a.mount).toBe(0);
    // ganha velocidade reto (+z), depois atira de lado sem parar
    for (let i = 0; i < 120; i++) { ia.yaw = 0; ia.moveZ = 1; ia.moveX = 0; ia.buttons = BTN.SPRINT | BTN.JOG; sim.step([ia, iv]); }
    const h = sim.horses[0];
    expect(h.speed).toBeGreaterThan(6);
    const s = shootAt(sim, a, v, ia, [iv], 1, chest, (inp) => {
      // camera-relativo: com a mira apontada para +x, "frente do cavalo" (+z) é moveX = -1
      const yaw = inp.yaw, wx = 0, wz = 1;
      inp.moveZ = wx * Math.sin(yaw) + wz * Math.cos(yaw);
      inp.moveX = -wx * Math.cos(yaw) + wz * Math.sin(yaw);
      inp.buttons = BTN.SPRINT | BTN.JOG;
    });
    expect(s.shots).toBe(1);
    expect(s.hits).toBe(1);
    sim.dispose();
  });
});
