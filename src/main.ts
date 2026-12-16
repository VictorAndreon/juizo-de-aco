// Ponto de entrada do jogo no browser.
import './ui/style.css';
import * as THREE from 'three/webgpu';
import { Gfx, type Backend } from './render/gfx';
import { Environment } from './render/environment';
import { WorldView } from './render/worldview';
import { OrbitCam } from './render/orbit';
import { PerfTuner } from './render/perf';
import { PRESETS, savedPreset, type PresetName } from './render/presets';
import { StatsOverlay } from './ui/stats';
import { FixedLoop } from './core/loop';
import { Sim } from './sim/sim';

declare global {
  interface Window { __juizo: { ready: boolean; frames: number; errors: string[]; info?: () => unknown; bench?: unknown } }
}
window.__juizo = { ready: false, frames: 0, errors: [] };
window.addEventListener('error', (e) => window.__juizo.errors.push(String(e.message)));

const params = new URLSearchParams(location.search);

async function boot() {
  const presetParam = params.get('preset') as PresetName | null;
  const preset: PresetName = presetParam && presetParam in PRESETS ? presetParam : savedPreset() ?? 'baixo';
  const gfx = new Gfx({ canvasParent: document.getElementById('app')!, preset });
  await gfx.init((params.get('backend') as Backend | null) ?? 'auto');
  const env = new Environment(gfx);
  const seed = Number(params.get('seed') ?? 1);
  const sim = await Sim.create({ seed, mode: 'sandbox', testProps: params.get('scene') === 'bench' ? 60 : 14 });
  const wv = new WorldView(gfx.scene);
  wv.build(sim.world);
  env.setLights(sim.world.lights);
  env.bakeEnvMap();
  const orbit = new OrbitCam(gfx.camera, gfx.renderer.domElement);
  const sceneName = params.get('scene') ?? 'sandbox';
  const shot = params.get('shot');
  const isBench = sceneName === 'bench';
  const benchSeconds = Number(params.get('benchSeconds') ?? 12);
  const benchFrames: number[] = [];
  let benchT = 0;
  if (shot === 'sandbox') { orbit.yaw = 0.5; orbit.pitch = 0.32; orbit.dist = 11; for (let i = 0; i < 180; i++) sim.step(); }
  const stats = new StatsOverlay();
  if (params.has('stats')) stats.toggle(true);
  const tuner = new PerfTuner(gfx, !presetParam && savedPreset() === null && !params.has('shot'));
  tuner.onPresetChange = () => env.applyShadowPreset();

  let t = 0;
  const loop = new FixedLoop(
    () => sim.step(),
    (alpha, dt, rawMs) => {
      t += dt;
      if (isBench) {
        benchT += dt;
        orbit.yaw = benchT * 0.35; orbit.dist = 8 + Math.sin(benchT * 0.4) * 5; orbit.pitch = 0.25 + Math.sin(benchT * 0.23) * 0.15;
        if (benchT > 2 && !window.__juizo.bench) benchFrames.push(rawMs);
        if (benchT > 2 + benchSeconds && !window.__juizo.bench) {
          const f = [...benchFrames].sort((a, b) => a - b);
          window.__juizo.bench = {
            done: true, frames: f.length, backend: gfx.backend, preset: gfx.preset.name,
            avg: f.reduce((a, b) => a + b, 0) / f.length, p50: f[Math.floor(f.length * 0.5)], p95: f[Math.floor(f.length * 0.95)],
          };
        }
      }
      orbit.update();
      wv.syncProps(sim, alpha);
      env.update(t, gfx.camera.position);
      gfx.render();
      stats.push(dt * 1000);
      tuner.frame(dt * 1000, performance.now());
      stats.update(dt, {
        preset: gfx.preset.label, backend: gfx.backend, escala: gfx.renderScale, 'sim ms': loop.simMs,
        ...gfx.info(), recursos: gfx.features.join(' '), ajuste: tuner.isTuning ? 'medindo' : 'ok',
      });
      window.__juizo.frames++;
      if (window.__juizo.frames > 30) window.__juizo.ready = true;
    },
  );
  window.__juizo.info = () => ({ backend: gfx.backend, preset: gfx.preset.name, features: gfx.features, ...gfx.info() });
  loop.start();
  void THREE;
}

boot().catch((e) => {
  console.error(e);
  window.__juizo.errors.push(String(e?.stack ?? e));
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${String(e?.stack ?? e)}</pre>`);
});
