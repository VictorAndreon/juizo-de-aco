// Céu, luzes, névoa, mapa de ambiente e tochas. Clima interpolado entre entardecer cinzento e noite de chuva.
import * as THREE from 'three/webgpu';
import { uniform, positionWorld, normalize, mix, vec3, float, smoothstep, texture, vec2, time, max, color } from 'three/tsl';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import type { Gfx } from './gfx.ts';
import type { LightDef } from '../sim/world/types.ts';
import { tex } from './materials.ts';

export interface Weather {
  /** 0 = entardecer cinzento, 1 = noite de chuva. */
  night: number;
  rain: number;
  fogDensity: number;
  lightning: number;
}

const DUSK = { sky: 0x5d656e, horizon: 0x8a8682, fog: 0x4d5257, sun: 0xb7bcc4, sunI: 1.6, hemiSky: 0x6e7782, hemiGround: 0x2a241f, hemiI: 0.9 };
const NIGHT = { sky: 0x0a0d13, horizon: 0x161b24, fog: 0x0d1117, sun: 0x7b8db8, sunI: 0.28, hemiSky: 0x1c2433, hemiGround: 0x0b0a09, hemiI: 0.32 };

export class Environment {
  readonly weather: Weather = { night: 0, rain: 0, fogDensity: 0.018, lightning: 0 };
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly sky: THREE.Mesh;
  private uSky = { zenith: uniform(new THREE.Color()), horizon: uniform(new THREE.Color()), night: uniform(0), flash: uniform(0) };
  private torches: { def: LightDef; light: THREE.PointLight | null; flame: THREE.Sprite; seed: number }[] = [];
  private pool: THREE.PointLight[] = [];
  private csm: any = null;
  readonly fog: THREE.FogExp2;

  private gfx: Gfx;
  constructor(gfx: Gfx) {
    this.gfx = gfx;
    const scene = gfx.scene;
    this.fog = new THREE.FogExp2(DUSK.fog, 0.018);
    scene.fog = this.fog;
    this.hemi = new THREE.HemisphereLight(DUSK.hemiSky, DUSK.hemiGround, DUSK.hemiI);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(DUSK.sun, DUSK.sunI);
    this.sun.position.set(-40, 30, -25);
    this.sun.castShadow = true;
    scene.add(this.sun);
    scene.add(this.sun.target);

    // céu: gradiente + nuvens de ruído
    const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = normalize(positionWorld.sub(vec3(0, 0, 0)));
    const noiseTex = tex('noise_rgba');
    const cloudUV = dir.xz.div(max(dir.y, float(0.08))).mul(0.12).add(vec2(time.mul(0.004), time.mul(0.002)));
    const clouds = texture(noiseTex, cloudUV).r.mul(texture(noiseTex, cloudUV.mul(2.7)).r.mul(0.6).add(0.4));
    const h = smoothstep(-0.05, 0.45, dir.y);
    const base = mix(this.uSky.horizon, this.uSky.zenith, h);
    const cloudCol = mix(vec3(0.42, 0.43, 0.45), vec3(0.025, 0.03, 0.04), this.uSky.night);
    const withClouds = mix(base, cloudCol, smoothstep(0.35, 0.8, clouds).mul(0.75).mul(smoothstep(0.0, 0.2, dir.y)));
    skyMat.colorNode = withClouds.add(vec3(0.6, 0.65, 0.8).mul(this.uSky.flash).mul(clouds.add(0.3)));
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);
    this.applyShadowPreset();
    this.update(0, new THREE.Vector3());
  }

  applyShadowPreset() {
    const p = this.gfx.preset;
    const s = this.sun.shadow;
    s.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    s.bias = -0.0004;
    s.normalBias = 0.03;
    if (this.csm) { this.csm.dispose?.(); this.csm = null; (s as any).shadowNode = null; }
    if (p.shadowCascades > 1) {
      try {
        s.camera.near = 1; s.camera.far = 400;
        s.camera.left = -200; s.camera.right = 200; s.camera.top = 200; s.camera.bottom = -200;
        this.csm = new CSMShadowNode(this.sun, { cascades: p.shadowCascades, maxFar: p.shadowFar, mode: 'practical', lightMargin: 60 } as any);
        (s as any).shadowNode = this.csm;
      } catch (e) {
        console.warn('[env] CSM falhou, usando sombra simples', e);
        this.csm = null;
      }
    }
    if (!this.csm) {
      const r = p.shadowFar * 0.5;
      s.camera.left = -r; s.camera.right = r; s.camera.top = r; s.camera.bottom = -r;
      s.camera.near = 1; s.camera.far = 200;
      s.camera.updateProjectionMatrix();
    }
    (s as any).needsUpdate = true;
  }

  /** Gera o mapa de ambiente (reflexo do metal) a partir de uma cena simples com céu e brilhos de fogo. */
  bakeEnvMap() {
    const envScene = new THREE.Scene();
    const n = this.weather.night;
    const top = new THREE.Color(DUSK.sky).lerp(new THREE.Color(NIGHT.sky), n);
    const hor = new THREE.Color(DUSK.horizon).lerp(new THREE.Color(NIGHT.horizon), n);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    const d = normalize(positionWorld);
    m.colorNode = mix(mix(color(0x15110e), color(hor), smoothstep(-0.3, 0.02, d.y)), color(top), smoothstep(0.0, 0.6, d.y));
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m));
    // brilhos quentes de fogo ao redor (o metal precisa refletir o fogo)
    const warm = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(1.0, 0.45, 0.12).multiplyScalar(2 + n * 6) });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.6 + (i % 2) * 0.4, 8, 6), warm);
      b.position.set(Math.cos(a) * 8, -0.5 + (i % 3) * 0.8, Math.sin(a) * 8);
      envScene.add(b);
    }
    const pmrem = new THREE.PMREMGenerator(this.gfx.renderer);
    const rt = pmrem.fromScene(envScene, 0.02);
    this.gfx.scene.environment = rt.texture;
    this.gfx.scene.environmentIntensity = 0.7 - n * 0.35;
    pmrem.dispose();
  }

  setLights(defs: LightDef[]) {
    for (const t of this.torches) this.gfx.scene.remove(t.flame);
    this.torches = [];
    const flameTex = tex('spark', false, false);
    defs.forEach((def, i) => {
      const mat = new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(1.0, 0.55, 0.2), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const flame = new THREE.Sprite(mat);
      flame.position.set(def.pos.x, def.pos.y, def.pos.z);
      flame.scale.setScalar(def.kind === 'brazier' ? 0.9 : 0.45);
      this.gfx.scene.add(flame);
      this.torches.push({ def, light: null, flame, seed: i * 1.37 });
    });
  }

  /** Atualiza clima, céu, sombra, tochas (as mais próximas da câmera ganham luz real). */
  update(t: number, camPos: THREE.Vector3) {
    const w = this.weather, n = w.night;
    const lerpC = (a: number, b: number) => new THREE.Color(a).lerp(new THREE.Color(b), n);
    this.uSky.zenith.value.copy(lerpC(DUSK.sky, NIGHT.sky));
    this.uSky.horizon.value.copy(lerpC(DUSK.horizon, NIGHT.horizon));
    this.uSky.night.value = n;
    this.uSky.flash.value = w.lightning;
    this.fog.color.copy(lerpC(DUSK.fog, NIGHT.fog)).lerp(new THREE.Color(0x8890a8), w.lightning * 0.5);
    this.fog.density = w.fogDensity * (1 + w.rain * 0.4);
    this.hemi.color.copy(lerpC(DUSK.hemiSky, NIGHT.hemiSky));
    this.hemi.groundColor.copy(lerpC(DUSK.hemiGround, NIGHT.hemiGround));
    this.hemi.intensity = DUSK.hemiI + (NIGHT.hemiI - DUSK.hemiI) * n + w.lightning * 3;
    this.sun.color.copy(lerpC(DUSK.sun, NIGHT.sun));
    this.sun.intensity = DUSK.sunI + (NIGHT.sunI - DUSK.sunI) * n + w.lightning * 6;
    // sol acompanha a câmera (sombra simples)
    const off = new THREE.Vector3(-40, 34, -25);
    this.sun.target.position.copy(camPos);
    this.sun.position.copy(camPos).add(off);
    this.sky.position.copy(camPos);

    // tochas: escolhe as mais próximas para luzes reais
    const maxL = this.gfx.preset.maxPointLights;
    const sorted = this.torches.map((tt) => ({ tt, d: camPos.distanceToSquared(tt.flame.position) })).sort((a, b) => a.d - b.d);
    while (this.pool.length < maxL) {
      const l = new THREE.PointLight(0xff8a3a, 0, 12, 2);
      l.castShadow = false;
      this.gfx.scene.add(l);
      this.pool.push(l);
    }
    for (const l of this.pool) l.intensity = 0;
    sorted.forEach(({ tt }, i) => {
      const flick = 0.78 + 0.22 * (Math.sin(t * 13 + tt.seed * 7) * 0.5 + Math.sin(t * 7.3 + tt.seed) * 0.3 + Math.sin(t * 23 + tt.seed * 3) * 0.2);
      tt.flame.scale.setScalar((tt.def.kind === 'brazier' ? 0.9 : 0.45) * (0.85 + flick * 0.3));
      if (i < maxL) {
        const l = this.pool[i];
        l.position.set(tt.def.pos.x, tt.def.pos.y + 0.15, tt.def.pos.z);
        l.color.setHex(tt.def.color);
        l.distance = tt.def.range;
        l.intensity = tt.def.intensity * flick * (0.6 + n * 0.6);
        l.castShadow = this.gfx.preset.torchShadows && i < 2;
      }
    });
  }
}

