// Câmera livre: o cavaleiro vira para onde anda; ao golpear vira para a câmera; S + esquerdo rola para trás e corta.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import { wrapAngle } from '../src/sim/math.ts';
import type { Knight } from '../src/sim/knight/knight.ts';
import { FreeControl } from '../src/ui/freecam.ts';

async function setup() {
  const sim = await Sim.create({ seed: 9, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'fullplate', 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: 8 }, Math.PI, 'gambeson', 'V');
  const iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([neutralInput(0), iv]);
  return { sim, a, v, iv };
}

/** Um passo com a câmera livre: teclado (relativo à câmera), yaw da câmera e botões crus. */
function step(sim: Sim, fc: FreeControl, a: Knight, iv: InputFrame, cam: number, mx: number, mz: number, buttons: number) {
  const f: InputFrame = { ...neutralInput(cam), moveX: mx, moveZ: mz, buttons };
  fc.apply(f, { yaw: a.yaw, state: a.state, busy: a.combat.act !== 'none' });
  sim.step([f, iv]);
  return f;
}

describe('câmera livre', () => {
  it('andando, o cavaleiro vira para onde anda (não encara a câmera)', async () => {
    const { sim, a, iv } = await setup();
    const fc = new FreeControl();
    const x0 = a.pos.x;
    for (let i = 0; i < 90; i++) step(sim, fc, a, iv, 0, 1, 0, 0); // D com a câmera para +Z
    // direita da câmera olhando para +Z é -X: anda para -X e vira para lá
    expect(a.pos.x).toBeLessThan(x0 - 1);
    expect(Math.abs(wrapAngle(a.yaw + Math.PI / 2))).toBeLessThan(0.2);
    // parado: não volta a encarar a câmera
    for (let i = 0; i < 30; i++) step(sim, fc, a, iv, 0, 0, 0, 0);
    expect(Math.abs(wrapAngle(a.yaw + Math.PI / 2))).toBeLessThan(0.2);
    sim.dispose();
  });

  it('golpe apertado de costas para a câmera: vira e o corte sai para onde a câmera olha', async () => {
    const { sim, a, iv } = await setup();
    const fc = new FreeControl();
    // cavaleiro olhando para +Z, câmera para -Z
    let startYaw = NaN;
    for (let i = 0; i < 60; i++) {
      step(sim, fc, a, iv, Math.PI, 0, 0, i < 2 ? BTN.ATTACK : 0);
      if (Number.isNaN(startYaw) && a.combat.act === 'cut') startYaw = a.yaw;
    }
    expect(Number.isNaN(startYaw)).toBe(false);
    expect(Math.abs(wrapAngle(startYaw - Math.PI))).toBeLessThan(0.75);
    sim.dispose();
  });

  it('S + esquerdo: rola para trás e corta saindo do rolamento', async () => {
    const { sim, a, iv } = await setup();
    const fc = new FreeControl();
    let rolled = false, cutAfter = false;
    const z0 = a.pos.z;
    for (let i = 0; i < 100; i++) {
      step(sim, fc, a, iv, 0, 0, -1, i < 2 ? BTN.ATTACK : 0);
      if (a.state === 'roll') rolled = true;
      if (rolled && a.combat.act === 'cut') cutAfter = true;
    }
    expect(rolled).toBe(true);
    expect(cutAfter).toBe(true);
    expect(a.pos.z).toBeLessThan(z0 - 0.5); // foi para trás (a câmera olha para +Z)
    sim.dispose();
  });
});

describe('painel na câmera livre', () => {
  it('mostra o recuo com corte perto do inimigo', async () => {
    const { keyRows } = await import('../src/ui/keyhints.ts');
    const { sim, a, v } = await setup();
    v.pos.z = 2; // perto
    const rows = keyRows({ me: a, foe: v, threat: null, loot: null, guardDir: false, locked: false, freeCam: true });
    expect(rows.length).toBeLessThanOrEqual(6);
    expect(rows.some((r) => r.k === 'S+Esq')).toBe(true);
    sim.dispose();
  });
});

describe('mira do centro da tela', () => {
  it('o raio acha a parte do corpo e a zona escolhe a altura do golpe', async () => {
    const { rayPick, zoneOf } = await import('../src/ui/freecam.ts');
    const body = [{ x: 0, z: 5, pelvisY: 0.95, headY: 1.65 }];
    const head = rayPick(0, 1.7, 0, 0, 0, 1, body)!;
    expect(zoneOf(head.u).zone).toBe('cabeca');
    const d = Math.hypot(1, 0.1);
    const chest = rayPick(0, 1.7, 0, 0, -0.1 / d, 1 / d, body)!;
    expect(zoneOf(chest.u).zone).toBe('peito');
    expect(rayPick(1, 1.7, 0, 0, 0, 1, body)).toBeNull();
    // limiares batem com os da sim: cabeça = corte alto e estocada no rosto; pernas = corte baixo
    expect(zoneOf(1).pitch).toBeGreaterThan(0.31);
    expect(zoneOf(1).pitch).toBeLessThan(0.55);
    expect(zoneOf(-0.6).pitch).toBeLessThan(-0.22);
  });

  it('golpeando com mira, o corpo vira para o ponto mas o W continua andando para onde a câmera olha', async () => {
    const fc = new FreeControl();
    const f: InputFrame = { ...neutralInput(0), moveZ: 1, buttons: BTN.ATTACK };
    fc.apply(f, { yaw: 0.4, state: 'stand', busy: false }, { yaw: 0.4, pitch: 0.22, zone: 'pescoco' });
    expect(f.yaw).toBeCloseTo(0.4);
    expect(f.pitch).toBeCloseTo(0.22);
    // mesma conta da sim: mundo = frente*z + direita*x
    const wx = Math.sin(f.yaw) * f.moveZ - Math.cos(f.yaw) * f.moveX, wz = Math.cos(f.yaw) * f.moveZ + Math.sin(f.yaw) * f.moveX;
    expect(wx).toBeCloseTo(0);
    expect(wz).toBeCloseTo(1);
  });
});
