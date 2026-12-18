// Bench do battle royale de verdade: 16 bots lutando (allbots), câmera seguindo um deles; mede ms/quadro, ms da sim
// por quadro, chamadas de desenho e triângulos por preset. Uso: node scripts/bench-br.ts [--presets=minimo,baixo] [--seconds=15] [--headed]
import { startSession, openGame, waitReady } from './lib/browser.ts';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const presets = (args.find((a) => a.startsWith('--presets='))?.split('=')[1] ?? 'minimo,baixo,medio').split(',');
const seconds = Number(args.find((a) => a.startsWith('--seconds='))?.split('=')[1] ?? 15);
const size = headed ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
const s = await startSession({ headed });
try {
  for (const preset of presets) {
    const { page, errors } = await openGame(s, `scene=br&allbots&preset=${preset}&backend=webgl2&seed=5`, size);
    await waitReady(page, 300_000);
    await page.waitForTimeout(4000); // aquece (shaders, primeira cota de malha)
    const r = await page.evaluate((sec: number) => new Promise<any>((res) => {
      const J = (window as any).__juizo;
      const ms: number[] = []; const sims: number[] = []; let last = performance.now(); const t0 = last; let calls = 0, tris = 0, n = 0;
      const f = () => {
        const now = performance.now(); ms.push(now - last); last = now;
        const loop = J.loop; if (loop) sims.push(loop.simMs);
        const i = J.info?.(); if (i) { calls += i.calls; tris += i.tris; n++; }
        if (now - t0 < sec * 1000) requestAnimationFrame(f);
        else {
          const srt = [...ms].sort((a, b) => a - b);
          const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
          const sim = sims.length ? sims.reduce((a, b) => a + b, 0) / sims.length : -1;
          res({ frames: ms.length, avg, p50: srt[srt.length >> 1], p95: srt[Math.floor(srt.length * 0.95)], sim, calls: calls / Math.max(1, n), tris: tris / Math.max(1, n), scale: J.info?.().scale, alive: J.sim?.knights.filter((k: any) => !k.dead).length });
        }
      };
      requestAnimationFrame(f);
    }), seconds);
    console.log(`${preset.padEnd(6)} média ${r.avg.toFixed(1)} ms (${(1000 / r.avg).toFixed(1)} fps)  p50 ${r.p50.toFixed(1)}  p95 ${r.p95.toFixed(1)}  sim/quadro ${r.sim.toFixed(2)} ms  desenhos ${r.calls.toFixed(0)}  triângulos ${(r.tris / 1000).toFixed(0)} mil  escala ${r.scale}  vivos ${r.alive}  erros ${errors.length}`);
    await page.context().close();
  }
} finally { await s.close(); }
process.exit(0);
