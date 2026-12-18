// Amostragem do heightfield (mesma triangulação do Jolt: diagonal de (x,z) a (x+1,z+1)). Usado pela sim e pelo render.
import type { Heightfield } from './types.ts';
import { DM } from '../dmath.ts';

export function cellSize(t: Heightfield): number { return t.size / (t.res - 1); }

/** Altura do terreno em (x,z), interpolada no triângulo da célula. Fora do mapa, a borda. */
export function heightAt(t: Heightfield, x: number, z: number): number {
  const c = cellSize(t);
  let gx = (x - t.originX) / c, gz = (z - t.originZ) / c;
  const m = t.res - 1;
  gx = gx < 0 ? 0 : gx > m ? m : gx;
  gz = gz < 0 ? 0 : gz > m ? m : gz;
  let ix = Math.floor(gx), iz = Math.floor(gz);
  if (ix >= m) ix = m - 1;
  if (iz >= m) iz = m - 1;
  const fx = gx - ix, fz = gz - iz;
  const H = t.heights, r = t.res;
  const h00 = H[iz * r + ix], h10 = H[iz * r + ix + 1], h01 = H[(iz + 1) * r + ix], h11 = H[(iz + 1) * r + ix + 1];
  return fz >= fx ? h00 + (h11 - h01) * fx + (h01 - h00) * fz : h00 + (h10 - h00) * fx + (h11 - h10) * fz;
}

/** Inclinação (tangente) aproximada em (x,z). */
export function slopeAt(t: Heightfield, x: number, z: number): number {
  const e = cellSize(t);
  const dx = heightAt(t, x + e, z) - heightAt(t, x - e, z), dz = heightAt(t, x, z + e) - heightAt(t, x, z - e);
  return DM.hypot(dx, dz) / (2 * e);
}
