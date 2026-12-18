// Superfície sob um ponto (passos, respingos, IA): água do rio, topo de estática (pedra, madeira) ou o splat do terreno.
import { heightAt } from './terrain.ts';
import type { WorldDef, SurfaceMat } from './types.ts';
import { DM } from '../dmath.ts';

export type Surface = 'stone' | 'wood' | 'mud' | 'grass' | 'ash' | 'metal' | 'water';

const MAT_SURF: Record<SurfaceMat, Surface> = {
  stone: 'stone', cobble: 'stone', plaster: 'stone', wood: 'wood', mud: 'mud', dirt: 'mud', grass: 'grass', ash: 'ash', metal: 'metal',
};

/** Distância (xz) até a linha central de uma polilinha. */
function polyDist(pts: { x: number; z: number }[], x: number, z: number): number {
  let best = 1e9;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (Math.abs(a.x - x) > 40 && Math.abs(b.x - x) > 40) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, DM.hypot(x - a.x - dx * t, z - a.z - dz * t));
  }
  return best;
}

/** Está dentro d'água (rio raso)? Devolve a profundidade (0 = seco). */
export function waterDepth(w: WorldDef, x: number, y: number, z: number): number {
  for (const wd of w.water ?? []) {
    if (y > wd.level + 0.05) continue;
    if (polyDist(wd.points, x, z) < wd.width * 0.5 + 4) return wd.level - y + 0.05;
  }
  return 0;
}

export function surfaceAt(w: WorldDef, x: number, y: number, z: number): Surface {
  if (waterDepth(w, x, y, z) > 0) return 'water';
  for (const s of w.statics) {
    if (s.noCollide) continue;
    const top = s.pos.y + s.half.y;
    if (Math.abs(y - top) > 0.2) continue;
    // ponto no referencial da caixa (giro só em y nas estáticas)
    const dx = x - s.pos.x, dz = z - s.pos.z;
    const q = s.rot, yaw = 2 * DM.atan2(q.y, q.w);
    const c = DM.cos(-yaw), sn = DM.sin(-yaw);
    const lx = dx * c + dz * sn, lz = -dx * sn + dz * c;
    if (Math.abs(lx) <= s.half.x + 0.05 && Math.abs(lz) <= s.half.z + 0.05) return MAT_SURF[s.mat];
  }
  const t = w.terrain;
  if (t && t.splat && Math.abs(y - heightAt(t, x, z)) < 0.4) {
    const c = t.size / (t.res - 1);
    const i = Math.max(0, Math.min(t.res - 1, Math.round((x - t.originX) / c))), j = Math.max(0, Math.min(t.res - 1, Math.round((z - t.originZ) / c)));
    const k = (j * t.res + i) * 4, sp = t.splat;
    let best = 0;
    for (let n = 1; n < 4; n++) if (sp[k + n] > sp[k + best]) best = n;
    return (['mud', 'grass', 'stone', 'ash'] as const)[best];
  }
  return w.acoustic === 'courtyard' ? 'stone' : 'mud';
}
