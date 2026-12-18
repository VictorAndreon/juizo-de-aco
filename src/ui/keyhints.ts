// Painel de teclas à direita: mostra só o que dá para fazer agora (agarrado, segurando, contra-golpe, caído para
// executar, saque, combate perto, andando). Só lê o estado da sim.
import type { Knight } from '../sim/knight/knight.ts';
import { findExecVictim } from '../sim/combat/execution.ts';
import type { InteractHint } from '../sim/br/br.ts';
import type { ThreatView } from './hud.ts';
import { WEAPONS } from '../sim/data.ts';

interface Row { k: string; t: string; hot?: boolean; /** apagada: existe, mas não serve agora */ off?: boolean }
const MAX_ROWS = 6;

export interface HintCtx {
  me: Knight | null;
  /** alvo travado (ou o inimigo mais perto), se houver */
  foe: Knight | null;
  threat: ThreatView | null;
  loot: InteractHint | null;
  guardDir: boolean;
  locked: boolean;
  /** câmera livre: mostra o recuo com corte e o travar como modo duelo */
  freeCam?: boolean;
  /** cavalo livre ao alcance de E */
  horseNear?: boolean;
  /** montado: andamento e fôlego do cavalo (0..100); slow = devagar o bastante para desmontar */
  ride?: { gallop: boolean; stamina: number; slow: boolean } | null;
}

/** Lista de linhas pela prioridade da situação (exportada para teste). Quem tem bandagem sempre vê o B. */
export function keyRows(c: HintCtx): Row[] {
  const rows = situationRows(c);
  const me = c.me;
  if (!me || me.dead || me.eq.bandages <= 0 || me.state !== 'stand' || me.mount >= 0) return rows;
  const act = me.combat.act;
  if (act === 'held' || act === 'hold' || act === 'exec' || act === 'loot' || act === 'bandage') return rows;
  const n = me.eq.bandages, i = rows.findIndex((r) => r.k === 'B');
  if (i >= 0) rows.splice(i, 1);
  const bleeding = me.bleed > 0.05;
  const fd = c.foe && !c.foe.dead ? me.distanceTo(c.foe) : Infinity;
  const row: Row = bleeding
    ? { k: 'B', t: `enfaixar: estanca o sangue (${n})`, hot: me.bleed > 1 && fd >= 5 }
    : { k: 'B', t: `bandagem (${n}): use sangrando`, off: true };
  // sangrando, entra logo depois das quentes; senão fica no fim, apagada (cabe sempre)
  if (bleeding) { const h = rows.findIndex((r) => !r.hot); rows.splice(h < 0 ? rows.length : h, 0, row); }
  else rows.push(row);
  while (rows.length > MAX_ROWS) { let j = rows.length - 1; if (rows[j] === row) j--; rows.splice(j, 1); }
  return rows;
}

function situationRows(c: HintCtx): Row[] {
  const me = c.me;
  if (!me || me.dead) return [];
  const cb = me.combat;
  const rows: Row[] = [];
  const add = (k: string, t: string, hot = false) => { if (!rows.some((r) => r.k === k)) rows.push({ k, t, hot }); };
  const armed = !!me.eq.weapon;
  const head = me.eq.weapon ? WEAPONS[me.eq.weapon.type].head : undefined;

  if (cb.act === 'held') { add('Tudo', 'aperte para se soltar', true); return rows; }
  if (cb.act === 'hold') {
    add('Esq', 'derrubar'); add('Dir', 'desarmar'); add('R', 'pomo no rosto'); add('Q', 'empurrar');
    if (findExecVictim(me)) add('E', 'executar', true);
    return rows;
  }
  if (cb.act === 'exec') return rows;
  if (cb.act === 'loot' || cb.act === 'bandage') { add('Q', cb.act === 'loot' ? 'parar de revistar' : 'parar de enfaixar'); return rows; }
  if (me.state !== 'stand' && me.state !== 'roll') return rows; // caído: nada a apertar

  // o momento: contra-golpe, execução, golpe vindo
  if (cb.riposte > 0 && armed) add('Esq / R', 'contra-golpe', true);
  if (findExecVictim(me)) add('E', 'executar', true);
  if (c.threat) {
    if (c.threat.grab) add('Esq', 'golpe vence o agarrão', true);
    else add('Dir', 'aparar no tempo', true);
  }
  if (me.state === 'roll' || cb.rollT > 0) { if (armed) add('Esq / R', 'golpe saindo do rolamento', true); }
  const combo = (cb.act === 'cut' || cb.act === 'thrust' || cb.act === 'mord') && cb.phase === 'recover';
  if (combo && armed) {
    // o próximo golpe fecha o combo da arma de haste
    const fin = head === 'axe' ? cb.chain % 3 === 1 : head === 'mace' ? cb.chain % 2 === 0 : head === 'spear' ? cb.chain % 3 === 1 : false;
    if (fin) add('Esq', head === 'axe' ? 'machadada de cima' : head === 'mace' ? 'pancada de cima' : 'estocada longa', true);
    else add('Esq', 'encadear');
    add('Q', 'chute');
  }

  const fd = c.foe && !c.foe.dead ? me.distanceTo(c.foe) : Infinity;
  if (me.mount >= 0 && c.ride) {
    // montado: golpe com a força do galope, guiar, galopar, empinar, desmontar
    const r = c.ride;
    if (armed) add('Esq', r.gallop ? 'golpe a galope (mais forte)' : head === 'spear' ? 'estocar do cavalo' : 'golpe montado', r.gallop && fd < 8);
    if (fd < 5) add('Dir', 'guarda');
    add('Shift', r.stamina < 15 ? 'cavalo sem fôlego' : 'galopar (atropela)', r.gallop && fd < 12);
    add('Espaço', 'empinar e pisotear', fd < 3);
    add('E', r.slow ? 'desmontar' : 'desmontar (pare antes)');
    if (fd < 25 && !c.locked) add('Tab', 'travar no alvo');
    rows.sort((a, b) => Number(!!b.hot) - Number(!!a.hot));
    return rows.slice(0, MAX_ROWS);
  }
  if (c.horseNear && fd >= 3) add('E', 'montar no cavalo', fd > 12);
  if (head === 'bow') {
    // arco: segurar puxa a corda, soltar atira; perto demais, a adaga
    const n = me.eq.arrows;
    if (cb.act === 'draw' && cb.phase === 'wind') {
      add('Soltar Esq', cb.draw >= 0.95 ? 'atirar (tensão máxima)' : 'atirar', cb.draw >= 0.95);
      add('Dir', 'desistir do tiro');
    } else if (n > 0) add('Esq', `segurar: tensionar (${n} flechas)`, fd < 30 && fd > 4);
    else add('Esq', 'sem flechas: pancada com o arco');
    if (me.eq.dagger) add('3', 'sacar a adaga', fd < 3.5);
    if (fd < 5) add('Dir', 'guarda');
    if (fd < 30 && !c.locked) add('Tab', 'travar no alvo');
    if (c.loot) add('E', c.loot.label, c.loot.useful);
    add('Shift', 'correr');
    add('Espaço', 'rolar');
    rows.sort((a, b) => Number(!!b.hot) - Number(!!a.hot));
    return rows.slice(0, MAX_ROWS);
  }
  if (fd < 5) {
    if (armed) {
      if (head === 'spear') { add('Esq', 'estocar (3ª seguida vai longe)'); add('R', 'varrer com a ponta'); }
      else {
        add('Esq', head === 'axe' ? 'machadada (A/D o lado)' : head === 'mace' ? 'pancada (amassa a placa)' : c.guardDir && c.locked ? 'cortar do lado da guarda' : 'cortar (A/D escolhe o lado)');
      }
      if (me.anim.sprint || fd > 2.4) add('Shift+Esq', 'investida');
      if (head !== 'spear') add('R', head ? 'estocada curta' : 'estocada');
      if (c.freeCam && !c.locked) add('S+Esq', 'recuo com corte');
    }
    if (c.guardDir && c.locked) add('Mouse', 'puxe ↑ ← → para pôr a guarda');
    else add('Dir', 'guarda');
    if (c.foe!.combat.guard && fd < 2.6) add('Q', 'chute quebra a guarda');
    if (fd < 1.8) add('C', 'agarrar');
    if (!c.locked) add('Tab', c.freeCam ? 'travar (modo duelo)' : 'travar no alvo');
    else if (!c.guardDir) add('Mouse', '↑ ↓ altura · puxão ← → troca');
  } else {
    if (c.loot) add('E', c.loot.label, c.loot.useful);
    if (fd < 25 && !c.locked) add('Tab', 'travar no alvo');
    else if (c.locked && !c.guardDir) add('Mouse', '↑ ↓ altura · puxão ← → troca');
    else if (c.freeCam) add('Tab', 'câmera atrás de você');
    add('Shift', 'correr');
    add('Espaço', 'rolar');
    if (c.freeCam && !c.locked) add('Alt', 'olhar em volta');
    if (armed && !head) add('F', cb.grip === 'normal' ? 'meia-espada' : cb.grip === 'half' ? 'mordschlag' : 'empunhadura normal');
    if (c.freeCam && !c.locked) add('V', 'trocar ombro');
  }
  if (c.loot && fd < 5) add('E', c.loot.label);
  // as quentes primeiro
  rows.sort((a, b) => Number(!!b.hot) - Number(!!a.hot));
  return rows.slice(0, MAX_ROWS);
}

export class KeyHints {
  readonly root: HTMLDivElement;
  private key = '';
  private t = 0;
  enabled = true;

  constructor() {
    const r = document.createElement('div');
    r.id = 'keyhints';
    r.className = 'hidden';
    document.getElementById('ui')!.appendChild(r);
    this.root = r;
  }

  hide() { this.key = ''; this.t = 0; this.root.classList.add('hidden'); this.root.innerHTML = ''; }

  /** Chame todo quadro; o DOM só muda quando a lista muda (e no máximo 10 vezes por segundo). */
  update(dt: number, ctx: HintCtx | null) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.1;
    const rows = this.enabled && ctx ? keyRows(ctx) : [];
    const key = rows.map((r) => `${r.k}|${r.t}|${r.hot ? 1 : r.off ? 2 : 0}`).join(';');
    if (key === this.key) return;
    this.key = key;
    this.root.classList.toggle('hidden', !rows.length);
    this.root.innerHTML = rows.map((r) => `<div class="kh${r.hot ? ' hot' : r.off ? ' off' : ''}"><span>${esc(r.t)}</span><b class="keys">${keyHtml(r.k)}</b></div>`).join('');
  }
}

/** Ícone de mouse com o botão aceso (esquerdo, direito ou só o corpo). */
export function mouseIcon(btn: 'l' | 'r' | 'm'): string {
  const on = (b: string) => (btn === b ? ' class="on"' : '');
  return `<svg class="mouse" viewBox="0 0 20 28" aria-label="${btn === 'l' ? 'botão esquerdo' : btn === 'r' ? 'botão direito' : 'mouse'}">`
    + `<path${on('l')} d="M9.3 1.2C4.8 1.6 2 4.6 2 9v2.2h7.3z"/><path${on('r')} d="M10.7 1.2c4.5.4 7.3 3.4 7.3 7.8v2.2h-7.3z"/>`
    + `<path class="body" d="M2 12.6h16V19c0 4.6-3.6 7.8-8 7.8S2 23.6 2 19z"/></svg>`;
}

/** Tecla do painel em HTML: 'Esq' e 'Dir' viram o mouse; 'A / B' e 'A+B' viram teclas separadas. */
export function keyHtml(k: string): string {
  const one = (t: string) => (t === 'Esq' ? mouseIcon('l') : t === 'Dir' ? mouseIcon('r') : t === 'Mouse' ? mouseIcon('m') : `<kbd>${esc(t)}</kbd>`);
  return k.split(' / ').map((alt) => alt.split('+').map(one).join('<i>+</i>')).join('<i>/</i>');
}

function esc(s: string) { return s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;')); }
