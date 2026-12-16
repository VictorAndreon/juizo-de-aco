// Trava pelo centro da tela e troca de alvo pelo puxão do mouse (comum às duas câmeras).
import { describe, expect, it } from 'vitest';
import { lockPick, lockSwitch } from '../src/ui/target.ts';

describe('escolha do alvo travado', () => {
  it('trava em quem está no centro da tela, não no mais perto; puxão vai para o vizinho do lado certo', () => {
    // câmera olha +Z; o mais perto está de lado, o do centro está mais longe
    const foes = [{ x: 2, z: 0.5 }, { x: 0, z: 6 }, { x: -3, z: 6 }];
    expect(lockPick(0, 0, 0, foes)).toBe(1);
    // direita da câmera olhando +Z é -X: o de x=-3 está à direita na tela
    expect(lockSwitch(0, 0, 0, foes, 1, 1)).toBe(2);
    expect(lockSwitch(0, 0, 0, foes, 1, -1)).toBe(0);
    expect(lockSwitch(0, 0, 0, foes, 2, 1)).toBe(-1); // nada mais à direita
  });

  it('só atrás da câmera: ainda trava (o de trás perde para qualquer um à frente)', () => {
    expect(lockPick(0, 0, 0, [{ x: 0, z: -3 }])).toBe(0);
    expect(lockPick(0, 0, 0, [{ x: 0, z: -2 }, { x: 4, z: 9 }])).toBe(1);
    expect(lockPick(0, 0, 0, [{ x: 0, z: 20 }])).toBe(-1); // longe demais
  });
});
