// Vozes sintetizadas por formantes: fonte glótica (dente de serra com polyBLEP, jitter, aspereza, soprosidade) passando
// por 4 formantes de vogal. Cada categoria tem contorno de altura, vogais e envelope próprios. Placeholder até os
// gritos gravados (freesound) entrarem por `npm run assets`.
import { Biquad, OnePole, curve, fadeEdges, normalize, rng, softClip, type Rand } from './dsp.ts';

export type VoiceCat = 'effort' | 'painLight' | 'painHeavy' | 'agony' | 'choke' | 'death' | 'breath' | 'moan' | 'burn';
export const VOICE_CATS: VoiceCat[] = ['effort', 'painLight', 'painHeavy', 'agony', 'choke', 'death', 'breath', 'moan', 'burn'];

/** Timbre de um "ator": altura base, escala dos formantes (tamanho do trato), aspereza e soprosidade. */
export interface Actor { f0: number; formant: number; rough: number; breathy: number }
export const ACTORS: Actor[] = [
  { f0: 108, formant: 1.0, rough: 0.35, breathy: 0.25 },
  { f0: 96, formant: 0.93, rough: 0.5, breathy: 0.2 },
  { f0: 124, formant: 1.06, rough: 0.25, breathy: 0.32 },
  { f0: 88, formant: 0.9, rough: 0.6, breathy: 0.18 },
];

// formantes (Hz) e larguras de banda de vogais de voz masculina
const V: Record<string, [number, number, number, number]> = {
  a: [760, 1150, 2450, 3400], e: [540, 1750, 2500, 3500], o: [560, 880, 2450, 3300], u: [400, 900, 2300, 3200],
  ə: [520, 1450, 2500, 3400], ʌ: [650, 1200, 2450, 3350], æ: [700, 1650, 2450, 3400], h: [700, 1300, 2500, 3500],
};
const BW = [80, 100, 140, 200];

interface Plan {
  dur: number;
  /** f0 relativo à base, por tempo normalizado */
  f0: [number, number][];
  /** amplitude por tempo */
  amp: [number, number][];
  /** sequência de vogais: [t, vogal] */
  vowels: [number, string][];
  /** brilho (corte da inclinação espectral, Hz) */
  bright: number;
  rough: number;
  breath: number;
  jitter: number;
  vibrato: [number, number];
  /** quebras de voz (saltos de altura) */
  breaks: number;
  /** vozeado 0..1 por tempo (sopro puro = 0) */
  voiced?: [number, number][];
  /** borbulhas (engasgo) */
  gurgle?: number;
  drive: number;
}

function plan(cat: VoiceCat, R: Rand, intensity: number): Plan {
  const r = (a: number, b: number) => a + (b - a) * R();
  const pick = <T,>(xs: T[]) => xs[Math.floor(R() * xs.length)];
  switch (cat) {
    case 'effort': {
      const d = r(0.2, 0.36);
      const peak = r(1.5, 1.95);
      return {
        dur: d, f0: [[0, peak * 0.9], [0.25, peak], [1, peak * 0.75]], amp: [[0, 0], [0.04, 1], [0.6, 0.8], [1, 0]],
        vowels: [[0, pick(['h', 'ə'])], [0.15, pick(['ʌ', 'ə', 'æ'])], [1, 'ə']], bright: 1400 + intensity * 800, rough: 0.35, breath: 0.35,
        jitter: 0.02, vibrato: [0, 0], breaks: 0, drive: 1.6,
      };
    }
    case 'painLight': {
      const d = r(0.32, 0.55);
      const peak = r(1.7, 2.3);
      return {
        dur: d, f0: [[0, peak * 0.85], [0.2, peak], [1, peak * 0.62]], amp: [[0, 0], [0.05, 1], [0.5, 0.75], [1, 0]],
        vowels: [[0, pick(['ʌ', 'a'])], [0.5, pick(['ə', 'u'])], [1, 'u']], bright: 1800, rough: 0.4, breath: 0.25,
        jitter: 0.025, vibrato: [6, 0.02], breaks: 0, drive: 1.8,
      };
    }
    case 'painHeavy': {
      const d = r(0.65, 1.05);
      const peak = r(2.3, 3.0);
      return {
        dur: d, f0: [[0, peak * 0.8], [0.15, peak], [0.55, peak * 0.92], [1, peak * 0.6]], amp: [[0, 0], [0.04, 1], [0.7, 0.85], [1, 0]],
        vowels: [[0, 'a'], [0.6, pick(['a', 'æ'])], [1, pick(['ə', 'o'])]], bright: 2600, rough: 0.6, breath: 0.25,
        jitter: 0.035, vibrato: [6.5, 0.025], breaks: 1, drive: 2.6,
      };
    }
    case 'agony':
    case 'burn': {
      const d = r(1.5, 2.4) * (cat === 'burn' ? 1.15 : 1);
      const peak = r(3.1, 4.0);
      return {
        dur: d, f0: [[0, peak * 0.75], [0.08, peak], [0.4, peak * 1.04], [0.7, peak * 0.93], [0.85, peak * 0.8], [1, peak * 0.6]],
        amp: [[0, 0], [0.04, 1], [0.45, 0.92], [0.55, 0.7], [0.62, 0.95], [0.88, 0.75], [1, 0]],
        vowels: [[0, 'a'], [0.45, pick(['a', 'æ', 'e'])], [0.75, pick(['o', 'a'])], [1, 'ə']], bright: 3400, rough: 0.75, breath: 0.3,
        jitter: 0.04, vibrato: [r(5, 7), 0.04], breaks: cat === 'burn' ? 4 : 2, drive: 3.2,
      };
    }
    case 'choke': {
      const d = r(1.0, 1.6);
      return {
        dur: d, f0: [[0, 1.3], [0.3, 1.1], [1, 0.7]], amp: [[0, 0], [0.05, 0.9], [0.5, 0.8], [1, 0]],
        vowels: [[0, 'u'], [0.5, 'o'], [1, 'u']], bright: 900, rough: 0.8, breath: 0.4, jitter: 0.08, vibrato: [0, 0], breaks: 3,
        voiced: [[0, 0.8], [0.3, 0.4], [0.6, 0.7], [1, 0.2]], gurgle: 1, drive: 2,
      };
    }
    case 'death': {
      const d = r(0.9, 1.5);
      return {
        dur: d, f0: [[0, 1.7], [0.2, 1.8], [0.7, 1.0], [1, 0.62]], amp: [[0, 0], [0.06, 1], [0.6, 0.6], [1, 0]],
        vowels: [[0, 'a'], [0.4, 'o'], [1, 'u']], bright: 1500, rough: 0.55, breath: 0.4, jitter: 0.04, vibrato: [4, 0.02], breaks: 1,
        voiced: [[0, 1], [0.75, 0.8], [1, 0.1]], drive: 1.8,
      };
    }
    case 'breath': {
      const d = r(0.85, 1.25);
      return {
        dur: d, f0: [[0, 1.2], [1, 1.1]], amp: [[0, 0], [0.18, 0.55], [0.38, 0.15], [0.45, 0.2], [0.55, 1], [1, 0]],
        vowels: [[0, 'h'], [0.45, 'ʌ'], [1, 'h']], bright: 1200, rough: 0.1, breath: 1, jitter: 0.02, vibrato: [0, 0], breaks: 0,
        voiced: [[0, 0], [0.5, 0], [0.6, 0.25 * intensity], [1, 0]], drive: 1,
      };
    }
    case 'moan': {
      const d = r(1.6, 2.8);
      const base = r(1.05, 1.35);
      return {
        dur: d, f0: [[0, base], [0.3, base * 1.12], [0.6, base * 0.95], [1, base * 0.78]], amp: [[0, 0], [0.15, 0.8], [0.5, 1], [0.8, 0.6], [1, 0]],
        vowels: [[0, pick(['o', 'u'])], [0.5, pick(['o', 'ə'])], [1, 'u']], bright: 1000, rough: 0.3, breath: 0.45, jitter: 0.03, vibrato: [r(3, 5), 0.05], breaks: 0,
        drive: 1.4,
      };
    }
  }
}

/** Gera uma tomada (mono). sr baixo basta para voz. */
export function synthVoice(cat: VoiceCat, actor: Actor, seed: number, intensity = 1, sr = 24000): Float32Array {
  const R = rng(seed * 7919 + VOICE_CATS.indexOf(cat) * 104729);
  const p = plan(cat, R, intensity);
  const n = Math.ceil(p.dur * sr);
  const out = new Float32Array(n);
  const fs = [0, 1, 2, 3].map(() => new Biquad(sr));
  const tilt1 = new OnePole(sr, p.bright), tilt2 = new OnePole(sr, p.bright * 1.4);
  const nf = new Biquad(sr).set('hp', 300, 0.7);
  const rough = p.rough * (0.6 + actor.rough * 0.8);
  const breathy = p.breath * (0.7 + actor.breathy);
  let ph = 0, jit = 0, jitT = 0, brk = 1, brkT = -1;
  const breakTimes = Array.from({ length: p.breaks }, () => 0.2 + R() * 0.65).sort();
  // borbulhas do engasgo: rajadas de AM
  let bub = 0, bubT = 0;
  const gains = [1, 0.55, 0.32, 0.18];
  let odd = false, shim = 1;
  for (let i = 0; i < n; i++) {
    const t = i / n, ts = i / sr;
    // formantes atualizados a cada 64 amostras
    if (i % 64 === 0) {
      let v0 = p.vowels[0][1], v1 = v0, u = 0;
      for (let k = 1; k < p.vowels.length; k++) if (t <= p.vowels[k][0]) { v0 = p.vowels[k - 1][1]; v1 = p.vowels[k][1]; u = (t - p.vowels[k - 1][0]) / (p.vowels[k][0] - p.vowels[k - 1][0]); break; }
      // altura puxa o F1 para cima (grito com a boca aberta)
      const lift = Math.min(1.35, 1 + Math.max(0, (actor.f0 * curve(p.f0, t)) - 250) / 900);
      for (let k = 0; k < 4; k++) {
        const f = (V[v0][k] + (V[v1][k] - V[v0][k]) * u) * actor.formant * (k === 0 ? lift : 1);
        fs[k].set('bp', f, f / (BW[k] * (1 + k * 0.1)));
      }
    }
    // jitter lento (deriva) + por período
    if (ts > jitT) { jit = (R() * 2 - 1) * p.jitter; jitT = ts + 0.02 + R() * 0.03; }
    if (brkT < 0 && breakTimes.length && t > breakTimes[0]) { breakTimes.shift(); brkT = ts; brk = R() < 0.5 ? 1.25 + R() * 0.2 : 0.8; }
    if (brkT >= 0 && ts - brkT > 0.05 + R() * 0.0005) { brk = 1 + (brk - 1) * 0.999; if (Math.abs(brk - 1) < 0.01) { brk = 1; brkT = -1; } }
    const vib = p.vibrato[1] ? Math.sin(2 * Math.PI * p.vibrato[0] * ts) * p.vibrato[1] : 0;
    const f0 = actor.f0 * curve(p.f0, t) * (1 + jit + vib) * brk;
    const dt = f0 / sr;
    ph += dt;
    if (ph >= 1) {
      ph -= 1;
      // novo período: alterna (dobra de período = sub-harmônico, voz rasgada) e varia a amplitude (shimmer)
      odd = !odd;
      shim = 1 - R() * 0.25 * rough;
    }
    // dente de serra com polyBLEP
    let saw = 2 * ph - 1;
    if (ph < dt) { const x = ph / dt; saw -= x + x - x * x - 1; }
    else if (ph > 1 - dt) { const x = (ph - 1) / dt; saw -= x * x + x + x + 1; }
    const sub = (odd ? 1 - rough * 0.55 : 1) * shim;
    let src = tilt2.run(tilt1.run(saw)) * sub;
    const voiced = p.voiced ? curve(p.voiced, t) : 1;
    // sopro modulado pela fase glótica
    const nz = nf.run(R() * 2 - 1) * breathy * (0.4 + 0.6 * (ph < 0.5 ? 1 : 0.3));
    src = src * voiced * 2.2 + nz * (0.6 + (1 - voiced));
    if (p.gurgle) {
      if (ts > bubT) { bub = R(); bubT = ts + 0.02 + R() * 0.06; }
      src *= 0.35 + bub * (0.65 + 0.4 * Math.sin(2 * Math.PI * 23 * ts));
    }
    let y = 0;
    for (let k = 0; k < 4; k++) y += fs[k].run(src) * gains[k];
    out[i] = y * curve(p.amp, t);
  }
  normalize(out, 0.7);
  softClip(out, p.drive * (0.7 + intensity * 0.3));
  fadeEdges(out, sr, 0.004, 0.04);
  return normalize(out, 0.85);
}
