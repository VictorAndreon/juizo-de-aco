// Tabela de dano (data/damage.json + data/armor.json): todos os casos da especificação.
import { describe, expect, it } from 'vitest';
import { computeStrike, gapAt, type StrikeInput } from '../src/sim/combat/damage.ts';
import { Equipment } from '../src/sim/knight/equipment.ts';
import { B, type Region } from '../src/sim/skeleton.ts';

const boneOf: Record<string, number> = {
  head: B.Head, neck: B.Neck, torso: B.Chest, groin: B.Pelvis, handR: B.HandR, forearmR: B.ForearmR, armR: B.UpperArmR,
  thighR: B.ThighR, shinR: B.ShinR, footR: B.FootR,
};

function strike(loadout: string, region: Region, o: Partial<StrikeInput>) {
  const eq = Equipment.fromLoadout(loadout);
  const s: StrikeInput = {
    kind: 'cut', speed: 14, weapon: 'longsword', quality: 'common', power: 1, grip: 'normal', bone: boneOf[region],
    region, t: 0.5, angle: 0, edge: 1, layers: eq.layersAt(region), roll: 0.1, roll2: 0.1, victimWeight: eq.armorMass() / 25,
    closedHelmet: eq.helmetClosed(), ...o,
  };
  return computeStrike(s);
}

describe('tabela de dano', () => {
  it('abaixo da velocidade mínima não é golpe', () => {
    expect(strike('gambeson', 'torso', { speed: 2 }).hit).toBe(false);
  });

  it('corte na placa resvala com faísca, amassa e quase não fere', () => {
    const r = strike('fullplate', 'torso', { speed: 16 });
    expect(r.deflected).toBe(true);
    expect(r.spark).toBe(true);
    expect(r.layer).toBe('plate');
    expect(r.dent).toBeGreaterThan(0);
    expect(r.damage).toBeLessThan(5);
    expect(r.bleed).toBe(0);
    expect(r.sever).toBe(false);
    expect(r.pieces.length).toBeGreaterThan(0);
  });

  it('estocada na fresta (axila) fere muito e sangra', () => {
    const r = strike('fullplate', 'torso', { kind: 'thrust', speed: 6, t: 0.8, angle: 95 });
    expect(r.gap).toBe('armpit');
    expect(r.damage).toBeGreaterThan(25);
    expect(r.bleed).toBeGreaterThan(0.5);
    const fora = strike('fullplate', 'torso', { kind: 'thrust', speed: 6, t: 0.5, angle: 0 });
    expect(fora.gap).toBe(null);
    expect(r.damage).toBeGreaterThan(fora.damage * 5);
  });

  it('estocada no visor do elmo fechado', () => {
    const r = strike('fullplate', 'head', { kind: 'thrust', speed: 6, t: 0.5, angle: 5 });
    expect(r.gap).toBe('visor');
    expect(r.damage).toBeGreaterThan(40);
    expect(gapAt(['visor'], 'head', 0.9, 0)).toBe(null);
  });

  it('corte em carne exposta decepa acima do limiar da região', () => {
    const forte = strike('gambeson', 'forearmR', { speed: 14 });
    expect(forte.sever).toBe(true);
    expect(forte.disarm).toBe(true);
    const fraco = strike('gambeson', 'forearmR', { speed: 8 });
    expect(fraco.sever).toBe(false);
    expect(fraco.damage).toBeGreaterThan(0);
    // malha protege do decepamento
    expect(strike('mail', 'forearmR', { speed: 14 }).sever).toBe(false);
  });

  it('decapitação só com montante ou golpe muito rápido', () => {
    expect(strike('gambeson', 'neck', { weapon: 'montante', speed: 12 }).sever).toBe(true);
    expect(strike('gambeson', 'neck', { weapon: 'arming', speed: 12 }).sever).toBe(false);
    expect(strike('gambeson', 'neck', { weapon: 'arming', speed: 16 }).sever).toBe(true);
    expect(strike('gambeson', 'neck', { weapon: 'montante', speed: 12 }).critical).toBe(true);
  });

  it('mordschlag no elmo amassa e atordoa', () => {
    const r = strike('fullplate', 'head', { kind: 'blunt', grip: 'mordschlag', speed: 11, t: 0.85 });
    expect(r.stun).toBeGreaterThan(1);
    expect(r.ring).toBeGreaterThan(0.5);
    expect(r.dent).toBeGreaterThan(0.3);
    expect(r.spark).toBe(true);
    const corte = strike('fullplate', 'head', { kind: 'cut', speed: 11, t: 0.85 });
    expect(corte.stun).toBe(0);
  });

  it('malha segura o corte mas não tanto a estocada', () => {
    const corte = strike('mail', 'torso', { speed: 14 });
    const estocada = strike('mail', 'torso', { kind: 'thrust', speed: 6 });
    expect(corte.damage).toBeLessThan(10);
    expect(estocada.damage).toBeGreaterThan(corte.damage * 2);
    expect(corte.spark).toBe(true);
  });

  it('cabeça e pescoço são críticos', () => {
    const tronco = strike('gambeson', 'torso', { speed: 12, weapon: 'arming' });
    const pescoco = strike('gambeson', 'neck', { speed: 12, weapon: 'arming' });
    const cabeca = strike('gambeson', 'head', { speed: 12, weapon: 'arming' });
    expect(pescoco.damage).toBeGreaterThan(tronco.damage * 2);
    expect(cabeca.damage).toBeGreaterThan(tronco.damage * 1.5);
    expect(strike('gambeson', 'head', { speed: 18 }).critical).toBe(true);
  });

  it('mão cortada larga a espada, perna ferida manca', () => {
    expect(strike('gambeson', 'handR', { speed: 12, weapon: 'arming' }).disarm).toBe(true);
    expect(strike('fullplate', 'handR', { speed: 12, weapon: 'arming' }).disarm).toBe(false);
    expect(strike('gambeson', 'thighR', { speed: 12 }).limp).toBeGreaterThan(0.2);
    expect(strike('gambeson', 'torso', { speed: 12 }).limp).toBe(0);
  });

  it('pancada de chapa é mais fraca que o gume; espada fina corta mais que enferrujada', () => {
    const gume = strike('gambeson', 'torso', { speed: 12, edge: 1 });
    const chapa = strike('gambeson', 'torso', { speed: 12, edge: 0.2 });
    expect(chapa.damage).toBeLessThan(gume.damage * 0.5);
    const fina = strike('gambeson', 'torso', { speed: 12, quality: 'fine' });
    const velha = strike('gambeson', 'torso', { speed: 12, quality: 'rusty' });
    expect(fina.damage).toBeGreaterThan(velha.damage * 1.5);
  });

  it('chute derruba mais do que fere; golpe carregado vale mais', () => {
    const chute = strike('fullplate', 'torso', { kind: 'kick', weapon: null, speed: 4 });
    expect(chute.balance).toBeGreaterThan(30);
    expect(chute.damage).toBeLessThan(5);
    const normal = strike('gambeson', 'torso', { speed: 12 });
    const carregado = strike('gambeson', 'torso', { speed: 12, power: 1.4 });
    expect(carregado.damage).toBeGreaterThan(normal.damage * 1.3);
    expect(carregado.balance).toBeGreaterThan(normal.balance);
  });
});
