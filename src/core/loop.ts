// Loop de passo fixo: a sim roda a 60 Hz; o render interpola com alpha.
import { DT } from '../sim/constants.ts';

export class FixedLoop {
  private acc = 0;
  private last = 0;
  private running = false;
  /** Escala de tempo local (câmera lenta). Só usada offline. */
  timeScale = 1;
  /** Pausa a sim (menus). */
  paused = false;
  maxStepsPerFrame = 5;
  simMs = 0;
  private readonly stepFn: () => void;
  private readonly renderFn: (alpha: number, frameDt: number, rawMs: number) => void;
  constructor(stepFn: () => void, renderFn: (alpha: number, frameDt: number, rawMs: number) => void) {
    this.stepFn = stepFn; this.renderFn = renderFn;
  }
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const rawMs = now - this.last;
      const dt = Math.min(0.1, rawMs / 1000);
      this.last = now;
      if (!this.paused) {
        this.acc += dt * this.timeScale;
        let n = 0;
        const t0 = performance.now();
        while (this.acc >= DT && n < this.maxStepsPerFrame) { this.stepFn(); this.acc -= DT; n++; }
        if (n === this.maxStepsPerFrame) this.acc = 0;
        this.simMs = performance.now() - t0;
      }
      this.renderFn(this.acc / DT, dt, rawMs);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  stop() { this.running = false; }
}
