// Baixa assets/raw do GitHub (Release "assets-raw" do repositório, anexo assets-raw.zip) e descompacta.
// Usa o `gh` se existir (já autenticado na nuvem) ou GITHUB_TOKEN.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const repo = process.env.JUIZO_REPO ?? 'dameness/juizo-de-aco';
const tag = process.env.JUIZO_ASSETS_TAG ?? 'assets-raw';
mkdirSync('assets/cache', { recursive: true });
const zip = 'assets/cache/assets-raw.zip';
const has = (c: string) => spawnSync('which', [c]).status === 0;

if (has('gh')) {
  const r = spawnSync('gh', ['release', 'download', tag, '--repo', repo, '--pattern', '*.zip', '--output', zip, '--clobber'], { stdio: 'inherit' });
  if (r.status !== 0) {
    // fallback pela API REST
    const rel = spawnSync('gh', ['api', `repos/${repo}/releases/tags/${tag}`], { encoding: 'utf8' });
    if (rel.status !== 0) { console.error(`Release '${tag}' não encontrada em ${repo}. Veja docs/ASSETS.md.`); process.exit(1); }
    const asset = JSON.parse(rel.stdout).assets.find((a: any) => a.name.endsWith('.zip'));
    if (!asset) { console.error('Release sem .zip anexado.'); process.exit(1); }
    const dl = spawnSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${asset.id}`], { maxBuffer: 1 << 30 });
    if (dl.status !== 0) process.exit(1);
    writeFileSync(zip, dl.stdout);
  }
} else if (process.env.GITHUB_TOKEN) {
  const h = { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': 'juizo-assets' };
  const rel = await (await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, { headers: h })).json() as any;
  const asset = rel.assets?.find((a: any) => a.name.endsWith('.zip'));
  if (!asset) { console.error('Release/anexo não encontrado.'); process.exit(1); }
  const buf = Buffer.from(await (await fetch(asset.url, { headers: { ...h, Accept: 'application/octet-stream' } })).arrayBuffer());
  writeFileSync(zip, buf);
} else { console.error('Precisa do gh autenticado ou de GITHUB_TOKEN.'); process.exit(1); }

if (!existsSync(zip)) process.exit(1);
mkdirSync('assets/raw', { recursive: true });
const ok = spawnSync('unzip', ['-o', '-q', zip, '-d', '.'], { stdio: 'inherit' }).status === 0
  || spawnSync('python3', ['-m', 'zipfile', '-e', zip, '.'], { stdio: 'inherit' }).status === 0;
console.log(ok ? 'assets/raw atualizado. Agora: npm run assets' : 'falha ao descompactar');
