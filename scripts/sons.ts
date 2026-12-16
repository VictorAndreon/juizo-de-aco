// Prévias dos sons sintetizados em sons/*.wav (para ouvir e comparar com os samples do freesound).
// Uso: node scripts/sons.ts [filtro]
import { mkdirSync, writeFileSync } from 'node:fs';
import { synthSfx, SFX_KINDS, SFX_SR } from '../src/audio/sfx.ts';
import { ACTORS, synthVoice, VOICE_CATS } from '../src/audio/voice.ts';
import { wav } from '../src/audio/dsp.ts';

const only = process.argv[2];
mkdirSync('sons', { recursive: true });
let n = 0;
const t0 = performance.now();
for (const k of SFX_KINDS) {
  if (only && !k.includes(only)) continue;
  for (let s = 0; s < 2; s++) { writeFileSync(`sons/sfx-${k}-${s}.wav`, wav(synthSfx(k, s + 1), SFX_SR)); n++; }
}
for (const c of VOICE_CATS) {
  if (only && !c.includes(only)) continue;
  for (let a = 0; a < ACTORS.length; a++) { writeFileSync(`sons/voz-${c}-ator${a}.wav`, wav(synthVoice(c, ACTORS[a], a + 1), 24000)); n++; }
}
console.log(`${n} arquivos em sons/ (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
