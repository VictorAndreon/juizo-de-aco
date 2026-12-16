// Clima na sim (determinístico pela seed): noite, chuva, vento e raios. Render e áudio só leem.
import type { Rng } from '../rng.ts';
import type { SimEvent } from '../events.ts';
import type { WorldDef } from './types.ts';

export class SimWeather {
  /** 0 = entardecer, 1 = noite */
  night = 0;
  rain = 0;
  wind = 0.3;
  /** Clima que muda: 0 = entardecer cinzento … 1 = noite de chuva com raios. */
  progress = 0;
  readonly dynamic: boolean;
  /** Quem manda no avanço (BR: a zona). Sem dono, avança sozinho em `cycle` segundos. */
  driven = false;
  cycle = 600;
  private nextThunder = 0;
  private readonly rng: Rng;

  constructor(world: WorldDef, rng: Rng) {
    this.rng = rng;
    this.dynamic = world.ambience === 'dusk-night';
    if (world.ambience === 'night-rain') { this.night = 1; this.rain = 0.85; this.wind = 0.55; }
    this.nextThunder = rng.range(4, 12);
  }

  /** Aplica o avanço (0..1) a noite, chuva e vento. */
  setProgress(p: number) {
    this.progress = Math.max(0, Math.min(1, p));
    const s = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    this.night = s(0.12, 0.8, this.progress);
    this.rain = s(0.3, 0.72, this.progress) * 0.9;
    this.wind = 0.3 + 0.35 * s(0.25, 0.9, this.progress);
  }

  step(dt: number, emit: (e: SimEvent) => void) {
    if (this.dynamic) this.setProgress(this.driven ? this.progress : this.progress + dt / this.cycle);
    if (this.rain < 0.5) return;
    this.nextThunder -= dt;
    if (this.nextThunder <= 0) {
      const near = this.rng.chance(0.3);
      emit({ type: 'thunder', delay: near ? this.rng.range(0.2, 0.9) : this.rng.range(1.2, 4.5), intensity: near ? this.rng.range(0.75, 1) : this.rng.range(0.3, 0.7) });
      this.nextThunder = this.rng.range(14, 38) * (1.4 - this.rain * 0.5);
    }
  }
}
