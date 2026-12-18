// Mede o tranco de trocar a classe na prévia do menu: pior quadro (ms) nos 2 s depois de cada clique.
// Uso: node scripts/menu-swap-bench.ts [--headed]
import { startSession, openGame, waitReady } from './lib/browser.ts';
const headed = process.argv.includes('--headed');
const s = await startSession({ headed });
try {
  const { page, errors } = await openGame(s, 'shot=menu&panel=duel&preset=baixo&backend=webgl2', { width: 480, height: 270 });
  await waitReady(page, 240_000);
  const keys: string[] = await page.$$eval('[data-panel="duel"] .card[data-g="loadout"]', (els: Element[]) => els.map((e: Element) => (e as HTMLElement).dataset.v!));
  await page.evaluate(() => {
    const w = window as any; w.__fr = []; let last = performance.now();
    const tick = (t: number) => { w.__fr.push(t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(3000);
  const base = await page.evaluate(() => { const f = (window as any).__fr as number[]; const s = f.slice(-60).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; });
  console.log(`quadro mediano antes: ${base.toFixed(1)} ms`);
  // ordem: cada classe uma vez (primeira vez = pior caso real), depois todos os pares
  const seq: string[] = [...keys];
  for (const a of keys) for (const b of keys) if (a !== b) seq.push(a, b);
  const res: { from: string; to: string; ms: number }[] = [];
  let cur = await page.evaluate(() => (document.querySelector('[data-panel="duel"] .card.on[data-g="loadout"]') as HTMLElement | null)?.dataset.v ?? '');
  const max = Number(process.env.SWAPS ?? seq.length);
  for (const k of seq.slice(0, max)) {
    if (k === cur) continue;
    await page.evaluate(() => { (window as any).__fr.length = 0; });
    await page.click(`[data-panel="duel"] .card[data-g="loadout"][data-v="${k}"]`);
    await page.waitForTimeout(1800);
    const ms = await page.evaluate(() => Math.max(...(window as any).__fr as number[]));
    res.push({ from: cur, to: k, ms }); cur = k;
  }
  const first = res.slice(0, keys.length);
  console.log('primeiras trocas:', first.map((r) => `${r.from}→${r.to} ${r.ms.toFixed(0)}`).join(', '));
  const rest = res.slice(keys.length).sort((a, b) => b.ms - a.ms);
  if (rest.length) console.log('piores depois:', rest.slice(0, 6).map((r) => `${r.from}→${r.to} ${r.ms.toFixed(0)}`).join(', '), '| mediana', rest[Math.floor(rest.length / 2)].ms.toFixed(0));
  const e = errors.filter((x) => !/popErrorScope/.test(x));
  if (e.length) console.log('ERROS:', e.join(' | '));
} finally { await s.close(); }
