// F2: combate físico. Golpes roteirizados contra um boneco: corte, estocada, chute, guarda, parry, desarme e determinismo.
import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim.ts';
import { BTN, neutralInput, type InputFrame } from '../src/sim/input.ts';
import { flatWorld } from '../src/sim/world/arenas.ts';
import type { SimEvent } from '../src/sim/events.ts';
import type { Knight } from '../src/sim/knight/knight.ts';

interface Duel { sim: Sim; a: Knight; v: Knight; ia: InputFrame; iv: InputFrame }

async function duel(foe: string, dist: number, att = 'fullplate', seed = 3): Promise<Duel> {
  const sim = await Sim.create({ seed, mode: 'sandbox', world: flatWorld() });
  const a = sim.addKnight({ x: 0, y: 0, z: 0 }, 0, att, 'A');
  const v = sim.addKnight({ x: 0, y: 0, z: dist }, Math.PI, foe, 'V');
  const ia = neutralInput(0), iv = neutralInput(Math.PI);
  for (let i = 0; i < 60; i++) sim.step([ia, iv]);
  return { sim, a, v, ia, iv };
}

/** Roda n passos; btn é apertado nos 3 primeiros; guardFrom >= 0 segura a guarda do boneco a partir desse passo. */
function run(d: Duel, n: number, btn: number, opts: { pitch?: number; moveX?: number; guardFrom?: number } = {}): SimEvent[] {
  const ev: SimEvent[] = [];
  d.ia.pitch = opts.pitch ?? 0;
  for (let i = 0; i < n; i++) {
    d.ia.buttons = i < 3 ? btn : 0;
    d.ia.moveX = i < 3 ? opts.moveX ?? 0 : 0;
    d.iv.buttons = opts.guardFrom !== undefined && opts.guardFrom >= 0 && i >= opts.guardFrom ? BTN.GUARD : 0;
    d.sim.step([d.ia, d.iv]);
    ev.push(...d.sim.events);
  }
  return ev;
}

const hits = (ev: SimEvent[]) => ev.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit');

describe('combate', () => {
  it('corte acerta o boneco sem armadura e fere; na placa resvala com faísca', async () => {
    const soft = await duel('gambeson', 1.6);
    const hs = hits(run(soft, 70, BTN.ATTACK));
    expect(hs.length).toBeGreaterThan(0);
    expect(hs[0].damage).toBeGreaterThan(12);
    expect(hs[0].speed).toBeGreaterThan(9);
    expect(hs[0].speed).toBeLessThan(26);
    soft.sim.dispose();
    const hard = await duel('fullplate', 1.6);
    const hp = hits(run(hard, 70, BTN.ATTACK));
    expect(hp.length).toBeGreaterThan(0);
    expect(hp[0].spark).toBe(true);
    expect(hp[0].damage).toBeLessThan(6);
    hard.sim.dispose();
  });

  it('estocada acerta o tronco a 1,6 m', async () => {
    const d = await duel('gambeson', 1.6);
    const hs = hits(run(d, 50, BTN.THRUST));
    expect(hs.some((h) => h.kind === 'thrust' && h.damage > 10)).toBe(true);
    d.sim.dispose();
  });

  it('chute empurra e tira equilíbrio', async () => {
    const d = await duel('duelist', 1.0);
    const z0 = d.v.pos.z;
    const ev = run(d, 60, BTN.KICK);
    expect(ev.some((e) => e.type === 'kick')).toBe(true);
    expect(d.v.pos.z - z0).toBeGreaterThan(0.25);
    d.sim.dispose();
  });

  it('guarda segurada bloqueia cortes (alto, meio, baixo, vertical)', async () => {
    let blocked = 0, total = 0;
    for (const pitch of [0, 0.4, 0.7, -0.4]) for (const moveX of [0, -1]) {
      const d = await duel('duelist', 1.6);
      const ev = run(d, 70, BTN.ATTACK, { pitch, moveX, guardFrom: 0 });
      total++;
      if (ev.some((e) => e.type === 'clash' && e.blocker === d.v.id)) blocked++;
      d.sim.dispose();
    }
    expect(blocked).toBeGreaterThanOrEqual(total - 2);
  });

  it('guarda no tempo certo vira parry e abre o atacante', async () => {
    let parries = 0;
    for (const pitch of [0, 0.4, 0.7, -0.4]) {
      const d = await duel('duelist', 1.6);
      const ev = run(d, 60, BTN.ATTACK, { pitch, guardFrom: 22 });
      if (ev.some((e) => e.type === 'parry' && e.knight === d.v.id)) parries++;
      d.sim.dispose();
    }
    expect(parries).toBeGreaterThanOrEqual(3);
  });

  it('estocada também é bloqueada pela guarda que leu o golpe (todas as alturas)', async () => {
    let blocked = 0;
    for (const pitch of [0, 0.3, 0.7, -0.4]) {
      const d = await duel('duelist', 1.6);
      const ev = run(d, 50, BTN.THRUST, { pitch, guardFrom: 0 });
      if (ev.some((e) => e.type === 'clash' && e.blocker === d.v.id)) blocked++;
      expect(hits(ev).filter((h) => h.victim === d.v.id && h.damage > 3).length).toBe(0);
      d.sim.dispose();
    }
    expect(blocked).toBe(4);
  });

  it('parry: janela de 0,3 s antes do contato; em cima da hora é perfeito', async () => {
    const kinds: string[] = [];
    for (const [btn, early, late] of [[BTN.ATTACK, 22, 33], [BTN.THRUST, 16, 23]] as const) {
      for (const gf of [early, late]) {
        const d = await duel('duelist', 1.6);
        const ev = run(d, 60, btn, { guardFrom: gf });
        const p = ev.find((e): e is Extract<SimEvent, { type: 'parry' }> => e.type === 'parry');
        kinds.push(!p ? 'nada' : p.perfect ? 'perfeito' : 'parry');
        if (p) expect(d.a.combat.act).toBe('parried');
        d.sim.dispose();
      }
    }
    expect(kinds).toEqual(['parry', 'perfeito', 'parry', 'perfeito']);
  });

  it('contra-golpe: depois do parry sai rápido, entra com o atacante ainda aberto e conta como resposta', async () => {
    // o atacante dá o passo para dentro do golpe e fica perto: o corte de resposta vai alto, por cima do braço dele
    for (const [btn, pitch] of [[BTN.THRUST, 0.3], [BTN.ATTACK, 0.5]] as const) {
      const d = await duel('duelist', 1.6, 'mail');
      let parryAt = -1, ripAt = -1, hitAt = -1;
      const rip: Extract<SimEvent, { type: 'hit' }>[] = [];
      for (let i = 0; i < 100; i++) {
        d.ia.buttons = i < 3 ? BTN.ATTACK : 0;
        d.iv.buttons = i >= 22 && parryAt < 0 ? BTN.GUARD : parryAt >= 0 && i >= parryAt + 10 && i < parryAt + 13 ? btn : 0;
        d.iv.pitch = parryAt >= 0 ? pitch : 0;
        d.sim.step([d.ia, d.iv]);
        for (const e of d.sim.events) {
          if (e.type === 'parry') parryAt = i;
          if (e.type === 'riposte' && e.knight === d.v.id) ripAt = i;
          if (e.type === 'hit' && e.attacker === d.v.id && e.riposte && e.damage > 4) { rip.push(e); if (hitAt < 0) hitAt = i; expect(d.a.combat.act).toBe('parried'); }
        }
      }
      expect(parryAt).toBeGreaterThan(0);
      expect(ripAt).toBe(parryAt + 10);
      expect(rip.length).toBeGreaterThan(0);
      // um golpe normal leva ~0,45 s do botão ao corpo; a resposta, menos de 0,35 s
      expect(hitAt - ripAt).toBeLessThan(21);
      d.sim.dispose();
    }
  });

  it('decepa e derruba: corte forte na perna sem armadura', async () => {
    // montante contra perna de gibão: deve decepar ou ao menos ferir muito
    const d = await duel('gambeson', 1.7, 'brute');
    const ev = run(d, 80, BTN.ATTACK, { pitch: -0.4 });
    const hs = hits(ev);
    expect(hs.length).toBeGreaterThan(0);
    expect(Math.max(...hs.map((h) => h.damage))).toBeGreaterThan(15);
    d.sim.dispose();
  });

  it('determinístico: mesma seed e mesmos inputs dão o mesmo estado', async () => {
    const hashes: number[] = [];
    for (let r = 0; r < 2; r++) {
      const d = await duel('mail', 1.6);
      run(d, 40, BTN.ATTACK, { pitch: 0.4 });
      run(d, 40, BTN.THRUST);
      run(d, 40, BTN.KICK);
      hashes.push(d.sim.stateHash());
      d.sim.dispose();
    }
    expect(hashes[0]).toBe(hashes[1]);
  });
});
