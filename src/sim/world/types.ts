// Descrição de um mapa: compartilhada entre sim (colisores) e render (malhas). Puro dado.
import type { Q4, V3 } from '../math.ts';

export type SurfaceMat = 'stone' | 'cobble' | 'wood' | 'mud' | 'grass' | 'ash' | 'plaster' | 'metal' | 'dirt';

export interface StaticBox {
  pos: V3; half: V3; rot: Q4;
  mat: SurfaceMat;
  /** Tag visual (ex.: 'wall', 'pillar', 'crate', 'rubble') para o render escolher malha e detalhe. */
  tag: string;
  /** Não colide (só visual). */
  noCollide?: boolean;
}

export interface Heightfield {
  /** Canto mínimo (x,z) e altura base. */
  originX: number; originZ: number;
  /** Tamanho em metros de cada lado. */
  size: number;
  /** Amostras por lado. */
  res: number;
  heights: Float32Array;
  /** Peso por material (splat) por amostra: lama, grama morta, pedra, cinza. */
  splat?: Uint8Array;
}

export interface LightDef { pos: V3; color: number; intensity: number; range: number; kind: 'torch' | 'brazier' | 'fire' | 'window' }

export interface WorldDef {
  name: string;
  statics: StaticBox[];
  terrain?: Heightfield;
  spawns: { pos: V3; yaw: number }[];
  lights: LightDef[];
  /** Raio jogável a partir da origem (para limitar a câmera e a IA). */
  radius: number;
  /** Área acústica padrão. */
  acoustic: 'courtyard' | 'forest' | 'interior' | 'open';
  /** Iluminação/clima inicial. */
  ambience: 'dusk' | 'night-rain';
}
