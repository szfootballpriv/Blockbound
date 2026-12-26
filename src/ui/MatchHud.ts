import type { MatchView, Side } from '../pvp/PvpSession';
import { COUNTDOWN_TICKS } from '../pvp/match';

/**
 * What a match adds to the screen: both fighters' health and the score along
 * the top, the count before a round, and how each round ended.
 */
export class MatchHud {
  readonly root: HTMLDivElement;
  private sides: { fill: HTMLElement; lag: HTMLElement; gold: HTMLElement; num: HTMLElement; name: HTMLElement; pips: HTMLElement; shown: number }[];
  private score: HTMLElement;
  private clock: HTMLElement;
  private more: HTMLElement;
  /** Training: the words said last, until when they are shown, and since when it has been going on. */
  private words = 0;
  private wordUntil = 0;
  private since = 0;
  private big: HTMLElement;
  private sub: HTMLElement;
  private last = '';
  private fightUntil = 0;
  private phase = '';
  private teams: { root: HTMLElement; rows: { row: HTMLElement; name: HTMLElement; num: HTMLElement; fill: HTMLElement; gold: HTMLElement }[] }[];

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'match-hud hidden';
    this.root.dataset.testid = 'match-hud';
    const side = (k: string) => `<div class="side ${k}" data-testid="match-${k}">
        <div class="who"><span class="name"></span><span class="num"></span></div>
        <div class="health"><i class="lag"></i><i class="fill"></i><i class="gold"></i></div>
        <div class="team"></div>
        <div class="pips"></div>
      </div>`;
    this.root.innerHTML = `<div class="top">${side('you')}<div class="mid"><div class="score" data-testid="match-score"></div><div class="clock"></div><div class="more" data-testid="match-more"></div></div>${side('bot')}</div>
      <div class="call" data-testid="match-call"><div class="big"></div><div class="sub"></div></div>`;
    parent.appendChild(this.root);
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    this.sides = ['you', 'bot'].map((k) => ({ fill: q(`.${k} .fill`), lag: q(`.${k} .lag`), gold: q(`.${k} .gold`), num: q(`.${k} .num`), name: q(`.${k} .name`), pips: q(`.${k} .pips`), shown: 20 }));
    this.teams = ['you', 'bot'].map((k) => ({ root: q(`.${k} .team`), rows: [] }));
    this.score = q('.score');
    this.clock = q('.clock');
    this.more = q('.more');
    this.big = q('.big');
    this.sub = q('.sub');
  }

  /** Shown anew it starts afresh. Online this is asked for with every word from the server, four times a second: then nothing changes. */
  setVisible(v: boolean): void {
    if (v !== this.root.classList.contains('hidden')) return;
    this.root.classList.toggle('hidden', !v);
    if (v) { this.last = this.phase = ''; this.fightUntil = this.wordUntil = this.words = this.since = 0; this.text(this.more, ''); }
  }

  /** `you`: the player's id; `watching`: neither fighter is. */
  update(v: MatchView, now: number, you = 'local', watching = false): void {
    const s = v.state;
    if (s.phase !== this.phase) { if (this.phase === 'countdown' && s.phase === 'fight') this.fightUntil = now + 900; this.phase = s.phase; }
    this.side(0, v.you, v.rounds);
    this.side(1, v.bot, v.rounds);
    this.team(0, v.mates ?? []);
    this.team(1, v.foes ?? []);
    if (v.drill) { this.training(v.drill, now); return; }
    this.text(this.score, `${v.you.score} - ${v.bot.score}`);
    const left = s.phase === 'fight' && s.ticks !== null ? Math.ceil(s.ticks / 20) : null;
    this.text(this.clock, left === null ? `Round ${s.round}` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    this.clock.classList.toggle('late', left !== null && left <= 20);
    // The call across the middle.
    let big = '', sub = '', kind = '';
    if (s.phase === 'countdown') { big = String(Math.ceil((s.ticks ?? COUNTDOWN_TICKS) / 20)); sub = `Round ${s.round} - first to ${v.rounds}`; kind = 'count'; if (watching) sub = `${v.you.name} against ${v.bot.name}`; }
    else if (s.phase === 'fight' && now < this.fightUntil) { big = 'Fight!'; kind = 'go'; }
    else if (v.out) { sub = 'You are out. Your team fights on!'; kind = 'out'; }
    else if (s.phase === 'over' || s.phase === 'done') {
      const won = s.winner === you || watching;
      big = s.winner === null ? 'Draw!' : watching ? `${s.winner === you ? v.you.name : v.bot.name} wins!` : s.phase === 'done' ? (won ? 'Victory!' : 'Defeat') : won ? 'Round won!' : 'Round lost';
      sub = s.winner === null && !s.message.startsWith('Time') ? v.mates?.length || v.foes?.length ? 'Everyone fell. This round is played again.' : 'Both fell. This round is played again.' : s.message;
      kind = s.winner === null ? 'draw' : won ? 'won' : 'lost';
    }
    this.shout(kind, big, sub);
  }

  /** Training: how often it went well, and a word on each try. */
  private training(d: NonNullable<MatchView['drill']>, now: number): void {
    const t = d.show ?? { big: String(d.disabled), label: 'Shields disabled', more: `In a row ${d.streak}   Best ${d.best}   Kills ${d.kills}`, title: 'Shield Training', hint: 'Hit the raised shield with your axe' };
    this.text(this.score, t.big);
    this.text(this.clock, t.label);
    this.text(this.more, t.more);
    if (this.words !== d.words) { this.words = d.words; this.wordUntil = now + 1300; }
    if (!this.since) this.since = now;
    if (now < this.wordUntil && d.words) this.shout(d.good ? 'word good' : 'word bad', '', d.word, d.words);
    else if (now - this.since < 4000 && !d.words) this.shout('word', t.title, t.hint);
    else this.shout('', '', '');
  }

  /** `n`: the same words once more are news too when it has moved on. */
  private shout(kind: string, big: string, sub: string, n = 0): void {
    const key = `${kind}|${big}|${sub}|${n}`;
    if (key === this.last) return;
    this.last = key;
    const call = this.big.parentElement!;
    call.className = `call ${kind}`;
    this.big.textContent = big;
    this.sub.textContent = sub;
    // Start its animation over for each new number.
    this.big.style.animation = 'none';
    void this.big.offsetWidth;
    this.big.style.animation = '';
  }

  private text(el: HTMLElement, t: string): void { if (el.textContent !== t) el.textContent = t; }

  /** The others of a side: a small bar each. */
  private team(i: number, others: Side[]): void {
    const t = this.teams[i];
    if (t.rows.length !== others.length) {
      t.root.innerHTML = '<div class="one"><span class="name"></span><div class="bar"><i class="fill"></i><i class="gold"></i></div><span class="num"></span></div>'.repeat(others.length);
      t.rows = [...t.root.children].map((row) => { const q = (s: string) => row.querySelector<HTMLElement>(s)!; return { row: row as HTMLElement, name: q('.name'), num: q('.num'), fill: q('.fill'), gold: q('.gold') }; });
    }
    others.forEach((o, k) => {
      const e = t.rows[k];
      this.text(e.name, o.name);
      this.text(e.num, o.health > 0 ? String(Math.ceil(o.health + o.absorption - 0.001)) : 'Out');
      e.fill.style.width = `${Math.min(100, o.health * 5).toFixed(1)}%`;
      e.fill.classList.toggle('low', o.health <= 6);
      e.gold.style.width = `${Math.min(100, o.absorption * 5).toFixed(1)}%`;
      e.row.classList.toggle('gone', o.health <= 0);
    });
  }

  private side(i: number, s: Side, rounds: number): void {
    const e = this.sides[i], pc = (n: number) => `${Math.max(0, Math.min(100, n * 5)).toFixed(1)}%`;
    this.text(e.name, s.name);
    // Never shows an empty bar for someone still standing.
    this.text(e.num, String(Math.ceil(s.health * 2 - 0.001) / 2) + (s.absorption > 0 ? ` +${Math.ceil(s.absorption)}` : ''));
    e.fill.style.width = pc(s.health);
    e.fill.classList.toggle('low', s.health <= 6);
    e.gold.style.width = pc(s.absorption);
    // What was just lost lingers pale behind the bar for a moment.
    e.shown = s.health >= e.shown ? s.health : e.shown + (s.health - e.shown) * 0.06;
    e.lag.style.width = pc(e.shown);
    const pips = rounds > 1 ? '<b class="on"></b>'.repeat(s.score) + '<b></b>'.repeat(rounds - s.score) : '';
    if (e.pips.dataset.k !== `${s.score}/${rounds}`) { e.pips.dataset.k = `${s.score}/${rounds}`; e.pips.innerHTML = pips; }
  }
}
