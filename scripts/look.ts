// Print avulso para inspeção: node scripts/look.ts <nome> "<query>" [largura] [altura]
import { mkdirSync } from 'node:fs';
import { startSession, openGame, waitReady } from './lib/browser.ts';
const [name = 'look', q = 'scene=sandbox', w = '1280', h = '720'] = process.argv.slice(2);
mkdirSync('shots/tmp', { recursive: true });
const s = await startSession({});
try {
  const { page, errors } = await openGame(s, `${q}&backend=webgl2`, { width: Number(w), height: Number(h) });
  await waitReady(page, 240_000);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/tmp/${name}.jpg`, type: 'jpeg', quality: 85 });
  console.log(`shots/tmp/${name}.jpg`, errors.length ? errors.map((e) => e.slice(0, 200)).join(' | ') : 'sem erros');
} finally { await s.close(); }
