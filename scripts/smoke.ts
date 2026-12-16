// Teste rápido: abre o jogo, espera ficar pronto e tira um print.
import { mkdirSync } from 'node:fs';
import { startSession, openGame, waitReady } from './lib/browser.ts';

const q = process.argv[2] ?? 'preset=baixo&stats';
const out = process.argv[3] ?? 'shots/tmp/smoke.jpg';
mkdirSync('shots/tmp', { recursive: true });
const s = await startSession();
try {
  const { page, errors } = await openGame(s, q);
  await waitReady(page);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => (window as any).__juizo.info?.());
  console.log('info', JSON.stringify(info));
  await page.screenshot({ path: out, type: 'jpeg', quality: 85 });
  console.log('erros do console:', errors.length ? errors : 'nenhum');
} finally { await s.close(); }
