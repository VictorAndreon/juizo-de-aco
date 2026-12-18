// Impressão digital da simulação (Node: servidor, vite.config e testes; nunca o navegador).
// Hash do código e dos dados que decidem o resultado de cada passo. O jogo compilado leva o valor do momento
// do `npm run build`; o servidor calcula o do código que está rodando. Se diferirem, o cliente roda outra sim:
// o servidor recusa a entrada (antes a partida simplesmente dessincronizava).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PARTS = ['src/sim', 'src/game', 'src/net', 'data'];

function walk(dir: string, out: string[]) {
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|json)$/.test(n)) out.push(p);
  }
}

export function simBuildId(root = '.'): string {
  const files: string[] = [];
  for (const p of PARTS) walk(resolve(root, p), files);
  const h = createHash('sha1');
  for (const f of files) {
    h.update(f.slice(resolve(root).length).replace(/\\/g, '/'));
    h.update(readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
  }
  try { h.update(JSON.parse(readFileSync(resolve(root, 'node_modules/jolt-physics/package.json'), 'utf8')).version); } catch { /* sem node_modules */ }
  return h.digest('hex').slice(0, 12);
}
