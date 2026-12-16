// F3: sons sintetizados (placeholder dos samples): todos finitos, audíveis, sem estourar; vozes variam por tomada.
import { describe, expect, it } from 'vitest';
import { synthSfx, SFX_KINDS } from '../src/audio/sfx.ts';
import { ACTORS, synthVoice, VOICE_CATS } from '../src/audio/voice.ts';

function stats(x: Float32Array) {
  let peak = 0, sum = 0, bad = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak, rms: Math.sqrt(sum / x.length), bad };
}

describe('áudio sintetizado', () => {
  it('todos os efeitos são finitos, audíveis e sem clipar', () => {
    for (const k of SFX_KINDS) {
      const s = stats(synthSfx(k, 1));
      expect(s.bad, k).toBe(0);
      expect(s.peak, k).toBeLessThanOrEqual(1);
      expect(s.rms, k).toBeGreaterThan(0.005);
    }
  });

  it('todas as vozes de todos os atores são finitas e audíveis; tomadas diferem', () => {
    for (const c of VOICE_CATS) for (let a = 0; a < ACTORS.length; a++) {
      const x = synthVoice(c, ACTORS[a], 1);
      const s = stats(x);
      expect(s.bad, `${c}/${a}`).toBe(0);
      expect(s.peak, `${c}/${a}`).toBeLessThanOrEqual(1);
      expect(s.rms, `${c}/${a}`).toBeGreaterThan(0.01);
    }
    const a = synthVoice('agony', ACTORS[0], 1), b = synthVoice('agony', ACTORS[0], 2);
    expect(a.length === b.length && a.every((v, i) => v === b[i])).toBe(false);
    // gritos de agonia são longos; esforço é curto
    expect(a.length / 24000).toBeGreaterThan(1.2);
    expect(synthVoice('effort', ACTORS[1], 3).length / 24000).toBeLessThan(0.45);
  });
});
