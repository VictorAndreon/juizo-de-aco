// Clima na sim (determinístico pela seed): noite, chuva, vento e raios. Render e áudio só leem.
import type { Rng } from '../rng.ts';
import type { SimEvent } from '../events.ts';
import type { WorldDef } from './types.ts';

export class SimWeather {
  /** 0 = entardecer, 1 = noite */
  night = 0;
  rain = 0;
  wind = 0.3;
  private nextThunder = 0;
  private readonly rng: Rng;

  constructor(world: WorldDef, rng: Rng) {
    this.rng = rng;
    if (world.ambience === 'night-rain') { this.night = 1; this.rain = 0.85; this.wind = 0.55; }
    this.nextThunder = rng.range(4, 12);
  }

  step(dt: number, emit: (e: SimEvent) => void) {
    if (this.rain < 0.5) return;
    this.nextThunder -= dt;
    if (this.nextThunder <= 0) {
      const near = this.rng.chance(0.3);
      emit({ type: 'thunder', delay: near ? this.rng.range(0.2, 0.9) : this.rng.range(1.2, 4.5), intensity: near ? this.rng.range(0.75, 1) : this.rng.range(0.3, 0.7) });
      this.nextThunder = this.rng.range(14, 38) * (1.4 - this.rain * 0.5);
    }
  }
}
