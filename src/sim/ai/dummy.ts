// Boneco de treino (F2): comportamentos fixos, determinísticos pelo tick. O bot de verdade vem na F4.
import { BTN, type InputFrame } from '../input.ts';
import type { Knight } from '../knight/knight.ts';
import { executable } from '../combat/execution.ts';
import { DM } from '../dmath.ts';

export type DummyMode = 'idle' | 'guard' | 'attack' | 'duel';

const PITCHES = [0, 0.4, 0.7, -0.4, 0, 0.4];

export function dummyInput(mode: DummyMode, k: Knight, target: Knight | null, tick: number, out: InputFrame): InputFrame {
  out.moveX = 0; out.moveZ = 0; out.buttons = 0; out.pitch = 0;
  if (!target || target.dead || k.dead) return out;
  const dx = target.pos.x - k.pos.x, dz = target.pos.z - k.pos.z;
  out.yaw = DM.atan2(dx, dz);
  out.lockTarget = target.id;
  const dist = DM.hypot(dx, dz);
  if (mode === 'idle') return out;
  if (mode === 'guard') { out.buttons = BTN.GUARD; return out; }
  // alvo no chão ou atordoado: chega perto e executa
  if (executable(target)) {
    if (dist > 1.4) out.moveZ = 1;
    else if (tick % 20 === 0) out.buttons = BTN.INTERACT;
    return out;
  }
  // aproxima até a distância de golpe
  if (dist > 1.9) out.moveZ = 1; else if (dist < 1.3) out.moveZ = -0.6;
  const period = mode === 'attack' ? 80 : 130;
  const phase = tick % period;
  const n = Math.floor(tick / period);
  if (mode === 'duel') {
    if (target.combat.attacking || target.combat.act === 'kick') out.buttons |= BTN.GUARD;
    if (k.combat.riposte > 0 && dist < 2.1) { out.buttons = BTN.ATTACK; out.pitch = PITCHES[n % PITCHES.length]; return out; }
  }
  if (phase < 3 && dist < 2.2) {
    const kind = n % 6;
    out.buttons = kind === 4 ? BTN.THRUST : kind === 5 && dist < 1.4 ? BTN.KICK : BTN.ATTACK;
    out.pitch = PITCHES[n % PITCHES.length];
    out.moveX = n % 2 ? 1 : -1;
  }
  return out;
}
