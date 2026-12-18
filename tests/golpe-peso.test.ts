// Golpe no ar: a lâmina não entra no chão (senão trava e chicoteia), a arma pesada não ganha velocidade de graça
// e o ritmo de cada arma (armado/golpe/recuperação) não muda. Medido com tests/medir-golpe.ts.
import { describe, expect, it } from 'vitest';
import { measureSwing } from './medir-golpe.ts';

// cortes: baixo e vertical são os que descem até o chão
const BAIXO = [-0.3, -1] as const, VERTICAL = [0.7, 0] as const;

describe('peso do golpe', () => {
  it('a ponta do montante não entra no chão nem chicoteia no corte baixo e no vertical', async () => {
    for (const [pitch, mx] of [BAIXO, VERTICAL]) {
      const m = await measureSwing('brute', pitch, mx);
      expect(m.ghostMinY).toBeGreaterThan(0.09);
      expect(m.tipMinY).toBeGreaterThan(0);
      // antes: 29 m/s no corte baixo com o fantasma a 18,7 (chicote de 55%)
      expect(m.tipPeak).toBeLessThan(m.ghostPeak * 1.25);
      // antes: 0,98 m de folga no vertical (a lâmina presa voltava atrasada)
      expect(m.overshoot).toBeLessThan(0.7);
    }
  });

  it('as outras armas longas também ficam acima do chão', async () => {
    for (const lo of ['duelist', 'axeman', 'mail']) {
      for (const [pitch, mx] of [BAIXO, VERTICAL]) {
        const m = await measureSwing(lo, pitch, mx);
        expect(m.ghostMinY, `${lo} ${pitch}`).toBeGreaterThan(0.09);
      }
    }
  });

  it('o ritmo de cada arma continua o mesmo (ticks de armado/golpe/recuperação)', async () => {
    const ritmo: Record<string, [number, number, number]> = {
      gambeson: [15, 16, 16], mail: [18, 20, 19], duelist: [21, 23, 22], brute: [28, 31, 29], axeman: [25, 27, 26], maceman: [20, 23, 21],
    };
    for (const [lo, r] of Object.entries(ritmo)) {
      const m = await measureSwing(lo, ...BAIXO);
      expect([m.windTicks, m.strikeTicks, m.recoverTicks], lo).toEqual(r);
    }
  });
});
