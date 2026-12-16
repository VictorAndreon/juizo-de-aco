// IK analítico de duas juntas para braços (seguindo a espada) e pernas (seguindo os pés).
// Ossos de membro apontam para -Y local; a dobradiça (cotovelo/joelho) gira em torno de X local.
import {
  clamp, q4, qConj, qFromAxisAngle, qFromBasis, qMul, qNorm, qTwistAngle, v3, vAdd, vAddScaled, vCopy, vCross,
  vDot, vLen, vNorm, vScale, vSub, type Q4, type V3,
} from '../math.ts';

const _d = v3(), _bend = v3(), _e = v3(), _w = v3(), _du = v3(), _df = v3(), _xu = v3(), _yu = v3(), _zu = v3(), _tmp = v3();
const _yf = v3(), _zf = v3(), _qInv = q4(), _rel = q4(), _tw = q4();
const Y_AXIS = { x: 0, y: 1, z: 0 };

export interface TwoBoneResult {
  /** Rotações de mundo do osso de cima e do de baixo. */
  upper: Q4; lower: Q4;
  /** Posição da junta do meio e da ponta alcançada. */
  mid: V3; end: V3;
  reach: number;
}

/**
 * Resolve uma cadeia de dois ossos.
 * @param root posição da junta raiz (ombro/quadril)
 * @param target posição desejada da ponta (pulso/tornozelo)
 * @param pole direção para onde a junta do meio deve apontar (cotovelo/joelho)
 * @param bendSign +1: o osso de baixo dobra para +Z local do de cima (braço); -1: para -Z (perna)
 */
export function solveTwoBone(root: V3, target: V3, l1: number, l2: number, pole: V3, bendSign: number, out: TwoBoneResult): TwoBoneResult {
  vSub(_d, target, root);
  let d = vLen(_d);
  const dist = d;
  d = clamp(d, Math.abs(l1 - l2) + 0.005, l1 + l2 - 0.0005);
  if (dist < 1e-6) vCopy(_d, { x: 0, y: -1, z: 0 }); else vScale(_d, _d, 1 / dist);
  // direção de dobra: componente do polo perpendicular ao eixo raiz-alvo
  vAddScaled(_bend, pole, _d, -vDot(pole, _d));
  if (vLen(_bend) < 1e-5) { vCross(_bend, _d, { x: 1, y: 0, z: 0 }); }
  vNorm(_bend, _bend);
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // cotovelo/joelho
  vScale(_e, _d, l1 * cosA); vAddScaled(_e, _e, _bend, l1 * sinA); vAdd(_e, _e, root);
  vAddScaled(_w, root, _d, d);
  vSub(_du, _e, root); vNorm(_du, _du);
  vSub(_df, _w, _e); vNorm(_df, _df);
  // referencial do osso de cima: y = -dir; z = lado para onde o de baixo dobra (sinal), x = y × z
  vScale(_yu, _du, -1);
  vAddScaled(_zu, _df, _du, -vDot(_df, _du));
  if (vLen(_zu) < 1e-3) vScale(_zu, _bend, -1); // reta: usa o polo (a junta aponta para o polo; o osso dobra ao contrário)
  vNorm(_zu, _zu);
  vScale(_zu, _zu, bendSign);
  vCross(_xu, _yu, _zu); vNorm(_xu, _xu);
  vCross(_zu, _xu, _yu);
  qFromBasis(out.upper, _xu.x, _xu.y, _xu.z, _yu.x, _yu.y, _yu.z, _zu.x, _zu.y, _zu.z);
  // osso de baixo: mesma dobradiça (x)
  vScale(_yf, _df, -1);
  vCross(_zf, _xu, _yf); vNorm(_zf, _zf);
  qFromBasis(out.lower, _xu.x, _xu.y, _xu.z, _yf.x, _yf.y, _yf.z, _zf.x, _zf.y, _zf.z);
  vCopy(out.mid, _e); vCopy(out.end, _w);
  out.reach = dist;
  return out;
}

export function newTwoBone(): TwoBoneResult { return { upper: q4(), lower: q4(), mid: v3(), end: v3(), reach: 0 }; }

/**
 * Distribui o twist (pronação) entre antebraço e mão: o antebraço gira em torno do próprio eixo para que a mão
 * precise só de swing. Altera `lower` no lugar e devolve a rotação local da mão.
 */
export function distributeTwist(lower: Q4, hand: Q4, maxTwist: number, outHandLocal: Q4): Q4 {
  qMul(_rel, qConj(_qInv, lower), hand);
  qNorm(_rel, _rel);
  const tw = clamp(qTwistAngle(_rel, Y_AXIS), -maxTwist, maxTwist);
  qFromAxisAngle(_tw, 0, 1, 0, tw);
  qMul(lower, lower, _tw);
  qNorm(lower, lower);
  qMul(outHandLocal, qConj(_qInv, lower), hand);
  return qNorm(outHandLocal, outHandLocal);
}

/** Rotação de mão a partir da direção da lâmina (+Z local) e da direção do fio verdadeiro (-Y local). */
export function handFromBlade(out: Q4, bladeDir: V3, edgeDir: V3): Q4 {
  const z = vNorm(v3(), bladeDir);
  const yRaw = vScale(v3(), edgeDir, -1);
  const y = vNorm(v3(), vAddScaled(_tmp, yRaw, z, -vDot(yRaw, z)));
  if (vLen(y) < 1e-4) { vCross(y, z, { x: 1, y: 0, z: 0 }); vNorm(y, y); }
  const x = vCross(v3(), y, z);
  return qFromBasis(out, x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z);
}

/** world -> local relativo ao pai. */
export function toLocal(out: Q4, parentWorld: Q4, childWorld: Q4): Q4 {
  qMul(out, qConj(_qInv, parentWorld), childWorld);
  return qNorm(out, out);
}

