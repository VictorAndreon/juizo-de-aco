// Presets gráficos. O Baixo precisa dar 60 fps numa GPU integrada modesta.
export type PresetName = 'baixo' | 'medio' | 'alto' | 'ultra';
export const PRESET_ORDER: PresetName[] = ['baixo', 'medio', 'alto', 'ultra'];

export interface Preset {
  name: PresetName;
  label: string;
  /** Escala de render máxima (a resolução dinâmica pode descer abaixo). */
  renderScale: number;
  minRenderScale: number;
  shadowCascades: number;
  shadowMapSize: number;
  shadowFar: number;
  aa: 'fxaa' | 'traa';
  ao: 'none' | 'half' | 'full';
  bloom: boolean;
  ssr: boolean;
  godrays: boolean;
  motionBlur: boolean;
  dof: boolean;
  torchShadows: boolean;
  maxPointLights: number;
  particleScale: number;
  vegetationDensity: number;
  /** Distância de desenho (m). */
  drawDistance: number;
  lodBias: number;
  /** WebGL2 por padrão nos presets baixos (Ubuntu sem WebGPU). */
  preferWebGPU: boolean;
}

export const PRESETS: Record<PresetName, Preset> = {
  baixo: {
    name: 'baixo', label: 'Baixo', renderScale: 0.7, minRenderScale: 0.5, shadowCascades: 1, shadowMapSize: 1024, shadowFar: 40,
    aa: 'fxaa', ao: 'none', bloom: false, ssr: false, godrays: false, motionBlur: false, dof: false, torchShadows: false,
    maxPointLights: 4, particleScale: 0.4, vegetationDensity: 0.35, drawDistance: 220, lodBias: 0.6, preferWebGPU: false,
  },
  medio: {
    name: 'medio', label: 'Médio', renderScale: 0.85, minRenderScale: 0.55, shadowCascades: 2, shadowMapSize: 1024, shadowFar: 70,
    aa: 'fxaa', ao: 'half', bloom: true, ssr: false, godrays: false, motionBlur: false, dof: false, torchShadows: false,
    maxPointLights: 6, particleScale: 0.7, vegetationDensity: 0.6, drawDistance: 320, lodBias: 0.8, preferWebGPU: false,
  },
  alto: {
    name: 'alto', label: 'Alto', renderScale: 1, minRenderScale: 0.6, shadowCascades: 3, shadowMapSize: 2048, shadowFar: 110,
    aa: 'traa', ao: 'full', bloom: true, ssr: true, godrays: true, motionBlur: false, dof: false, torchShadows: false,
    maxPointLights: 10, particleScale: 1, vegetationDensity: 0.85, drawDistance: 450, lodBias: 1, preferWebGPU: true,
  },
  ultra: {
    name: 'ultra', label: 'Ultra', renderScale: 1, minRenderScale: 0.7, shadowCascades: 3, shadowMapSize: 2048, shadowFar: 140,
    aa: 'traa', ao: 'full', bloom: true, ssr: true, godrays: true, motionBlur: true, dof: true, torchShadows: true,
    maxPointLights: 14, particleScale: 1.5, vegetationDensity: 1.2, drawDistance: 600, lodBias: 1.25, preferWebGPU: true,
  },
};

const KEY = 'juizo.preset';
export function savedPreset(): PresetName | null {
  try { const v = localStorage.getItem(KEY); return v && v in PRESETS ? (v as PresetName) : null; } catch { return null; }
}
export function savePreset(p: PresetName) { try { localStorage.setItem(KEY, p); } catch { /* sem storage */ } }
