import { startSession, openGame, waitReady } from './lib/browser.ts';
const s = await startSession();
try {
  const { page, errors } = await openGame(s, process.argv[2] ?? 'preset=baixo');
  page.on('console', (m: any) => console.log('[console]', m.type(), m.text().slice(0, 300)));
  await waitReady(page);
  await page.waitForTimeout(1000);
  const r = await page.evaluate(() => {
    const c = document.querySelector('canvas') as HTMLCanvasElement;
    return { w: c?.width, h: c?.height, cw: c?.clientWidth, ch: c?.clientHeight, n: document.querySelectorAll('canvas').length };
  });
  console.log(JSON.stringify(r), errors);
} finally { await s.close(); }
