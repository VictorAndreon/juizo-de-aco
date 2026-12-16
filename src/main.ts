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
import type { SimEvent } from './sim/events.ts';
import { dummyInput, type DummyMode } from './sim/ai/dummy.ts';
import { Fx } from './render/fx.ts';
import { Gore } from './render/gore.ts';
import { CineCam } from './render/cinecam.ts';
import { EXEC } from './sim/combat/execution.ts';
import { AudioEngine } from './audio/engine.ts';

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
  if (name === 'f2') {
    // golpes contra o boneco: cortes nas 4 alturas, estocada, chute, mordschlag
    const at = (t0: number) => t >= t0 && t < t0 + 0.05;
    const seq: [number, number, number, number][] = [
      // tempo, botão, pitch, moveX
      [1.0, BTN.ATTACK, 0, 0], [2.3, BTN.ATTACK, 0.4, -1], [3.6, BTN.ATTACK, 0.7, 0], [4.9, BTN.ATTACK, -0.4, 1],
      [6.2, BTN.THRUST, 0, 0], [8.2, BTN.KICK, 0, 0], [9.6, BTN.GRIP, 0, 0], [9.9, BTN.GRIP, 0, 0], [10.6, BTN.ATTACK, 0, 0],
      [12.2, BTN.GRIP, 0, 0], [13.0, BTN.ATTACK, 0.4, 0],
    ];
    for (const [t0, b, p, mx] of seq) if (at(t0)) { f.buttons = b; f.pitch = p; f.moveX = mx; }
    if (t > 7.2 && t < 8.1) f.moveZ = 0.8;
    if (t > 11.5 && t < 12) f.moveZ = -0.6;
  }
  if (name === 'f3') {
    // brutalidade: corte que decepa, queda, execução; o boneco 2 perde a perna e rasteja
    const at = (t0: number) => t >= t0 && t < t0 + 0.05;
    if (at(1.0)) { f.buttons = BTN.ATTACK; f.pitch = -0.4; f.moveX = -1; }
    if (at(2.4)) { f.buttons = BTN.ATTACK; f.pitch = 0.0; f.moveX = 1; }
    if (at(3.8)) f.buttons = BTN.KICK;
    if (t > 5.6 && t < 6.2) f.moveZ = 0.5;
    if (at(6.3)) f.buttons = BTN.INTERACT;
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
  const sim = await Sim.create({ seed, mode: 'sandbox', testProps: isBench ? 30 : (shot && shot !== 'sandbox') || demo ? 0 : 8 });
  window.__juizo.sim = sim;
  const wv = new WorldView(gfx.scene);
  wv.build(sim.world);
  env.setLights(sim.world.lights);
  env.bakeEnvMap();
  const kv = new KnightsView(gfx.scene);
  const fx = new Fx(gfx);
  const gore = new Gore(gfx, sim.world.statics);
  const cine = new CineCam();
  const audio = new AudioEngine(sim.world, preset === 'baixo' ? 'low' : 'high');
  // o navegador só deixa tocar depois de um gesto; na automação (prints/vídeos) liga direto
  const unlock = () => audio.start();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  if (navigator.webdriver || params.has('audio')) audio.start();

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
    const near = shot === 'impact' || shot === 'exec' || demo === 'f2' || demo === 'f3';
    player = sim.addKnight(near ? { x: 0, y: 0, z: -0.8 } : sp[0].pos, near ? 0 : sp[0].yaw, loadout, 'Jogador');
    sim.addKnight(near ? { x: 0, y: 0, z: 0.85 } : sp[1].pos, near ? Math.PI : sp[1].yaw, params.get('foe') ?? 'duelist', 'Boneco');
    if (shot === 'gore' || demo === 'f3') sim.addKnight({ x: 2.2, y: 0, z: 1.2 }, -2.2, params.get('foe2') ?? 'mail', 'Boneco 2');
  }
  const aiMode = (params.get('ai') ?? (shot === 'impact' ? 'guard' : 'idle')) as DummyMode;

  const orbit = new OrbitCam(gfx.camera, gfx.renderer.domElement);
  const tp = new ThirdPersonCam(gfx.camera);
  tp.colliders = [wv.group];
  const input = new PlayerInput(gfx.renderer.domElement);
  input.yaw = player.yaw;
  const useOrbit = isBench || shot === 'sandbox' || shot === 'lineup' || shot === 'impact' || shot === 'gore' || params.get('cam') === 'orbit';
  const benchSeconds = Number(params.get('benchSeconds') ?? 12);
  const benchFrames: number[] = [];
  let benchT = 0;
  if (shot === 'sandbox') { orbit.yaw = 0.5; orbit.pitch = 0.32; orbit.dist = 11; }
  if (shot === 'lineup') { orbit.yaw = 0.2; orbit.pitch = 0.1; orbit.dist = 3.7; orbit.target.set(0, 1.05, 0); }
  if (shot === 'impact') { orbit.yaw = 1.25; orbit.pitch = 0.12; orbit.dist = 2.9; orbit.target.set(0, 1.25, 0); }
  if (shot === 'gore') { orbit.yaw = 0.9; orbit.pitch = 0.42; orbit.dist = 4.2; orbit.target.set(0.9, 0.35, 0.8); }
  // ajustes de câmera por URL (inspeção): oy, op, od, ox, oh
  if (params.has('oy')) orbit.yaw = Number(params.get('oy'));
  if (params.has('op')) orbit.pitch = Number(params.get('op'));
  if (params.has('od')) orbit.dist = Number(params.get('od'));
  if (params.has('ox')) orbit.target.x = Number(params.get('ox'));
  if (params.has('oh')) orbit.target.y = Number(params.get('oh'));
  if (shot && shot !== 'impact' && shot !== 'exec') for (let i = 0; i < 150; i++) sim.step(sim.knights.map((k) => neutralInput(k.yaw)));
  const evq: SimEvent[] = [];
  let fxFrozen = false;
  const camQ = gfx.camera.quaternion;
  if (shot === 'gore') {
    // decapitado, sem braço, sem perna; o sangue corre alguns segundos e congela
    const [, a, b] = sim.knights;
    const ins = sim.knights.map((k) => neutralInput(k.yaw));
    a.sever(B.UpperArmR, player.id, { x: -1, y: 0, z: 0 }, a.body.pos[B.UpperArmR], 18);
    b.sever(B.ThighL, player.id, { x: 0, y: 0, z: 1 }, b.body.pos[B.ThighL], 18);
    gore.onEvents(sim.events, gfx.camera.position, player.id, 0);
    sim.events = [];
    for (let i = 0; i < 60 * 3; i++) {
      if (i === 70) { a.sever(B.Neck, player.id, { x: 0.6, y: 0.2, z: 0.8 }, a.body.pos[B.Neck], 18); }
      ins[2].moveZ = 1;
      sim.step(ins);
      gore.onEvents(sim.events, gfx.camera.position, player.id, i / 60);
      gore.update(1 / 60, sim, camQ);
    }
    fxFrozen = true;
  }
  if (shot === 'exec') {
    // execução congelada no instante do golpe (câmera cinematográfica)
    const ins = sim.knights.map((k) => neutralInput(k.yaw));
    for (let i = 0; i < 30; i++) sim.step(ins);
    sim.knights[1].fall(4);
    for (let i = 0; i < 100; i++) sim.step(ins);
    const at = Number(params.get('at') ?? 0.62);
    let n = 0, total = 0;
    for (let i = 0; i < 200; i++) {
      ins[0].buttons = i < 2 ? BTN.INTERACT : 0;
      sim.step(ins);
      for (const e of sim.events) if (e.type === 'execution') { cine.start(sim, e.knight, e.victim, e.pos, e.duration, e.kind === 'decap' ? EXEC.decap.climax : EXEC.dagger.climax, gfx.camera.position, e.kind === 'decap'); total = e.duration; }
      gore.onEvents(sim.events, gfx.camera.position, player.id, i / 60);
      fx.onEvents(sim.events);
      gore.update(1 / 60, sim, camQ); fx.update(1 / 60);
      if (cine.active) cine.update(1 / 60, sim, gfx.camera);
      if (total > 0 && ++n >= Math.round(total * at * 60)) break;
    }
    fxFrozen = true;
  }
  if (shot === 'impact') {
    // golpe roteirizado até a primeira faísca; congela o instante (sim e partículas)
    const ins = sim.knights.map((k) => neutralInput(k.yaw));
    for (let i = 0; i < 90; i++) sim.step(ins);
    const pitch = Number(params.get('hp') ?? 0.4);
    for (let i = 0; i < 200; i++) {
      ins[0].buttons = i < 3 ? BTN.ATTACK : 0; ins[0].pitch = pitch;
      dummyInput(aiMode, sim.knights[1], player, sim.tick, ins[1]);
      sim.step(ins);
      const ev = sim.events.filter((e) => e.type === 'clash' || (e.type === 'hit' && (e.spark || e.damage > 5)));
      if (ev.length) {
        fx.onEvents(ev);
        const after = Number(params.get('after') ?? 2);
        for (let j = 0; j < after; j++) { sim.step(ins); fx.update(1 / 60); }
        fx.update(0.02); fxFrozen = true; break;
      }
    }
  }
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
    if (demo === 'f3') {
      const [, foe, foe2] = sim.knights;
      if (Math.abs(simT - 2.0) < 1 / 120 && foe2) foe2.sever(B.ThighL, player.id, { x: 0, y: 0, z: 1 }, foe2.body.pos[B.ThighL], 18);
      if (Math.abs(simT - 4.3) < 1 / 120 && foe.state === 'stand') foe.fall(3);
    }
    if (isBench) for (const k of sim.knights) { const f = inputs[k.id]; f.moveZ = Math.sin(simT * 0.5 + k.id) > 0 ? 1 : 0; f.yaw = k.id + simT * 0.3; }
    else if (shot !== 'lineup') for (const k of sim.knights) if (k !== player) dummyInput(aiMode, k, player, sim.tick, inputs[k.id]);
    sim.step(inputs);
    for (const e of sim.events) evq.push(e);
    simT += 1 / 60;
  };

  let t = 0;
  let slowT = 0, slowScale = 1;
  const slow = (sec: number, scale: number) => { if (scale <= slowScale || slowT <= 0) { slowT = Math.max(slowT, sec); slowScale = scale; } };
  /** Reação da tela aos eventos do jogador: câmera lenta curtíssima no impacto (offline) e tremor. */
  const react = () => {
    for (const e of evq) {
      if (e.type === 'hit' && (e.attacker === player.id || e.victim === player.id)) {
        tp.shake = Math.min(1.2, tp.shake + (e.heavy ? 0.9 : e.deflected ? 0.35 : 0.5));
        if (e.heavy) slow(0.13, 0.12); else slow(0.05, 0.3);
      } else if ((e.type === 'clash' && (e.a === player.id || e.b === player.id)) || (e.type === 'parry' && (e.knight === player.id || e.victim === player.id))) {
        tp.shake = Math.min(1.2, tp.shake + 0.3);
        slow(e.type === 'parry' ? 0.12 : 0.05, e.type === 'parry' ? 0.18 : 0.35);
      } else if (e.type === 'kick' && (e.knight === player.id || e.victim === player.id)) tp.shake = Math.min(1.2, tp.shake + 0.5);
      else if (e.type === 'execution') {
        const near = gfx.camera.position.distanceTo(new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z)) < 14;
        if (e.knight === player.id || e.victim === player.id || near) {
          cine.start(sim, e.knight, e.victim, e.pos, e.duration, e.kind === 'decap' ? EXEC.decap.climax : EXEC.dagger.climax, gfx.camera.position, e.kind === 'decap');
          climaxSlowDone = false;
        }
      }
      if (e.type === 'hit' && e.victim === player.id && !e.deflected && e.damage > 3) redFlash = Math.min(1, redFlash + e.damage / 40);
    }
    fx.onEvents(evq);
    gore.screenScale = cine.active ? 0.35 : 1;
    gore.onEvents(evq, gfx.camera.position, player.id, t);
    audio.onEvents(evq, sim, gfx.camera.position);
    evq.length = 0;
  };
  let climaxSlowDone = false, redFlash = 0;
  const canvasEl = gfx.renderer.domElement;
  let lastBlur = '';
  /** Efeitos de tela do jogador: zumbido do golpe no elmo (visão turva), vida baixa, flash vermelho. */
  const screenFx = (dt: number) => {
    const ring = Math.min(1, player.ring / 2.5);
    const low = player.dead ? 0 : Math.max(0, 1 - player.hp / 40);
    redFlash = Math.max(0, redFlash - dt * 2.2);
    gfx.fx.blur = ring;
    gfx.fx.vignette = Math.min(1, ring * 0.6 + low * 0.7);
    gfx.fx.desat = Math.min(0.8, low * 0.55 + ring * 0.3);
    gfx.fx.redFlash = Math.min(1, redFlash + low * 0.25);
    gfx.fx.dofFocus = cine.active ? cine.focus : 0;
    const b = ring > 0.02 ? `blur(${(ring * 3.2).toFixed(1)}px)` : '';
    if (b !== lastBlur) { canvasEl.style.filter = b; lastBlur = b; }
  };
  const focus = new THREE.Vector3(), lockPos = new THREE.Vector3();
  const camFwd = new THREE.Vector3(), camUp = new THREE.Vector3();
  const loop = new FixedLoop(step, (alpha, dt, rawMs) => {
    t += dt;
    react();
    // câmera lenta no instante em que a lâmina entra na execução
    if (cine.active && !climaxSlowDone && cine.t >= cine.dur * cine.climax - 0.06) { climaxSlowDone = true; slow(0.3, 0.42); }
    if (slowT > 0) { slowT -= dt; loop.timeScale = slowScale; } else { loop.timeScale = 1; slowScale = 1; }
    const fdt = fxFrozen ? 0 : dt * loop.timeScale;
    fx.update(fdt);
    gore.update(fdt, sim, camQ);
    screenFx(dt);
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
    if (cine.active && (fxFrozen || cine.update(dt * loop.timeScale, sim, gfx.camera))) { /* câmera da execução */ }
    else if (useOrbit) orbit.update();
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
    gfx.camera.getWorldDirection(camFwd);
    camUp.set(0, 1, 0).applyQuaternion(gfx.camera.quaternion);
    audio.update(dt, { position: gfx.camera.position, forward: camFwd, up: camUp }, sim, player);
    wv.syncProps(sim, alpha);
    gfx.render();
    stats.push(dt * 1000);
    tuner.frame(dt * 1000, performance.now());
    stats.update(dt, {
      preset: gfx.preset.label, backend: gfx.backend, escala: gfx.renderScale, 'sim ms': loop.simMs,
      estado: `${player.state} st ${player.stamina.toFixed(0)} eq ${player.balance.toFixed(0)} hp ${player.hp.toFixed(0)}`,
      golpe: `${player.combat.act}/${player.combat.phase} ${player.combat.grip}${player.combat.guard ? ' guarda' : ''}`,
      ...gfx.info(), recursos: gfx.features.join(' '), ajuste: tuner.isTuning ? 'medindo' : 'ok',
    });
    window.__juizo.frames++;
    if (window.__juizo.frames > 30) window.__juizo.ready = true;
  });
  window.__juizo.info = () => ({ backend: gfx.backend, preset: gfx.preset.name, features: gfx.features, ...gfx.info(), audio: audio.ctx?.state ?? 'off', sons: audio.cached });
  if (shot) loop.paused = !!params.has('freeze') || shot === 'impact' || shot === 'gore' || shot === 'exec';
  loop.start();
}

boot().catch((e) => {
  console.error(e);
  window.__juizo.errors.push(String(e?.stack ?? e));
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;padding:20px">${String(e?.stack ?? e)}</pre>`);
});
