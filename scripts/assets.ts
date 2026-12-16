// Pipeline de assets: `npm run assets`. Rode a cada fase: o que chegou em assets/raw entra; o que falta segue em placeholder.
// 1) texturas procedurais (sempre)  2) FBX -> GLB (FBX2glTF ou Blender, se houver)  3) gltf-transform (se instalado)
// 4) divisão de malhas pelo osso dominante (quando houver cavaleiro)  5) sons -> ogg (ffmpeg)  6) manifest.json
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const RAW = 'assets/raw';
const OUT = 'public/assets';
const args = process.argv.slice(2);

function run(cmd: string, a: string[]) { return spawnSync(cmd, a, { stdio: 'inherit' }).status === 0; }
function has(cmd: string) { return spawnSync('which', [cmd]).status === 0; }
function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

console.log('== Juízo de Aço: assets ==');
// 1) texturas
run('node', ['scripts/gen-textures.ts', ...(args.includes('--force') ? ['--force'] : [])]);

const manifest: Record<string, unknown> = { generated: new Date().toISOString(), placeholders: [] as string[] };
const missing: string[] = [];

// 2/3/4) modelos
const fbx = walk(join(RAW, 'mixamo')).filter((f) => extname(f).toLowerCase() === '.fbx');
const knights = walk(join(RAW, 'cavaleiro')).filter((f) => /\.(fbx|glb|gltf)$/i.test(f));
const kits = walk(join(RAW, 'kits')).filter((f) => /\.(fbx|glb|gltf)$/i.test(f));
const converter = has('FBX2glTF') ? 'FBX2glTF' : has('blender') ? 'blender' : null;
mkdirSync(join(OUT, 'models'), { recursive: true });
const convert = (src: string, dst: string) => {
  if (/\.(glb|gltf)$/i.test(src)) { copyFileSync(src, dst); return true; }
  if (converter === 'FBX2glTF') return run('FBX2glTF', ['--binary', '--input', src, '--output', dst.replace(/\.glb$/, '')]);
  if (converter === 'blender') {
    const py = `import bpy,sys;bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.fbx(filepath=sys.argv[-2]);bpy.ops.export_scene.gltf(filepath=sys.argv[-1],export_format='GLB')`;
    return run('blender', ['-b', '--python-expr', py, '--', src, dst]);
  }
  return false;
};
for (const [list, kind] of [[fbx, 'anim'], [knights, 'knight'], [kits, 'kit']] as const) {
  for (const f of list) {
    const dst = join(OUT, 'models', `${kind}-${basename(f).replace(/\.(fbx|gltf|glb)$/i, '')}.glb`);
    if (existsSync(dst)) continue;
    if (!convert(f, dst)) console.warn(`  [aviso] sem conversor para ${f} (instale FBX2glTF ou Blender)`);
  }
}
if (!fbx.length) { missing.push('animações Mixamo (assets/raw/mixamo/*.fbx)'); (manifest.placeholders as string[]).push('anim'); }
if (!knights.length) { missing.push('cavaleiro em armadura (assets/raw/cavaleiro/)'); (manifest.placeholders as string[]).push('knight'); }
if (!kits.length) { missing.push('kits de castelo/vila (assets/raw/kits/)'); (manifest.placeholders as string[]).push('kits'); }
const glbs = walk(join(OUT, 'models')).filter((f) => f.endsWith('.glb'));
if (glbs.length) {
  try { execFileSync('npx', ['--no-install', 'gltf-transform', '--version'], { stdio: 'ignore' });
    for (const g of glbs) run('npx', ['--no-install', 'gltf-transform', 'optimize', g, g, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024']);
  } catch { console.warn('  [aviso] @gltf-transform/cli não instalado: GLBs ficam sem compressão (npm i -D @gltf-transform/cli)'); }
}
manifest.models = glbs.map((g) => g.replace(`${OUT}/`, ''));

// 5) sons
const sounds = walk(join(RAW, 'sons')).filter((f) => /\.(wav|ogg|mp3|flac)$/i.test(f));
mkdirSync(join(OUT, 'sfx'), { recursive: true });
const outSounds: string[] = [];
for (const f of sounds) {
  const cat = f.split('/').slice(-2, -1)[0];
  const dst = join(OUT, 'sfx', `${cat}__${basename(f).replace(/\.[^.]+$/, '')}.ogg`);
  if (!existsSync(dst)) {
    if (has('ffmpeg')) run('ffmpeg', ['-loglevel', 'error', '-y', '-i', f, '-ac', '1', '-ar', '44100', '-c:a', 'libvorbis', '-q:a', '4', dst]);
    else { console.warn(`  [aviso] sem ffmpeg: ${f} não convertido`); continue; }
  }
  outSounds.push(dst.replace(`${OUT}/`, ''));
}
if (!sounds.length) { missing.push('sons do freesound (assets/raw/sons/<categoria>/*.wav)'); (manifest.placeholders as string[]).push('sfx'); }
manifest.sounds = outSounds;

writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(missing.length ? `Em placeholder (ver docs/ASSETS.md):\n - ${missing.join('\n - ')}` : 'Todos os assets do dono presentes.');
