// Piloto do agarrão para prints e demonstrações: o "jogador" anda até o adversário, agarra com C e, se pedido, derruba.
// Só produz InputFrame (como um jogador faria); a sim decide se pega e se a técnica funciona.
import { BTN } from '../sim/input.ts';
import { wrapAngle } from '../sim/math.ts';
import type { Match } from './match.ts';
import { DM } from '../sim/dmath.ts';

export interface GrabPilot {
  /** passe como `override` de `match.step` */
  drive: (m: Match) => void;
  /** segurando há quantos segundos (0 = não está segurando) */
  holding: number;
}

/** `move`: null só segura (o print congela segurando); 'throw' derruba (esquerdo) depois de `wait` s segurando. */
export function grabPilot(move: 'throw' | null, wait = 0.3, from = 2): GrabPilot {
  const gp: GrabPilot = {
    holding: 0,
    drive(m) {
      const p = m.player, f = m.foe;
      if (!p || !f || p.dead || f.dead || m.simT < from) return;
      const inp = m.inputs[p.id], c = p.combat;
      if (c.act === 'hold' && c.holdId === f.id) {
        gp.holding += 1 / 60;
        inp.buttons = 0; inp.moveX = 0; inp.moveZ = 0;
        if (move === 'throw' && gp.holding >= wait && c.grapMove === null) inp.buttons = BTN.ATTACK;
        return;
      }
      gp.holding = 0;
      if (c.act !== 'none' || p.state !== 'stand') return;
      // toma o controle do bot: encara, aproxima e estende a mão quando chega ao alcance
      const dx = f.pos.x - p.pos.x, dz = f.pos.z - p.pos.z, d = DM.hypot(dx, dz);
      const yaw = DM.atan2(dx, dz);
      inp.yaw = yaw; inp.lockTarget = f.id; inp.moveX = 0;
      inp.moveZ = d > 1.0 ? 1 : 0;
      inp.buttons = d < 1.2 && Math.abs(wrapAngle(p.yaw - yaw)) < 0.3 && f.state === 'stand' && f.combat.holdId < 0 ? BTN.GRAB : 0;
    },
  };
  return gp;
}
