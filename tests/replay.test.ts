import { describe, it, expect } from 'vitest';
import { ReplayBuffer, BONE_F } from '../src/render/replay.ts';

describe('replay da morte (buffer de poses)', () => {
  const fillAt = (t: number) => (id: number, out: Float32Array) => {
    if (id === 9) return false;
    out[0] = t * 10 + id; out[1] = 0; out[2] = 0;
    const a = t * 0.5; out[3] = 0; out[4] = Math.sin(a / 2); out[5] = 0; out[6] = Math.cos(a / 2);
    return true;
  };

  it('guarda só a janela pedida e interpola entre quadros', () => {
    const rb = new ReplayBuffer(1, 2);
    for (let i = 0; i <= 300; i++) rb.push(i / 60, [0, 1, 9], fillAt(i / 60));
    expect(rb.last).toBeCloseTo(5, 5);
    expect(rb.first).toBeGreaterThanOrEqual(5 - 2 - 1 / 60);
    const out = new Float32Array(BONE_F);
    expect(rb.sample(1, 4.5 + 1 / 120, out)).toBe(true);
    expect(out[0]).toBeCloseTo((4.5 + 1 / 120) * 10 + 1, 3);
    expect(Math.hypot(out[3], out[4], out[5], out[6])).toBeCloseTo(1, 5);
    expect(out[4]).toBeCloseTo(Math.sin((4.5 + 1 / 120) * 0.25), 3);
    // fora da janela: prende no primeiro/último quadro
    rb.sample(0, 99, out); expect(out[0]).toBeCloseTo(50, 3);
    // quem não foi gravado não tem pose
    expect(rb.sample(9, 4.5, out)).toBe(false);
  });

  it('reaproveita os buffers (sem alocar a cada quadro) e ignora tempo repetido', () => {
    const rb = new ReplayBuffer(4, 1);
    for (let i = 0; i < 600; i++) rb.push(i / 60, [0], fillAt(i / 60));
    const n = rb.length;
    rb.push(rb.last, [0], fillAt(0));
    expect(rb.length).toBe(n);
    expect(n).toBeLessThan(70);
    rb.clear();
    expect(rb.length).toBe(0);
    expect(rb.sample(0, 1, new Float32Array(4 * BONE_F))).toBe(false);
  });
});
