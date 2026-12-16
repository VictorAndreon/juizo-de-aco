// A simulação: passo fixo de 60 Hz, determinística por seed, sem three.js. Roda no browser e no Node.
import { DT } from './constants';
import type { SimEvent } from './events';
import { neutralInput, type InputFrame } from './input';
import { q4, qCopy, v3, vCopy, type Q4, type V3 } from './math';
import { loadJolt, L_DEBRIS, PhysicsWorld, type JBody } from './physics/jolt';
import { Rng } from './rng';
import type { WorldDef } from './world/types';
import { sandboxWorld } from './world/arenas';

export type SimMode = 'sandbox' | 'duel' | 'br';

export interface SimConfig {
  seed: number;
  mode: SimMode;
  world?: WorldDef;
  /** Quantidade de caixas soltas para teste de física (F0). */
  testProps?: number;
}

/** Objeto físico solto (caixa, destroço). */
export interface Prop {
  id: number; body: JBody; half: V3; kind: string;
  pos: V3; rot: Q4; prevPos: V3; prevRot: Q4;
}

export class Sim {
  readonly cfg: SimConfig;
  readonly rng: Rng;
  readonly phys: PhysicsWorld;
  readonly world: WorldDef;
  tick = 0;
  time = 0;
  readonly props: Prop[] = [];
  /** Eventos do último passo. O consumidor deve ler logo após step(). */
  events: SimEvent[] = [];
  /** Log de inputs por passo (para reproduzir bugs com seed + log). */
  readonly inputLog: InputFrame[][] = [];
  recordInputs = false;
  private nextId = 1;

  static async create(cfg: SimConfig): Promise<Sim> {
    await loadJolt();
    return new Sim(cfg);
  }

  private constructor(cfg: SimConfig) {
    this.cfg = cfg;
    this.rng = new Rng(cfg.seed);
    this.phys = new PhysicsWorld();
    this.world = cfg.world ?? sandboxWorld();
    for (const s of this.world.statics) if (!s.noCollide) this.phys.addStaticBox(s.pos, s.half, s.rot);
    this.phys.system.OptimizeBroadPhase();
    for (let i = 0; i < (cfg.testProps ?? 0); i++) {
      const r = this.rng;
      this.addProp(v3(r.range(-3, 3), 2 + i * 0.7, r.range(-3, 3)), v3(r.range(0.15, 0.4), r.range(0.15, 0.4), r.range(0.15, 0.4)));
    }
  }

  addProp(pos: V3, half: V3, kind = 'crate'): Prop {
    const J = this.phys.J;
    const ss = new J.BoxShapeSettings(new J.Vec3(half.x, half.y, half.z), 0.02);
    const shape = ss.Create().Get();
    const cs = new J.BodyCreationSettings(shape, new J.RVec3(pos.x, pos.y, pos.z), new J.Quat(0, 0, 0, 1), J.EMotionType_Dynamic, L_DEBRIS);
    cs.mFriction = 0.7;
    const body = this.phys.bi.CreateBody(cs);
    J.destroy(cs);
    this.phys.bi.AddBody(body.GetID(), J.EActivation_Activate);
    const p: Prop = { id: this.nextId++, body, half, kind, pos: v3(pos.x, pos.y, pos.z), rot: q4(), prevPos: v3(pos.x, pos.y, pos.z), prevRot: q4() };
    this.props.push(p);
    return p;
  }

  emit(e: SimEvent) { this.events.push(e); }

  step(inputs: InputFrame[] = []) {
    this.events = [];
    if (this.recordInputs) this.inputLog.push(inputs.map((i) => ({ ...i })));
    this.phys.step(DT);
    for (const p of this.props) {
      vCopy(p.prevPos, p.pos); qCopy(p.prevRot, p.rot);
      const bp = p.body.GetPosition(), br = p.body.GetRotation();
      p.pos.x = bp.GetX(); p.pos.y = bp.GetY(); p.pos.z = bp.GetZ();
      p.rot.x = br.GetX(); p.rot.y = br.GetY(); p.rot.z = br.GetZ(); p.rot.w = br.GetW();
    }
    this.tick++;
    this.time += DT;
  }

  /** Hash do estado físico (para testes de determinismo). */
  stateHash(): number {
    let h = 2166136261;
    const mix = (v: number) => { const i = Math.round(v * 1e5) | 0; h ^= i; h = Math.imul(h, 16777619); };
    for (const p of this.props) { mix(p.pos.x); mix(p.pos.y); mix(p.pos.z); mix(p.rot.x); mix(p.rot.w); }
    return h >>> 0;
  }

  neutralInputs(n: number): InputFrame[] { return Array.from({ length: n }, () => neutralInput()); }

  dispose() { this.phys.dispose(); }
}
