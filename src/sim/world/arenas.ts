// Mapas pequenos: sandbox de testes e o pátio do castelo (duelo).
import { q4, qFromYaw, v3 } from '../math.ts';
import type { StaticBox, WorldDef } from './types.ts';

const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, mat: StaticBox['mat'], tag: string, yaw = 0): StaticBox =>
  ({ pos: v3(x, y, z), half: v3(hx, hy, hz), rot: yaw ? qFromYaw(q4(), yaw) : q4(), mat, tag });

/** Chão plano grande com alguns obstáculos: usado em testes e na F0/F1. */
export function sandboxWorld(): WorldDef {
  const statics: StaticBox[] = [box(0, -0.5, 0, 60, 0.5, 60, 'mud', 'ground')];
  statics.push(box(6, 1, 6, 0.5, 1, 0.5, 'stone', 'pillar'));
  statics.push(box(-7, 0.4, 4, 1.2, 0.4, 0.6, 'wood', 'crate', 0.4));
  statics.push(box(0, 1.5, -12, 8, 1.5, 0.5, 'stone', 'wall'));
  return {
    name: 'sandbox', statics, spawns: [{ pos: v3(0, 0, -2), yaw: 0 }, { pos: v3(0, 0, 2), yaw: Math.PI }],
    lights: [{ pos: v3(4, 2.2, -11.3), color: 0xff8a3a, intensity: 30, range: 14, kind: 'torch' }],
    radius: 50, acoustic: 'open', ambience: 'dusk',
  };
}

/** Chão plano sem obstáculos (testes de combate). */
export function flatWorld(): WorldDef {
  return {
    name: 'flat', statics: [box(0, -0.5, 0, 40, 0.5, 40, 'mud', 'ground')], spawns: [{ pos: v3(0, 0, -1), yaw: 0 }, { pos: v3(0, 0, 1), yaw: Math.PI }],
    lights: [], radius: 30, acoustic: 'open', ambience: 'dusk',
  };
}
