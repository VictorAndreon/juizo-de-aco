// F5: o vale. Terreno da física = heightAt, gerador determinístico, cavaleiro no declive, nascimentos válidos.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput } from '../src/sim/input.ts';
import { B } from '../src/sim/skeleton.ts';
import { valleyWorld, VALLEY, riverZ } from '../src/sim/world/valley.ts';
import { heightAt, slopeAt } from '../src/sim/world/terrain.ts';
import { surfaceAt, waterDepth } from '../src/sim/world/surface.ts';
import { Rng } from '../src/sim/rng.ts';
import { v3 } from '../src/sim/math.ts';
import { Obstacles } from '../src/sim/world/obstacles.ts';

function hashWorld(w: ReturnType<typeof valleyWorld>): number {
  let h = 2166136261;
  const mix = (v: number) => { h ^= Math.round(v * 1000) | 0; h = Math.imul(h, 16777619); };
  for (let i = 0; i < w.terrain!.heights.length; i += 7) mix(w.terrain!.heights[i]);
  for (const s of w.statics) { mix(s.pos.x); mix(s.pos.y); mix(s.pos.z); mix(s.half.x); }
  for (const t of w.trees!) { mix(t.x); mix(t.z); mix(t.kind); }
  for (const l of w.lights) { mix(l.pos.x); mix(l.pos.z); }
  return h >>> 0;
}

describe('mundo (vale)', () => {
  const world = valleyWorld(1);

  it('o vale é determinístico pela seed', () => {
    const a = hashWorld(world), b = hashWorld(valleyWorld(1)), c = hashWorld(valleyWorld(2));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(world.trees!.length).toBeGreaterThan(400); // vale menor (raio 300): ~480
    expect(world.statics.filter((s) => s.tag === 'house').length).toBeGreaterThan(40);
  });

  it('o chão da física é o heightAt (erro < 5 cm)', async () => {
    const sim = await Sim.create({ seed: 1, mode: 'sandbox', world });
    const r = new Rng(3);
    let maxErr = 0, n = 0;
    for (let i = 0; i < 400; i++) {
      const x = r.range(-340, 340), z = r.range(-340, 340);
      if (world.statics.some((st) => Math.hypot(st.pos.x - x, st.pos.z - z) < Math.max(st.half.x, st.half.z) + 2)) continue;
      const g = sim.phys.groundHeight(x, z, 300, NaN);
      if (!Number.isFinite(g)) continue;
      // troncos e construções ficam por cima: só conta onde o raio bateu no terreno
      const h = heightAt(world.terrain!, x, z);
      if (g - h > 0.2) continue;
      maxErr = Math.max(maxErr, Math.abs(g - h)); n++;
    }
    sim.dispose();
    expect(n).toBeGreaterThan(300);
    expect(maxErr).toBeLessThan(0.05);
  });

  it('cavaleiro anda e rola no declive sem atravessar o chão', async () => {
    const sim = await Sim.create({ seed: 1, mode: 'sandbox', world });
    // acha um declive de 15–30° perto da borda do campo jogável, longe de árvores
    const r = new Rng(9);
    let sx = 0, sz = 0, best = 0;
    for (let i = 0; i < 4000; i++) {
      const x = r.range(-380, 380), z = r.range(-380, 380);
      const s = slopeAt(world.terrain!, x, z);
      if (s < 0.27 || s > 0.55 || waterDepth(world, x, heightAt(world.terrain!, x, z), z) > 0) continue;
      if (world.trees!.some((t) => Math.hypot(t.x - x, t.z - z) < 9)) continue;
      if (world.statics.some((st) => Math.hypot(st.pos.x - x, st.pos.z - z) < 12)) continue;
      if (s > best) { best = s; sx = x; sz = z; }
    }
    expect(best).toBeGreaterThan(0.27);
    const k = sim.addKnight(v3(sx, heightAt(world.terrain!, sx, sz) + 0.05, sz), 0, 'fullplate', 'K');
    const inp = neutralInput();
    let minClear = 9, maxSink = 0;
    for (let i = 0; i < 60 * 9; i++) {
      const t = i / 60;
      // sobe, desce, de lado, e rola algumas vezes
      inp.yaw = t * 0.7; inp.moveZ = t < 6 ? 1 : 0; inp.moveX = t > 3 && t < 6 ? 0.7 : 0;
      inp.buttons = (i % 90 === 45 ? BTN.ROLL : 0) | (t > 1.5 && t < 2.5 ? BTN.SPRINT : 0);
      sim.step([inp]);
      const g = heightAt(world.terrain!, k.pos.x, k.pos.z);
      maxSink = Math.max(maxSink, g - k.pos.y);
      const pel = k.body.pos[B.Pelvis];
      minClear = Math.min(minClear, pel.y - heightAt(world.terrain!, pel.x, pel.z));
    }
    const moved = Math.hypot(k.pos.x - sx, k.pos.z - sz);
    sim.dispose();
    expect(moved).toBeGreaterThan(3);
    expect(maxSink).toBeLessThan(0.15);
    expect(minClear).toBeGreaterThan(0.12);
    expect(k.state === 'stand' || k.state === 'roll' || k.state === 'getup').toBe(true);
  });

  it('os 16 nascimentos ficam em chão válido, longe da água e das paredes', () => {
    expect(world.spawns.length).toBe(16);
    for (const s of world.spawns) {
      const g = heightAt(world.terrain!, s.pos.x, s.pos.z);
      expect(Math.abs(s.pos.y - g)).toBeLessThan(0.05);
      expect(slopeAt(world.terrain!, s.pos.x, s.pos.z)).toBeLessThan(0.55);
      expect(waterDepth(world, s.pos.x, s.pos.y, s.pos.z)).toBe(0);
      expect(Math.hypot(s.pos.x, s.pos.z)).toBeLessThan(VALLEY.radius);
      for (const st of world.statics) if (!st.noCollide) expect(Math.hypot(st.pos.x - s.pos.x, st.pos.z - s.pos.z)).toBeGreaterThan(Math.max(st.half.x, st.half.z) + 0.5);
      for (const t of world.trees!) expect(Math.hypot(t.x - s.pos.x, t.z - s.pos.z)).toBeGreaterThan(0.8);
    }
  });

  it('superfície: água no rio, pedra no pátio, madeira em cima da plataforma', () => {
    const x = 37, z = riverZ(x, 1);
    expect(surfaceAt(world, x, heightAt(world.terrain!, x, z), z)).toBe('water');
    const c = world.duelSpawns![0].pos;
    expect(surfaceAt(world, c.x, c.y - 0.05, c.z)).toBe('stone');
    const plat = world.statics.find((s) => s.tag === 'platform')!;
    expect(surfaceAt(world, plat.pos.x, plat.pos.y + plat.half.y, plat.pos.z)).toBe('wood');
  });
  it('sem paredões no chão andável e todo cercado tem portão livre', () => {
    // F8: o barranco do rio virava um degrau de 4 m onde a baixada ficava abaixo da margem
    const t = world.terrain!;
    let worst = 0;
    for (let x = -270; x <= 270; x += 2) for (let z = -270; z <= 270; z += 2) {
      if (Math.hypot(x, z) > 270) continue;
      const h = heightAt(t, x, z);
      worst = Math.max(worst, Math.abs(heightAt(t, x + 1, z) - h), Math.abs(heightAt(t, x, z + 1) - h));
    }
    expect(worst).toBeLessThan(0.8);
    const obs = new Obstacles(world);
    const encl = world.enclosures!;
    expect(encl.length).toBeGreaterThanOrEqual(4); // pátio, igreja, dois campos
    for (const e of encl) for (const g of [e.gateOut, e.gateIn]) expect(obs.blocked(g.x, g.z, heightAt(t, g.x, g.z), 0.4)).toBe(false);
  });
});
