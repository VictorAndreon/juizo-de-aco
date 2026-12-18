// LOD de física: só alguns cavaleiros têm ragdoll ativo completo (perto do foco e em combate); os outros andam pela
// pose animada (cápsulas de acerto = a própria pose). Quem cai, levanta, rasteja ou morre ganha ragdoll na hora.
// Cadáver assentado congela (sem física). A troca não dá pulo: o ragdoll nasce na pose atual com a velocidade da
// cápsula e só some quando a pose física coincide com a animada.
import { DT } from '../constants.ts';
import type { Knight } from './knight.ts';
import { B, BONE_COUNT } from '../skeleton.ts';
import { DM } from '../dmath.ts';

export class PhysLod {
  /** ragdolls completos além dos obrigatórios (queda, morte) */
  budget: number;
  /** cavaleiros em foco (jogador, espectado): ganham ragdoll primeiro */
  focus: number[] = [];
  private tick = 0;
  private settle = new Map<number, number>();
  private deathT = new Map<number, number>();
  /** depuração/HUD */
  active = 0;

  constructor(budget: number) { this.budget = budget; }

  private needs(k: Knight): boolean {
    if (k.frozen) return false;
    if (k.dead) return true;
    // membro decepado: o pedaço solto só existe no ragdoll
    if (k.severed.indexOf(1) >= 0) return true;
    return k.state === 'down' || k.state === 'crawl' || k.state === 'getup' || k.strengthMul < 0.9 || k.execBy >= 0;
  }

  /** Erro médio (m) entre a pose física e a animada. */
  private poseError(k: Knight): number {
    let s = 0;
    for (let i = 0; i < BONE_COUNT; i++) {
      const a = k.body.pos[i], b = k.ghost.pos[i];
      s += DM.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    }
    return s / BONE_COUNT;
  }

  update(knights: Knight[], time: number) {
    this.tick++;
    // cadáveres: congelam quando param (ou depois de 10 s)
    for (const k of knights) {
      if (!k.dead || k.frozen) continue;
      if (!this.deathT.has(k.id)) this.deathT.set(k.id, time);
      if (!k.rag) continue;
      const p = k.body.pos[B.Pelvis], q = k.prevBody.pos[B.Pelvis], c = k.body.pos[B.Chest], d = k.prevBody.pos[B.Chest];
      const v = Math.max(DM.hypot(p.x - q.x, p.y - q.y, p.z - q.z), DM.hypot(c.x - d.x, c.y - d.y, c.z - d.z)) / DT;
      const st = v < 0.12 ? (this.settle.get(k.id) ?? 0) + DT : 0;
      this.settle.set(k.id, st);
      if (st > 1.2 || time - this.deathT.get(k.id)! > 10) k.freeze();
    }
    // obrigatórios: na hora
    let must = 0;
    for (const k of knights) if (this.needs(k)) { must++; if (!k.rag) k.createRagdoll(true); }
    if (this.tick % 10 !== 0) { this.count(knights); return; }
    // o resto disputa as vagas: foco perto e combate
    const cand: { k: Knight; s: number }[] = [];
    for (const k of knights) {
      if (k.dead || this.needs(k)) continue;
      let s = 0;
      let enemy = 1e9;
      for (const o of knights) if (o !== k && !o.dead) enemy = Math.min(enemy, k.distanceTo(o));
      if (enemy < 6) s += 60 - enemy * 4;
      let fd = 1e9;
      for (const id of this.focus) { const f = knights[id]; if (f) fd = Math.min(fd, k.distanceTo(f)); }
      if (fd < 45) s += 70 - fd;
      if (this.focus.includes(k.id)) s += 200;
      if (k.rag) s += 6; // histerese
      if (s > 0) cand.push({ k, s });
    }
    cand.sort((a, b) => b.s - a.s || a.k.id - b.k.id);
    const slots = Math.max(0, this.budget - Math.max(0, must - 2));
    const keep = new Set<number>();
    for (let i = 0; i < Math.min(slots, cand.length); i++) keep.add(cand[i].k.id);
    for (const k of knights) {
      if (k.dead || this.needs(k)) continue;
      if (keep.has(k.id)) { if (!k.rag) k.createRagdoll(true); continue; }
      if (!k.rag) continue;
      // só solta quando calmo e com a pose física colada na animada
      const calm = k.state === 'stand' && k.strengthMul >= 0.95 && !k.combat.attacking && k.combat.act !== 'kick';
      if (calm && this.poseError(k) < 0.07) k.destroyRagdoll();
    }
    this.count(knights);
  }

  private count(knights: Knight[]) { let n = 0; for (const k of knights) if (k.rag) n++; this.active = n; }
}
