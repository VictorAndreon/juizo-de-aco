// Autoajuste: na 1ª execução começa no Baixo, mede 10 s e sobe se sobrar folga. Resolução dinâmica segura os 60 fps.
import { PRESET_ORDER, savePreset, savedPreset, type PresetName } from './presets.ts';
import type { Gfx } from './gfx.ts';

const BUDGET = 1000 / 60;

export class PerfTuner {
  private samples: number[] = [];
  private t = 0;
  private tuning: boolean;
  private lastScaleChange = 0;
  private smoothed = BUDGET;
  onPresetChange?: (p: PresetName) => void;
  private gfx: Gfx;
  constructor(gfx: Gfx, firstRun = savedPreset() === null) {
    this.gfx = gfx;
    this.tuning = firstRun;
  }
  get isTuning() { return this.tuning; }
  /** O jogador escolheu o preset no menu: para de medir. */
  cancel() { this.tuning = false; }
  frame(frameMs: number, now: number) {
    this.smoothed = this.smoothed * 0.95 + Math.min(frameMs, 100) * 0.05;
    if (this.tuning) {
      this.t += frameMs;
      if (this.t > 1500) this.samples.push(frameMs); // ignora o aquecimento
      if (this.t > 11500) {
        const s = [...this.samples].sort((a, b) => a - b);
        const p95 = s[Math.floor(s.length * 0.95)] ?? 99;
        const cur = PRESET_ORDER.indexOf(this.gfx.preset.name);
        if (p95 < BUDGET * 0.62 && cur < PRESET_ORDER.length - 1) {
          const next = PRESET_ORDER[cur + 1];
          this.gfx.setPreset(next);
          this.onPresetChange?.(next);
          this.samples = []; this.t = 0;
        } else {
          if (p95 > BUDGET * 1.15 && cur > 0) { this.gfx.setPreset(PRESET_ORDER[cur - 1]); this.onPresetChange?.(PRESET_ORDER[cur - 1]); }
          this.tuning = false;
          savePreset(this.gfx.preset.name);
        }
      }
      return;
    }
    // resolução dinâmica
    if (now - this.lastScaleChange < 2000) return;
    if (this.smoothed > BUDGET * 1.08) { this.gfx.setRenderScale(this.gfx.renderScale - 0.05); this.lastScaleChange = now; }
    else if (this.smoothed < BUDGET * 0.8) { this.gfx.setRenderScale(this.gfx.renderScale + 0.05); this.lastScaleChange = now; }
  }
}
