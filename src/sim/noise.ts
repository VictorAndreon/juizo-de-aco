// Ruído determinístico (gradiente 2D/3D, fbm, Worley), periódico quando pedido. Usado no terreno e nas texturas.
import { DM } from './dmath.ts';

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mod = (a: number, p: number) => ((a % p) + p) % p;

/** Ruído de gradiente 2D em [-1,1]. Com period > 0 é periódico (tileável). */
export function noise2(x: number, y: number, seed = 0, period = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const g = (ix: number, iy: number, dx: number, dy: number) => {
    if (period > 0) { ix = mod(ix, period); iy = mod(iy, period); }
    const h = hash2(ix, iy, seed);
    const a = (h / 4294967296) * Math.PI * 2;
    return DM.cos(a) * dx + DM.sin(a) * dy;
  };
  const u = fade(xf), v = fade(yf);
  const n00 = g(xi, yi, xf, yf), n10 = g(xi + 1, yi, xf - 1, yf);
  const n01 = g(xi, yi + 1, xf, yf - 1), n11 = g(xi + 1, yi + 1, xf - 1, yf - 1);
  const nx0 = n00 + (n10 - n00) * u, nx1 = n01 + (n11 - n01) * u;
  return (nx0 + (nx1 - nx0) * v) * 1.414;
}

export function noise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const g = (ix: number, iy: number, iz: number, dx: number, dy: number, dz: number) => {
    const h = hash3(ix, iy, iz, seed);
    // 12 direções de aresta do cubo
    switch (h % 12) {
      case 0: return dx + dy; case 1: return -dx + dy; case 2: return dx - dy; case 3: return -dx - dy;
      case 4: return dx + dz; case 5: return -dx + dz; case 6: return dx - dz; case 7: return -dx - dz;
      case 8: return dy + dz; case 9: return -dy + dz; case 10: return dy - dz; default: return -dy - dz;
    }
  };
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(g(xi, yi, zi, xf, yf, zf), g(xi + 1, yi, zi, xf - 1, yf, zf), u), l(g(xi, yi + 1, zi, xf, yf - 1, zf), g(xi + 1, yi + 1, zi, xf - 1, yf - 1, zf), u), v),
    l(l(g(xi, yi, zi + 1, xf, yf, zf - 1), g(xi + 1, yi, zi + 1, xf - 1, yf, zf - 1), u), l(g(xi, yi + 1, zi + 1, xf, yf - 1, zf - 1), g(xi + 1, yi + 1, zi + 1, xf - 1, yf - 1, zf - 1), u), v),
    w,
  );
}

/** fbm 2D em ~[-1,1]. */
export function fbm2(x: number, y: number, octaves = 5, seed = 0, period = 0, lacunarity = 2, gain = 0.5): number {
  let s = 0, a = 1, f = 1, n = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * noise2(x * f, y * f, seed + i * 31, period > 0 ? period * f : 0);
    n += a; a *= gain; f *= lacunarity;
  }
  return s / n;
}

/** Ridged fbm em [0,1]. */
export function ridged2(x: number, y: number, octaves = 5, seed = 0, period = 0): number {
  let s = 0, a = 1, f = 1, n = 0;
  for (let i = 0; i < octaves; i++) {
    const v = 1 - Math.abs(noise2(x * f, y * f, seed + i * 17, period > 0 ? period * f : 0));
    s += a * v * v; n += a; a *= 0.5; f *= 2;
  }
  return s / n;
}

/** Worley (células): retorna F1, F2 e id da célula mais próxima. Periódico se period > 0. */
export function worley2(x: number, y: number, seed = 0, period = 0, jitter = 1): { f1: number; f2: number; id: number; cx: number; cy: number } {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    let ix = xi + i, iy = yi + j;
    const wx = period > 0 ? mod(ix, period) : ix, wy = period > 0 ? mod(iy, period) : iy;
    const h = hash2(wx, wy, seed);
    const px = ix + 0.5 + ((h & 0xffff) / 65535 - 0.5) * jitter;
    const py = iy + 0.5 + ((h >>> 16) / 65535 - 0.5) * jitter;
    const d = DM.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = h; cx = px; cy = py; } else if (d < f2) f2 = d;
  }
  return { f1, f2, id, cx, cy };
}

/** Valor pseudoaleatório em [0,1) a partir de inteiros. */
export function hashFloat(x: number, y = 0, seed = 0): number { return hash2(x | 0, y | 0, seed) / 4294967296; }
