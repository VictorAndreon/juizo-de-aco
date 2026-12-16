// A simulação: passo fixo de 60 Hz, determinística por seed, sem three.js. Roda no browser e no Node.
import { DT } from './constants.ts';
import type { SimEvent } from './events.ts';
import { neutralInput, type InputFrame } from './input.ts';
import { q4, qCopy, v3, vCopy, type Q4, type V3 } from './math.ts';
import { loadJolt, L_DEBRIS, PhysicsWorld, type JBody } from './physics/jolt.ts';
import { handSwordShape } from './knight/ragdoll.ts';
import { WEAPONS } from './data.ts';
import type { WeaponItem } from './knight/equipment.ts';
import { HitSystem } from './combat/hits.ts';
import { Rng } from './rng.ts';
import type { WorldDef } from './world/types.ts';
import { sandboxWorld } from './world/arenas.ts';
import { Knight } from './knight/knight.ts';
import { SimWeather } from './world/weather.ts';
import type JoltNS from 'jolt-physics/wasm-compat';
import { BattleRoyale, type BrOpts } from './br/br.ts';
import { PhysLod } from './knight/lod.ts';

const NEUTRAL = neutralInput();

export type SimMode = 'sandbox' | 'duel' | 'br';

export interface SimConfig {
  seed: number;
  mode: SimMode;
  world?: WorldDef;
  /** Quantidade de caixas soltas para teste de física (F0). */
  testProps?: number;
  /** Battle royale: opções da zona. */
  br?: BrOpts;
  /** LOD de física: ragdolls completos além dos obrigatórios (sem isso: todos têm ragdoll). */
  ragBudget?: number;
}

/** Objeto físico solto (caixa, destroço). */
export interface Prop {
  id: number; body: JBody; half: V3; kind: string;
  pos: V3; rot: Q4; prevPos: V3; prevRot: Q4;
  /** arma solta (kind 'weapon'): origem do corpo = referencial da mão */
  item?: WeaponItem;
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
  readonly knights: Knight[] = [];
  readonly charVsChar: JoltNS.CharacterVsCharacterCollisionSimple;
  readonly hits: HitSystem;
  readonly weather: SimWeather;
  /** Regras do battle royale (modo 'br'). */
  readonly br: BattleRoyale | null = null;
  readonly lod: PhysLod | null = null;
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
    this.charVsChar = new this.phys.J.CharacterVsCharacterCollisionSimple();
    this.hits = new HitSystem(this);
    this.weather = new SimWeather(this.world, this.rng.fork(77));
    for (const s of this.world.statics) if (!s.noCollide) this.phys.addStaticBox(s.pos, s.half, s.rot);
    if (this.world.terrain) this.phys.addHeightfield(this.world.terrain);
    for (const t of this.world.trees ?? []) {
      const hh = Math.round((t.kind === 2 ? 3 : 2.2) * t.s * 10) / 10, r = Math.round((t.kind === 2 ? 0.22 : 0.18) * t.s * 20) / 20;
      this.phys.addStaticCylinder({ x: t.x, y: t.y - 0.3, z: t.z }, hh, r);
    }
    this.phys.system.OptimizeBroadPhase();
    if (cfg.ragBudget !== undefined) this.lod = new PhysLod(cfg.ragBudget);
    if (cfg.mode === 'br') this.br = new BattleRoyale(this, cfg.br);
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

  // ganchos do cavaleiro (saque do battle royale)
  interact(k: Knight): boolean { return this.br?.interact(k) ?? false; }
  finishLoot(k: Knight) { this.br?.finishLoot(k); }
  cancelLoot(k: Knight) { this.br?.cancelLoot(k); }

  removeProp(id: number) {
    const i = this.props.findIndex((p) => p.id === id);
    if (i < 0) return;
    this.phys.removeBody(this.props[i].body);
    this.props.splice(i, 1);
  }

  /** Arma solta no mundo (desarme, morte). */
  dropItem(item: WeaponItem, pos: V3, rot: Q4, vel: V3): number {
    const J = this.phys.J;
    const wt = WEAPONS[item.type];
    const shape = handSwordShape(J, { bladeLength: wt.bladeLength, bladeWidth: wt.bladeWidth, gripLength: wt.gripLength, guardWidth: wt.guardWidth, mass: wt.mass }, false, false).Create().Get();
    const cs = new J.BodyCreationSettings(shape, new J.RVec3(pos.x, pos.y, pos.z), new J.Quat(rot.x, rot.y, rot.z, rot.w), J.EMotionType_Dynamic, L_DEBRIS);
    cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
    cs.mMassPropertiesOverride.mMass = wt.mass;
    cs.mFriction = 0.5; cs.mRestitution = 0.2;
    cs.mMotionQuality = J.EMotionQuality_LinearCast;
    cs.mLinearVelocity = new J.Vec3(vel.x, vel.y, vel.z);
    cs.mAngularVelocity = new J.Vec3(this.rng.range(-8, 8), this.rng.range(-4, 4), this.rng.range(-8, 8));
    const body = this.phys.bi.CreateBody(cs);
    J.destroy(cs);
    this.phys.bi.AddBody(body.GetID(), J.EActivation_Activate);
    const p: Prop = { id: this.nextId++, body, half: v3(0.02, 0.02, wt.bladeLength / 2), kind: 'weapon', item,
      pos: v3(pos.x, pos.y, pos.z), rot: q4(rot.x, rot.y, rot.z, rot.w), prevPos: v3(pos.x, pos.y, pos.z), prevRot: q4(rot.x, rot.y, rot.z, rot.w) };
    this.props.push(p);
    return p.id;
  }

  addKnight(spawn: V3, yaw: number, loadout: string, name: string): Knight {
    const k = new Knight(this, this.knights.length, spawn, yaw, loadout, name);
    this.knights.push(k);
    return k;
  }

  step(inputs: InputFrame[] = []) {
    this.events = [];
    if (this.recordInputs) this.inputLog.push(inputs.map((i) => ({ ...i })));
    for (let i = 0; i < this.knights.length; i++) this.knights[i].preStep(inputs[i] ?? NEUTRAL);
    this.phys.step(DT);
    for (const k of this.knights) k.postStep();
    this.hits.step();
    for (const p of this.props) {
      vCopy(p.prevPos, p.pos); qCopy(p.prevRot, p.rot);
      const bp = p.body.GetPosition(), br = p.body.GetRotation();
      p.pos.x = bp.GetX(); p.pos.y = bp.GetY(); p.pos.z = bp.GetZ();
      p.rot.x = br.GetX(); p.rot.y = br.GetY(); p.rot.z = br.GetZ(); p.rot.w = br.GetW();
    }
    this.weather.step(DT, (e) => this.emit(e));
    this.br?.step();
    this.lod?.update(this.knights, this.time);
    this.tick++;
    this.time += DT;
  }

  /** Hash do estado físico (para testes de determinismo). */
  stateHash(): number {
    let h = 2166136261;
    const mix = (v: number) => { const i = Math.round(v * 1e5) | 0; h ^= i; h = Math.imul(h, 16777619); };
    for (const p of this.props) { mix(p.pos.x); mix(p.pos.y); mix(p.pos.z); mix(p.rot.x); mix(p.rot.w); }
    for (const k of this.knights) {
      mix(k.pos.x); mix(k.pos.z); mix(k.yaw); mix(k.hp); mix(k.stamina);
      for (const p of k.body.pos) { mix(p.x); mix(p.y); mix(p.z); }
    }
    return h >>> 0;
  }

  neutralInputs(n: number): InputFrame[] { return Array.from({ length: n }, () => neutralInput()); }

  dispose() {
    for (const k of this.knights) k.dispose();
    this.phys.J.destroy(this.charVsChar);
    this.phys.dispose();
  }
}
