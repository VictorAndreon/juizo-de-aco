// Torneio na UI: a faixa de apresentação do campeão no começo de cada luta e a escada do menu.
import { CHAMPIONS, TOURNEY_CHANCES, championDiff, type Champion, type TourneyState } from '../game/tourney.ts';
import { LOADOUT_INFO } from '../game/match.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Faixa no começo da luta: "Luta 3 de 7", nome, armadura, uma linha sobre ele. */
export class TourneyBanner {
  readonly el: HTMLDivElement;
  private t = -1;

  constructor() {
    const r = document.createElement('div');
    r.id = 'tourney-intro';
    r.className = 'hidden';
    document.getElementById('ui')!.appendChild(r);
    this.el = r;
  }

  show(c: Champion, stage: number, chances: number) {
    const lo = LOADOUT_INFO[c.loadout]?.name ?? c.loadout;
    const left = chances < TOURNEY_CHANCES ? ` · ${chances === 0 ? 'última chance' : `${chances} chance${chances > 1 ? 's' : ''}`}` : '';
    this.el.innerHTML = `
      <div class="ti-n">${c.boss ? 'Luta final' : `Luta ${stage + 1} de ${CHAMPIONS.length}`}${left}</div>
      <div class="ti-name">${esc(c.name)}</div>
      ${c.boss ? '' : `<div class="ti-title">${esc(c.title)}</div>`}
      <div class="ti-gear">${esc(lo)} · ${esc(championDiff(c).name)}</div>
      <div class="ti-line">${esc(c.intro)}</div>`;
    this.el.classList.toggle('boss', !!c.boss);
    this.el.classList.remove('hidden', 'out');
    this.t = 0;
  }

  hide() { this.el.classList.add('hidden'); this.t = -1; }

  update(dt: number) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t > 4.2) this.el.classList.add('out');
    if (this.t > 5.2) this.hide();
  }
}

/** A escada do menu (quem já caiu, quem é o próximo). */
export function ladderHtml(s: TourneyState | null, best: number): string {
  const stage = s && !s.over ? s.stage : -1;
  return CHAMPIONS.map((c, i) => {
    const cls = s && (i < s.stage || s.won) ? 'beaten' : i === stage ? 'next' : i < best ? 'seen' : '';
    const lo = LOADOUT_INFO[c.loadout]?.name ?? c.loadout;
    return `<li class="${cls}${c.boss ? ' boss' : ''}"><b>${esc(c.name)}</b><span>${c.boss ? '' : esc(c.title) + ' · '}${esc(lo)} · ${esc(championDiff(c).name)}</span></li>`;
  }).join('');
}
