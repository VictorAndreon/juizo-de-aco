// Fumaça do fluxo do BR no browser: menu → Battle royale → Entrar no vale; anda, saqueia, morre por fogo; sem erros.
import { startSession, openGame, waitReady } from './lib/browser.ts';

const s = await startSession();
let bad: string[] = [];
try {
  const { page, errors } = await openGame(s, 'preset=baixo&backend=webgl2&seed=5&zs=0.04');
  await waitReady(page, 240_000);
  await page.click('nav.main button[data-p=br]');
  await page.click('button[data-a=br]');
  await page.waitForFunction(() => (window as any).__juizo?.match?.cfg?.mode === 'br', null, { timeout: 120_000 });
  await page.waitForTimeout(4000);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(6000);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyE');
  await page.keyboard.press('Digit3');
  await page.screenshot({ path: 'shots/fluxo-br-baixo.jpg', type: 'jpeg', quality: 80 });
  // a zona rápida (zs) queima todo mundo: espera o resultado
  await page.waitForFunction(() => !document.querySelector('.br-result')?.classList.contains('hidden'), null, { timeout: 300_000, polling: 500 });
  await page.screenshot({ path: 'shots/fluxo-br-fim-baixo.jpg', type: 'jpeg', quality: 80 });
  const info = await page.evaluate(() => {
    const m = (window as any).__juizo.match;
    return { t: m.simT, alive: m.sim.knights.filter((k: any) => !k.dead).length, over: m.sim.br.over, text: document.querySelector('.br-result')?.textContent?.replace(/\s+/g, ' ').slice(0, 300) };
  });
  console.log(JSON.stringify(info));
  bad = errors.filter((e) => !/popErrorScope/.test(e));
} finally { await s.close(); }
console.log(bad.length ? 'ERROS: ' + bad.join(' | ') : 'sem erros');
process.exit(bad.length ? 1 : 0);
