// Grava um clipe curto de uma cena (Playwright recordVideo) e extrai quadros com ffmpeg para conferir animação.
// Uso: node scripts/video.ts <nome> "<query>" [segundos] [fps-extração]
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { startSession, openGame, waitReady } from './lib/browser.ts';

const [name = 'clip', query = 'scene=sandbox', secs = '6', fps = '4'] = process.argv.slice(2);
const dir = `videos/${name}`;
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const s = await startSession();
try {
  const { page } = await openGame(s, `${query}&backend=webgl2&preset=baixo`, { width: 960, height: 540 }, dir);
  await waitReady(page, 240_000);
  await page.waitForTimeout(Number(secs) * 1000);
  await page.context().close();
} finally { await s.close(); }
const webm = readdirSync(dir).find((f) => f.endsWith('.webm'));
if (webm) {
  renameSync(`${dir}/${webm}`, `${dir}/${name}.webm`);
  mkdirSync(`${dir}/frames`, { recursive: true });
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${dir}/${name}.webm`, '-vf', `fps=${fps},scale=480:-1`, `${dir}/frames/f%03d.jpg`]);
  spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', `${dir}/${name}.webm`, '-vf', `fps=${fps},scale=320:-1,tile=6x4`, '-frames:v', '1', `${dir}/sheet.jpg`]);
  console.log(`vídeo: ${dir}/${name}.webm  quadros: ${dir}/frames  folha: ${dir}/sheet.jpg`);
}
