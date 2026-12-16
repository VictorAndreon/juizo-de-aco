// Uma partida: a sim, os cavaleiros, quem dirige cada um (jogador, bot de duelo, boneco) e o resultado.
// Não desenha nada: main.ts lê o estado e os eventos.
import { Sim } from '../sim/sim.ts';
import { neutralInput, type InputFrame } from '../sim/input.ts';
import { courtyardWorld, sandboxWorld } from '../sim/world/arenas.ts';
import { valleyWorld } from '../sim/world/valley.ts';
import { LOADOUTS } from '../sim/data.ts';
import { DuelBot, type Difficulty } from '../sim/ai/duelist.ts';
import { dummyInput, type DummyMode } from '../sim/ai/dummy.ts';
import type { Knight } from '../sim/knight/knight.ts';
import type { SimEvent } from '../sim/events.ts';
import type { WorldDef } from '../sim/world/types.ts';
import { heightAt } from '../sim/world/terrain.ts';

export type MatchMode = 'duel' | 'sandbox' | 'menu' | 'bench' | 'lineup' | 'explore';

export interface MatchCfg {
  mode: MatchMode;
  seed: number;
  loadout: string;
  foe: string;
  foe2?: string | null;
  difficulty: Difficulty;
  /** sandbox: comportamento do boneco ('bot' = IA de duelo) */
  ai: DummyMode | 'bot';
  /** cavaleiros colados (prints de impacto/execução, demos) */
  near?: boolean;
  testProps?: number;
  /** mapa (o padrão vem do modo): bench no pátio mede a cena do duelo */
  map?: 'courtyard' | 'sandbox' | 'valley';
  /** nome do adversário (a revanche mantém o mesmo) */
  foeName?: string;
}

export interface KnightStats { hits: number; damage: number; gaps: number; parries: number; blocks: number; severs: number; taken: number }
export interface MatchResult { winner: number; loser: number; cause: string; region: string; at: number }

/** Nome legível de cada conjunto (menu, HUD). */
export const LOADOUT_INFO: Record<string, { name: string; desc: string }> = {
  duelist: { name: 'Duelista', desc: 'bacinete de visor, couraça, espada longa' },
  fullplate: { name: 'Placa completa', desc: 'elmo fechado, couraça gótica, espada longa fina' },
  mail: { name: 'Cota de malha', desc: 'capelo e loriga, espada de armas' },
  brute: { name: 'Bruto', desc: 'chapéu de ferro, brigantina, montante' },
  gambeson: { name: 'Gibão', desc: 'só o gibão acolchoado e a adaga' },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['escudeiro', 'cavaleiro', 'campeao', 'carrasco'];

const BOT_NAMES = ['Sir Aldric', 'Dom Ermengol', 'Sir Godric', 'Dom Vasco', 'Sir Ulfric', 'Dom Rodrigo', 'Sir Bertrand', 'Dom Fernão'];

export class Match {
  readonly cfg: MatchCfg;
  readonly sim: Sim;
  player: Knight | null = null;
  /** IA por cavaleiro (null = jogador ou boneco) */
  readonly bots: (DuelBot | null)[] = [];
  readonly inputs: InputFrame[] = [];
  lockTarget = -1;
  simT = 0;
  /** eventos acumulados desde o último quadro desenhado */
  readonly pending: SimEvent[] = [];
  readonly stats: KnightStats[] = [];
  result: MatchResult | null = null;

  private constructor(cfg: MatchCfg, sim: Sim) {
    this.cfg = cfg;
    this.sim = sim;
  }

  static worldFor(mode: MatchMode, map?: MatchCfg['map'], seed = 1): WorldDef {
    if (map) return map === 'courtyard' ? courtyardWorld() : map === 'valley' ? valleyWorld(seed) : sandboxWorld();
    if (mode === 'explore') return valleyWorld(seed);
    return mode === 'duel' || mode === 'menu' ? courtyardWorld() : sandboxWorld();
  }

  static async create(cfg: MatchCfg): Promise<Match> {
    const world = Match.worldFor(cfg.mode, cfg.map, cfg.seed);
    const testProps = cfg.testProps ?? (cfg.mode === 'bench' ? 30 : cfg.mode === 'sandbox' && !cfg.near ? 8 : 0);
    const sim = await Sim.create({ seed: cfg.seed, mode: cfg.mode === 'duel' || cfg.mode === 'menu' ? 'duel' : 'sandbox', world, testProps });
    const m = new Match(cfg, sim);
    m.spawn();
    return m;
  }

  private spawn() {
    const { cfg, sim } = this;
    const sp = sim.world.duelSpawns ?? sim.world.spawns;
    const lo = (n: string) => (n in LOADOUTS ? n : 'duelist');
    const botName = cfg.foeName ?? BOT_NAMES[(cfg.seed * 7 + 3) % BOT_NAMES.length];
    if (cfg.mode === 'lineup') {
      const names = Object.keys(LOADOUTS);
      names.forEach((n, i) => sim.addKnight({ x: (i - (names.length - 1) / 2) * 1.25, y: 0, z: 0 }, 0, n, n));
      this.player = sim.knights[0];
    } else if (cfg.mode === 'bench') {
      const names = Object.keys(LOADOUTS);
      // no vale, os 16 ficam na praça da vila (o caminho da câmera passa por ali)
      const c = sim.world.name === 'valley' ? { x: 200, z: -40 } : { x: 0, z: 0 };
      const t = sim.world.terrain;
      for (let i = 0; i < 16; i++) {
        const x = c.x + (i % 4) * 3 - 4.5, z = c.z + Math.floor(i / 4) * 3 - 4.5;
        sim.addKnight({ x, y: t ? heightAt(t, x, z) + 0.1 : 0, z }, (i * 0.7) % 6.28, names[i % names.length], `K${i}`);
      }
      this.player = sim.knights[0];
    } else if (cfg.mode === 'explore') {
      // vale vazio para olhar: um cavaleiro parado no pátio do castelo como escala
      const s0 = sp[0];
      this.player = sim.addKnight(s0.pos, s0.yaw, lo(cfg.loadout), 'Você');
    } else if (cfg.mode === 'menu') {
      // dois bots duelando ao fundo do menu
      const a = sim.addKnight(sp[0].pos, sp[0].yaw, lo(cfg.loadout), BOT_NAMES[cfg.seed % BOT_NAMES.length]);
      const b = sim.addKnight(sp[1].pos, sp[1].yaw, lo(cfg.foe), botName);
      this.bots[a.id] = new DuelBot(a, 'campeao', cfg.seed * 2 + 1);
      this.bots[b.id] = new DuelBot(b, 'campeao', cfg.seed * 2 + 2);
    } else {
      const near = !!cfg.near;
      const oy = near ? (sp[0].pos.y + sp[1].pos.y) / 2 : 0;
      const nc = near ? { x: (sp[0].pos.x + sp[1].pos.x) / 2, z: (sp[0].pos.z + sp[1].pos.z) / 2 } : { x: 0, z: 0 };
      this.player = sim.addKnight(near ? { x: nc.x, y: oy, z: nc.z - 0.8 } : sp[0].pos, near ? 0 : sp[0].yaw, lo(cfg.loadout), 'Você');
      const foe = sim.addKnight(near ? { x: nc.x, y: oy, z: nc.z + 0.85 } : sp[1].pos, near ? Math.PI : sp[1].yaw, lo(cfg.foe), cfg.mode === 'duel' ? botName : 'Boneco');
      if (cfg.mode === 'duel' || cfg.ai === 'bot') this.bots[foe.id] = new DuelBot(foe, cfg.difficulty, cfg.seed * 2 + 2);
      if (cfg.foe2) sim.addKnight({ x: 2.2, y: 0, z: 1.2 }, -2.2, lo(cfg.foe2), 'Boneco 2');
    }
    for (const k of sim.knights) {
      this.inputs[k.id] = neutralInput(k.yaw);
      this.stats[k.id] = { hits: 0, damage: 0, gaps: 0, parries: 0, blocks: 0, severs: 0, taken: 0 };
      this.bots[k.id] ??= null;
    }
  }

  /** O jogador passa a ser dirigido por um bot (vídeos, prints, modo demonstração). */
  autopilot(diff: Difficulty = 'campeao') {
    const p = this.player;
    if (p && !this.bots[p.id]) this.bots[p.id] = new DuelBot(p, diff, this.cfg.seed * 2 + 1);
  }
  get autopiloted() { return !!(this.player && this.bots[this.player.id]); }

  /** O adversário do jogador no duelo (ou o primeiro outro cavaleiro). */
  get foe(): Knight | null {
    const p = this.player;
    return this.sim.knights.find((k) => k !== p) ?? null;
  }

  /** Um passo da sim. playerFrame = entrada do jogador já amostrada (ou null). */
  step(playerFrame: InputFrame | null, override?: (m: Match) => void) {
    const { sim } = this;
    if (this.player && playerFrame) this.inputs[this.player.id] = playerFrame;
    for (const k of sim.knights) {
      const bot = this.bots[k.id];
      if (bot) {
        const target = this.targetFor(k);
        bot.think(target, this.inputs[k.id]);
      } else if (k !== this.player && this.cfg.mode === 'sandbox') {
        dummyInput(this.cfg.ai as DummyMode, k, this.player, sim.tick, this.inputs[k.id]);
      }
    }
    override?.(this);
    sim.step(this.inputs);
    this.simT += 1 / 60;
    for (const e of sim.events) { this.pending.push(e); this.tally(e); }
    if (!this.result && (this.cfg.mode === 'duel' || this.cfg.mode === 'menu')) {
      const alive = sim.knights.filter((k) => !k.dead);
      if (alive.length <= 1 && sim.knights.length >= 2) {
        const loser = sim.knights.find((k) => k.dead)!;
        const winner = alive[0]?.id ?? -1;
        this.result = { winner, loser: loser.id, cause: this.deathCause, region: this.deathRegion, at: this.simT };
      }
    }
  }

  private deathCause = '';
  private deathRegion = '';

  private targetFor(k: Knight): Knight | null {
    let best: Knight | null = null, bd = 1e9;
    for (const o of this.sim.knights) {
      if (o === k || o.dead) continue;
      const d = k.distanceTo(o);
      if (d < bd) { bd = d; best = o; }
    }
    return best ?? this.sim.knights.find((o) => o !== k) ?? null;
  }

  private tally(e: SimEvent) {
    const s = this.stats;
    if (e.type === 'hit' && e.damage > 1) { s[e.attacker].hits++; s[e.attacker].damage += e.damage; s[e.victim].taken += e.damage; if (e.gap) s[e.attacker].gaps++; }
    else if (e.type === 'parry') s[e.knight].parries++;
    else if (e.type === 'clash' && !e.parry && e.blocker >= 0) s[e.blocker].blocks++;
    else if (e.type === 'sever' && e.attacker >= 0 && s[e.attacker]) s[e.attacker].severs++;
    else if (e.type === 'death' && !this.deathCause) { this.deathCause = e.cause; this.deathRegion = e.region; }
  }

  dispose() { this.sim.dispose(); }
}

/** Frase da causa da morte (tela de fim). */
export function deathText(cause: string, region: string): string {
  if (cause === 'decap') return 'decapitado';
  if (cause === 'execution') return 'executado no chão';
  if (cause === 'bleed') return 'sangrou até a morte';
  const where: Record<string, string> = {
    head: 'na cabeça', neck: 'na garganta', torso: 'no peito', groin: 'na virilha', armR: 'no braço', armL: 'no braço',
    forearmR: 'no antebraço', forearmL: 'no antebraço', handR: 'na mão', handL: 'na mão', thighR: 'na coxa', thighL: 'na coxa',
    shinR: 'na perna', shinL: 'na perna', footR: 'no pé', footL: 'no pé',
  };
  const how: Record<string, string> = { thrust: 'estocada', cut: 'corte', blunt: 'pancada', kick: 'chute' };
  return `${how[cause] ?? cause} ${where[region] ?? ''}`.trim();
}
