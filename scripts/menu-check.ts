// Confere a prévia do menu: abre Duelo, clica em cada classe e tira um print depois de trocar (erros do console derrubam).
import { startSession, openGame, waitReady } from './lib/browser.ts';
const picks = process.argv.slice(2).length ? process.argv.slice(2) : ['archer', 'brute'];
const s = await startSession({});
let bad = 0;
try {
  const { page, errors } = await openGame(s, 'shot=menu&panel=duel&preset=medio&backend=webgl2');
  await waitReady(page, 240_000);
  for (const k of picks) {
    await page.click(`[data-panel="duel"] .card[data-g="loadout"][data-v="${k}"]`);
    await page.waitForTimeout(9000);
    await page.screenshot({ path: `shots/menu-classe-${k}-medio.jpg`, type: 'jpeg', quality: 82 });
    console.log(`shots/menu-classe-${k}-medio.jpg`);
  }
  const e = errors.filter((x) => !/popErrorScope/.test(x));
  if (e.length) { bad++; console.log('ERROS:', e.join(' | ')); } else console.log('sem erros');
} finally { await s.close(); }
process.exit(bad);
