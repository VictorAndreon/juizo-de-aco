// Escolha do alvo travado (comum às duas câmeras): quem está no centro da tela primeiro, depois o mais perto;
// troca para o vizinho à esquerda/direita na tela com um gesto do mouse. Base: guia de lock-on do Elden Ring
// melhorado (alvo no centro da mira, deliberado) e seleção direcional por cone + pontuação.
export interface TargetPos { x: number; z: number }

/** Trava: prefere quem está perto do centro da tela (ângulo da câmera) e depois o mais perto; atrás da câmera só se não houver ninguém à frente. */
export function lockPick(px: number, pz: number, camYaw: number, bodies: TargetPos[], range = 14): number {
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  let best = -1, bs = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const dx = b.x - px, dz = b.z - pz, d = Math.hypot(dx, dz);
    if (d > range || d < 1e-3) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d)));
    const s = ang + d / range + (ang > 1.3 ? 3 : 0);
    if (s < bs) { bs = s; best = i; }
  }
  return best;
}

/** Troca de alvo travado: o próximo à esquerda (-1) ou à direita (+1) do atual, visto da câmera. */
export function lockSwitch(px: number, pz: number, camYaw: number, bodies: TargetPos[], current: number, side: number, range = 14): number {
  const ang = (b: TargetPos) => {
    // ângulo em relação à câmera: positivo à direita da tela (direita da câmera = (-cos, sin))
    const dx = b.x - px, dz = b.z - pz;
    const right = -dx * Math.cos(camYaw) + dz * Math.sin(camYaw), fwd = dx * Math.sin(camYaw) + dz * Math.cos(camYaw);
    return Math.atan2(right, fwd);
  };
  const a0 = current >= 0 ? ang(bodies[current]) : 0;
  let best = -1, bd = Infinity;
  for (let i = 0; i < bodies.length; i++) {
    if (i === current) continue;
    const b = bodies[i];
    if (Math.hypot(b.x - px, b.z - pz) > range) continue;
    const d = (ang(b) - a0) * side;
    if (d > 0.02 && d < bd) { bd = d; best = i; }
  }
  return best;
}
