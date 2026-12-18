import { describe, it, expect } from 'vitest';
import { bowTrackStep, BOW_TRACK_LIM, type BowTrack } from '../src/ui/freecam.ts';
import { keyRows } from '../src/ui/keyhints.ts';
import { Sim } from '../src/sim/sim.ts';
import { neutralInput } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';

// direção da câmera para o yaw/pitch da entrada (como a câmera em terceira pessoa: pitch da câmera = 0.1 - pitch*0.8, >0 olha para baixo)
const camAngles = (yaw: number, pitch: number) => ({ yaw, v: pitch * 0.8 - 0.1 });

describe('Tab com o arco: segue o alvo e o mouse mira em volta dele', () => {
  it('sem mexer o mouse, a câmera (o centro da tela, a mira) vai para o peito do alvo e o acompanha', () => {
    const st: BowTrack = { offYaw: 0, offPitch: 0, setYaw: 0.9, setPitch: 0.3 };
    let yaw = 0.9, pitch = 0.3;
    const cam = { x: 0, y: 1.8, z: 0 };
    let chest = { x: 3, y: 1.3, z: 12 };
    for (let i = 0; i < 90; i++) ({ yaw, pitch } = bowTrackStep(st, yaw, pitch, cam, chest, 1 / 60));
    let a = camAngles(yaw, pitch);
    expect(a.yaw).toBeCloseTo(Math.atan2(3, 12), 2);
    expect(a.v).toBeCloseTo(Math.atan2(-0.5, Math.hypot(3, 12)), 2);
    // o alvo anda de lado: a mira vai junto
    chest = { x: -6, y: 1.3, z: 10 };
    for (let i = 0; i < 90; i++) ({ yaw, pitch } = bowTrackStep(st, yaw, pitch, cam, chest, 1 / 60));
    a = camAngles(yaw, pitch);
    expect(a.yaw).toBeCloseTo(Math.atan2(-6, 10), 2);
  });

  it('o que o mouse mexe vira desvio que fica (mirar acima para a queda), até o limite', () => {
    const st: BowTrack = { offYaw: 0, offPitch: 0, setYaw: 0, setPitch: 0 };
    let yaw = 0, pitch = 0;
    const cam = { x: 0, y: 1.8, z: 0 }, chest = { x: 0, y: 1.8, z: 30 };
    for (let i = 0; i < 60; i++) ({ yaw, pitch } = bowTrackStep(st, yaw, pitch, cam, chest, 1 / 60));
    // mouse para cima e um pouco para o lado, uma vez
    pitch += 0.1; yaw += 0.05;
    for (let i = 0; i < 120; i++) ({ yaw, pitch } = bowTrackStep(st, yaw, pitch, cam, chest, 1 / 60));
    const a = camAngles(yaw, pitch);
    expect(a.v).toBeCloseTo(0.08, 2); // 0,1 de entrada = 0,08 rad de câmera acima do alvo
    expect(a.yaw).toBeCloseTo(0.05, 2);
    // mouse muito longe: para no limite, não perde o alvo
    pitch += 3;
    for (let i = 0; i < 120; i++) ({ yaw, pitch } = bowTrackStep(st, yaw, pitch, cam, chest, 1 / 60));
    expect(camAngles(yaw, pitch).v).toBeCloseTo(BOW_TRACK_LIM, 2);
  });

  it('o painel mostra o Tab do arco: seguir, soltar e o mouse em volta do alvo', async () => {
    const sim = await Sim.create({ seed: 9, mode: 'sandbox', world: flatWorld() });
    const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, 'archer', 'A');
    const f = sim.addKnight({ x: 0, y: 0, z: 8 }, Math.PI, 'duelist', 'V');
    for (let i = 0; i < 30; i++) sim.step([neutralInput(0), neutralInput(Math.PI)]);
    const base = { me: a, foe: f, threat: null, loot: null, guardDir: false, locked: false, freeCam: true };
    const off = keyRows(base).find((r) => r.k === 'Tab')!;
    expect(off.t).toBe('seguir o alvo do centro');
    const on = keyRows({ ...base, bowTrack: true });
    expect(on.find((r) => r.k === 'Tab')!.t).toBe('soltar o alvo');
    expect(on.some((r) => r.k === 'Mouse')).toBe(true);
    sim.dispose();
  });
});
