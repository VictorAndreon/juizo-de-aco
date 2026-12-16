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

/** Árvore: posição no chão, escala, variante (0–1 pinheiro, 2 árvore morta) e giro. Colide pelo tronco. */
export interface TreeDef { x: number; y: number; z: number; s: number; kind: number; yaw: number }

/** Rio raso: linha central, largura e nível da água. */
export interface WaterDef { points: { x: number; z: number }[]; width: number; level: number }

/** Área nomeada (acústica, IA, minimapa). */
export interface AreaDef { name: string; x: number; z: number; r: number; acoustic: WorldDef['acoustic'] }

export interface LightDef {
  pos: V3; color: number; intensity: number; range: number; kind: 'torch' | 'brazier' | 'fire' | 'window';
  /** yaw para onde a tocha/janela olha (sem isso: para a origem do mapa) */
  facing?: number;
  /** tamanho do incêndio (fogo de casa) */
  size?: number;
  /** altura acima do chão (luz falsa no chão) */
  above?: number;
}

export interface WorldDef {
  name: string;
  statics: StaticBox[];
  terrain?: Heightfield;
  trees?: TreeDef[];
  water?: WaterDef[];
  areas?: AreaDef[];
  spawns: { pos: V3; yaw: number }[];
  lights: LightDef[];
  /** Raio jogável a partir da origem (para limitar a câmera e a IA). */
  radius: number;
  /** Área acústica padrão. */
  acoustic: 'courtyard' | 'forest' | 'interior' | 'open';
  /** Iluminação/clima: fixo (entardecer, noite de chuva) ou mudando do entardecer à noite de chuva. */
  ambience: 'dusk' | 'night-rain' | 'dusk-night';
  /** Onde nascem os dois do duelo/treino quando o mapa é grande (vale: no pátio do castelo). */
  duelSpawns?: { pos: V3; yaw: number }[];
}
