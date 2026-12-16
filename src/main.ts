// Ponto de entrada do jogo no browser.
import './ui/style.css';
import * as THREE from 'three/webgpu';
import { Gfx, type Backend } from './render/gfx.ts';
import { Environment } from './render/environment.ts';
import { WorldView } from './render/worldview.ts';
import { OrbitCam } from './render/orbit.ts';
import { ThirdPersonCam } from './render/tpcam.ts';
import { KnightsView } from './render/knight/view.ts';
import { PerfTuner } from './render/perf.ts';
import { PRESETS, savedPreset, type PresetName } from './render/presets.ts';
import { StatsOverlay } from './ui/stats.ts';
import { PlayerInput } from './ui/input.ts';
import { FixedLoop } from './core/loop.ts';
import { Sim } from './sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from './sim/input.ts';
import { B } from './sim/skeleton.ts';
import { LOADOUTS } from './sim/data.ts';
import type { Knight } from './sim/knight/knight.ts';

declare global {
  interface Window { __juizo: { ready: boolean; frames: number; errors: string[]; info?: () => unknown; bench?: unknown; sim?: Sim } }
}
window.__juizo = { ready: false, frames: 0, errors: [] };
window.addEventListener('error', (e) => window.__juizo.errors.push(String(e.message)));

const params = new URLSearchParams(location.search);

/** Roteiro de demonstração (vídeos de verificação): entrada do jogador por tempo. */
function demoInput(name: string, t: number, k: Knight, f: InputFrame) {
  f.moveX = 0; f.moveZ = 0; f.buttons = 0;
  if (name === 'f1') {
    if (t < 1.0) return;
    if (t < 3.0) { f.moveZ = 1; return; }
    if (t < 4.6) { f.moveZ = 1; f.buttons = BTN.SPRINT; return; }
    if (t < 4.7) { f.buttons = BTN.ROLL; f.moveZ = 1; return; }
    if (t < 6.2) return;
    if (t < 6.3) { f.buttons = BTN.ROLL; f.moveX = 1; return; }
    if (t < 7.8) return;
    if (t < 7.9) { f.buttons = BTN.ROLL; f.moveZ = -1; return; }
    if (t > 9.0 && t < 9.05 && k.state === 'stand') k.fall();
    if (t > 13 && t < 15) f.moveX = -1;
  }
}

async function boot() {
  const presetParam = params.get('preset') as PresetName | null;
  const preset: PresetName = presetParam && presetParam in PRESETS ? presetParam : savedPreset() ?? 'baixo';
  const gfx = new Gfx({ canvasParent: document.getElementById('app')!, preset });
  await gfx.init((params.get('backend') as Backend | null) ?? 'auto');
  const env = new Environment(gfx);
  const seed = Number(params.get('seed') ?? 1);
  const sceneName = params.get('scene') ?? 'sandbox';
  const shot = params.get('shot');
  const demo = params.get('demo');
  const isBench = sceneName === 'bench';
  const sim = await Sim.create({ seed, mode: 'sandbox', testProps: isBench ? 30 : shot === 'lineup' ? 0 : 8 });
  window.__juizo.sim = sim;
  const wv = new WorldView(gfx.scene);
  wv.build(sim.world);
  env.setLights(sim.world.lights);
  env.bakeEnvMap();
  const kv = new KnightsView(gfx.scene);

  // cavaleiros
  const loadout = params.get('loadout') && params.get('loadout')! in LOADOUTS ? params.get('loadout')! : 'fullplate';
  let player: Knight;
  if (shot === 'lineup') {
    const names = Object.keys(LOADOUTS);
    names.forEach((n, i) => sim.addKnight({ x: (i - (names.length - 1) / 2) * 1.25, y: 0, z: 0 }, 0, n, n));
    player = sim.knights[0];
  } else if (isBench) {
    const names = Object.keys(LOADOUTS);
    for (let i = 0; i < 16; i++) sim.addKnight({ x: (i % 4) * 3 - 4.5, y: 0, z: Math.floor(i / 4) * 3 - 4.5 }, (i * 0.7) % 6.28, names[i % names.length], `K${i}`);
    player = sim.knights[0];
  } else {
    const sp = sim.world.spawns;
    player = sim.addKnight(sp[0].pos, sp[0].yaw, loadout, 'Jogador');
    sim.addKnight(sp[1].pos, sp[1].yaw, params.get('foe') ?? 'duelist', 'Boneco');
  }

  const orbit = new OrbitCam(gfx.camera, gfx.renderer.domElement);
  const tp = new ThirdPersonCam(gfx.camera);
  tp.colliders = [wv.group];
  const input = new PlayerInput(gfx.renderer.domElement);
  input.yaw = player.yaw;
  const useOrbit = isBench || shot === 'sandbox' || shot === 'lineup' || params.get('cam') === 'orbit';
  const benchSeconds = Number(params.get('benchSeconds') ?? 12);
  const benchFrames: number[] = [];
  let benchT = 0;
  if (shot === 'sandbox') { orbit.yaw = 0.5; orbit.pitch = 0.32; orbit.dist = 11; }
  if (shot === 'lineup') { orbit.yaw = 0.2; orbit.pitch = 0.1; orbit.dist = 3.7; orbit.target.set(0, 1.05, 0); }
  // ajustes de câmera por URL (inspeção): oy, op, od, ox, oh
  if (params.has('oy')) orbit.yaw = Number(params.get('oy'));
  if (params.has('op')) orbit.pitch = Number(params.get('op'));
  if (params.has('od')) orbit.dist = Number(params.get('od'));
  if (params.has('ox')) orbit.target.x = Number(params.get('ox'));
  if (params.has('oh')) orbit.target.y = Number(params.get('oh'));
  if (shot) for (let i = 0; i < 150; i++) sim.step(sim.knights.map(() => neutralInput()));
  const stats = new StatsOverlay();
  if (params.has('stats')) stats.toggle(true);
  const tuner = new PerfTuner(gfx, !presetParam && savedPreset() === null && !params.has('shot'));
  tuner.onPresetChange = () => env.applyShadowPreset();

  let lockTarget = -1;
  const others: InputFrame[] = sim.knights.map((k) => neutralInput(k.yaw));
  let simT = 0;
  const step = () => {
    if (input.lockToggle) {
      input.lockToggle = false;
      if (lockTarget >= 0) lockTarget = -1;
      else {
        let best = -1, bd = 14;
        for (const k of sim.knights) if (k !== player && !k.dead) { const d = k.distanceTo(player); if (d < bd) { bd = d; best = k.id; } }
        lockTarget = best;
      }
    }
    if (lockTarget >= 0 && sim.knights[lockTarget].dead) lockTarget = -1;
    const inputs = others;
    inputs[player.id] = input.sample(lockTarget);
    if (demo) demoInput(demo, simT, player, inputs[player.id]);
    if (isBench) for (const k of sim.knights) { const f = inputs[k.id]; f.moveZ = Math.sin(simT * 0.5 + k.id) > 0 ? 1 : 0; f.yaw = k.id + simT * 0.3; }
    sim.step(inputs);
    simT += 1 / 60;
  };

  let t = 0;
  const focus = new THREE.Vector3(), lockPos = new THREE.Vector3();
  const loop = new FixedLoop(step, (alpha, dt, rawMs) => {
    t += dt;
    kv.sync(sim, alpha);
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
    if (useOrbit) orbit.update();
    else {
      if (input.zoom) { tp.zoomBy(input.zoom); input.zoom = 0; }
      const chest = kv.bonePos(player.id, B.Chest), pel = kv.bonePos(player.id, B.Pelvis);
      const downed = player.state === 'down' || player.state === 'dead' || player.state === 'getup' || player.state === 'crawl';
      if (chest && pel) focus.set(pel.x, downed ? pel.y + 0.5 : player.pos.y + 1.45, pel.z);
      let lp: THREE.Vector3 | null = null;
      if (lockTarget >= 0) { const c = kv.bonePos(lockTarget, B.Chest); if (c) lp = lockPos.copy(c); }
      if (!lp) { tp.yaw = input.yaw; tp.pitch = input.pitch * 0.8 + 0.1; }
      tp.update(focus, lp, dt, downed);
      if (lp) { input.yaw = tp.yaw; input.pitch = (tp.pitch - 0.1) / 0.8; }
    }
    env.update(t, gfx.camera.position);
    wv.syncProps(sim, alpha);
    gfx.render();
    stats.push(dt * 1000);
    tuner.frame(dt * 1000, performance.now());
    stats.update(dt, {
      preset: gfx.preset.label, backend: gfx.backend, escala: gfx.renderScale, 'sim ms': loop.simMs,
      estado: `${player.state} st ${player.stamina.toFixed(0)} eq ${player.balance.toFixed(0)}`,
      ...gfx.info(), recursos: gfx.features.join(' '), ajuste: tuner.isTuning ? 'medindo' : 'ok',
    });
    window.__juizo.frames++;
    if (window.__juizo.frames > 30) window.__juizo.ready = true;
  });
  window.__juizo.info = () => ({ backend: gfx.backend, preset: gfx.preset.name, features: gfx.features, ...gfx.info() });
  if (shot) loop.paused = !!params.has('freeze');
  loop.start();
}

boot().catch((e) => {
  console.error(e);
  window.__juizo.errors.push(String(e?.stack ?? e));
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${String(e?.stack ?? e)}</pre>`);
});
