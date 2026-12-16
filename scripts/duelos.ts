// `npm run duelos [-- --n=100 --from=1 --diff=cavaleiro --json]`: duelos bot×bot em Node, em paralelo (worker_threads).
// Resumo: duração média, vitórias de cada lado, causas de morte, NaN.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { runDuel, DUEL_LOADOUTS, type DuelResult } from './lib/duelrun.ts';
import type { Difficulty } from '../src/sim/ai/duelist.ts';

interface Job { seeds: number[]; diff: Difficulty }

function pairFor(seed: number): [string, string] {
  const n = DUEL_LOADOUTS.length;
  return [DUEL_LOADOUTS[(seed * 7) % n], DUEL_LOADOUTS[(seed * 13 + 3) % n]];
}

if (!isMainThread) {
  const job = workerData as Job;
  for (const s of job.seeds) {
    const [a, b] = pairFor(s);
    const r = await runDuel(s, a, b, job.diff);
    parentPort!.postMessage(r);
  }
} else {
  const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
  const n = Number(arg('n', '100')), from = Number(arg('from', '1'));
  const diff = arg('diff', 'cavaleiro') as Difficulty;
  const json = process.argv.includes('--json');
  const threads = Math.max(1, Math.min(Number(arg('threads', String(os.availableParallelism?.() ?? 4))), n));
  const seeds = Array.from({ length: n }, (_, i) => from + i);
  const results: DuelResult[] = [];
  const t0 = performance.now();
  await Promise.all(Array.from({ length: threads }, (_, w) => new Promise<void>((res, rej) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { seeds: seeds.filter((_, i) => i % threads === w), diff } satisfies Job });
    worker.on('message', (r: DuelResult) => {
      results.push(r);
      if (!json) console.log(`duelo ${r.seed}: ${r.loA} × ${r.loB} ${r.dur.toFixed(1)} s, ${r.winner < 0 ? 'ninguém' : r.winner === 0 ? 'A' : 'B'} venceu (${r.cause}) golpes ${r.hits} frestas ${r.gaps} parries ${r.parries}${r.nan ? ' NaN!' : ''}`);
    });
    worker.on('error', rej);
    worker.on('exit', () => res());
  })));
  results.sort((a, b) => a.seed - b.seed);
  const avg = results.reduce((s, r) => s + r.dur, 0) / results.length;
  const winsA = results.filter((r) => r.winner === 0).length, winsB = results.filter((r) => r.winner === 1).length;
  const causes: Record<string, number> = {};
  for (const r of results) causes[r.cause] = (causes[r.cause] ?? 0) + 1;
  const summary = { n: results.length, avg, winsA, winsB, none: results.length - winsA - winsB, nan: results.filter((r) => r.nan).length, causes, sec: (performance.now() - t0) / 1000 };
  if (json) console.log(JSON.stringify({ summary, results }));
  const tech: Record<string, number> = {};
  for (const r of results) for (const [k, v] of Object.entries(r.techs)) tech[k] = (tech[k] ?? 0) + v;
  const grabs = results.reduce((s, r) => s + r.grabs, 0), grabbed = results.reduce((s, r) => s + r.grabbed, 0);
  if (!json) console.log(`agarrões ${(grabs / results.length).toFixed(2)}/duelo (pegou ${grabbed}/${grabs}) técnicas ${JSON.stringify(tech)}`);
  if (json) {} else console.log(`\n${summary.n} duelos em ${summary.sec.toFixed(0)} s | média ${avg.toFixed(1)} s | A ${winsA} × B ${winsB} (sem vencedor ${summary.none}) | NaN ${summary.nan}\ncausas: ${JSON.stringify(causes)}`);
}
