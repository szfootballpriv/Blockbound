import { BOX_KIT_NAMES, GAMES, TEAMS, type BoxKit, type TeamId } from '../mcc/games';
import { boxKitShown } from '../mcc/boxKits';
import { getItem } from '../inventory/items';
import { itemIcon } from './icons';
import { clock } from '../mcc/stats';
import type { MatchViewM, MccView, Row } from '../mcc/view';
import { esc } from './Menus';

const FEED_MS = 6000;
/** `[BOT] Ash` in a row: the tag small and grey, so that names line up. */
const nameOf = (s: string): string => { const m = /^\[BOT\] (.*)$/.exec(s); return m ? `<small>BOT</small>${esc(m[1])}` : esc(s); };

/**
 * What a minigame adds to the screen: the clock and the sides along the top
 * with what to do below, everyone's score on the right, who was put out on
 * the left, and the calls across the middle.
 */
export class MccHud {
  readonly root: HTMLDivElement;
  private parts: Record<'sides' | 'time' | 'round' | 'task' | 'rows' | 'feed' | 'square' | 'run' | 'kits' | 'results' | 'watch' | 'lobby', HTMLElement>;
  private call: HTMLElement; private big: HTMLElement; private sub: HTMLElement;
  private shown = new Map<HTMLElement, string>();
  private callN = -1; private callUntil = 0; private callKey = '';
  private lines: { n: number; text: string; until: number }[] = [];
  private feedKey = '';
  /** How to look at the next player, and how to open the games, in the words of whatever one plays with. */
  help = { next: 'Click: next player', open: 'E: choose a game' };
  me = 'local';

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'match-hud mcc-hud hidden';
    this.root.dataset.testid = 'mcc-hud';
    this.root.innerHTML = `
      <div class="m-top"><div class="m-bar"><div class="m-sides a"></div><div class="m-clock"><b class="m-time" data-testid="mcc-time"></b><span class="m-round" data-testid="mcc-round"></span></div></div>
        <div class="m-square"></div><div class="m-run"></div><div class="m-task" data-testid="mcc-task"></div></div>
      <div class="m-rows" data-testid="mcc-rows"></div><div class="m-feed" data-testid="mcc-feed"></div>
      <div class="m-watch" data-testid="mcc-watch"></div><div class="m-lobby" data-testid="mcc-lobby"></div>
      <div class="m-results" data-testid="mcc-results"></div><div class="m-kits" data-testid="mcc-kits"></div>
      <div class="call" data-testid="mcc-call"><div class="big"></div><div class="sub"></div></div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => { const k = (e.target as Element).closest<HTMLElement>('[data-kit]')?.dataset.kit; if (k) this.onKit(k as BoxKit); });
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    this.parts = { sides: q('.m-bar'), time: q('.m-time'), round: q('.m-round'), task: q('.m-task'), rows: q('.m-rows'), feed: q('.m-feed'), square: q('.m-square'), run: q('.m-run'), kits: q('.m-kits'), results: q('.m-results'), watch: q('.m-watch'), lobby: q('.m-lobby') };
    this.call = q('.call'); this.big = q('.big'); this.sub = q('.sub');
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (!v) { this.callN = -1; this.callKey = ''; this.lines = []; }
  }

  private html(el: HTMLElement, h: string): void { if (this.shown.get(el) !== h) { this.shown.set(el, h); el.innerHTML = h; } }

  update(v: MccView, now: number): void {
    const m = v.match, p = this.parts, on = !!m && m.phase !== 'waiting' && m.phase !== 'ready';
    this.root.classList.toggle('playing', on);
    this.root.dataset.game = m?.game ?? '';
    this.root.dataset.phase = m?.phase ?? '';
    this.html(p.lobby, on ? '' : this.lobby(v));
    if (!m || !on) { for (const k of ['time', 'round', 'task', 'rows', 'feed', 'square', 'run', 'kits', 'results', 'watch'] as const) this.html(p[k], ''); this.sides(null); this.shout(null, now); return; }
    // The clock: the round's own while it is played.
    const left = (m.phase === 'play' || m.kits) && m.left !== null ? Math.ceil(m.left / 20) : null;
    this.html(p.time, left === null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    p.time.classList.toggle('late', left !== null && left <= 10);
    this.html(p.round, m.rounds > 1 ? `Round ${m.round} / ${m.rounds}` : esc(GAMES[m.game].name));
    this.html(p.task, m.phase === 'done' ? '' : esc(m.task));
    this.sides(m);
    this.html(p.square, m.square ? `<div class="sq">${m.square.map((t) => `<i style="${t === 'none' ? '' : `background:${t === 'white' ? '#e9ecec' : TEAMS[t].css}`}"></i>`).join('')}</div>` : '');
    this.html(p.run, m.run ? this.run(m) : '');
    this.html(p.kits, m.kits ? this.kits(m.map, m.kits, Math.ceil((m.left ?? 0) / 20)) : '');
    this.html(p.rows, m.phase === 'done' ? '' : this.rows(m));
    this.feed(m, now);
    this.html(p.results, m.phase === 'done' && m.results ? this.results(m) : '');
    this.html(p.watch, m.phase !== 'done' && (!m.you || !m.you.up) ? `<b>${m.you ? 'You are out' : 'Watching'}</b> ${esc(this.help.next)}` : '');
    this.shout(m, now);
  }

  private lobby(v: MccView): string {
    const m = v.match;
    if (m) {
      const g = GAMES[m.game], s = m.left ? Math.ceil(m.left / 20) : 0;
      return `<b>${esc(g.name)}</b><span>${m.phase === 'ready' ? 'Getting the map ready...' : `${m.people} of ${m.seats} players${m.bots ? '' : ''}`}</span>${m.phase === 'waiting' ? `<span>${s ? `Begins in ${s} s${m.people < m.seats ? ', bots take the free places' : ''}` : 'Waiting for more players'}</span>` : ''}`;
    }
    return `<b>MCC Lobby</b><span>${v.here} ${v.here === 1 ? 'player' : 'players'} here, ${v.matches.length} ${v.matches.length === 1 ? 'match' : 'matches'} running</span><span>Walk onto a gate, or ${esc(this.help.open)}</span>`;
  }

  /** The kits of one's side, and who has them. They are taken on the wall; with a finger or a free pointer here too. */
  onKit: (kit: BoxKit) => void = () => undefined;
  private kits(map: string, all: NonNullable<MatchViewM['kits']>, left: number): string {
    return `<h3>${all.some((k) => k.mine) ? 'Your kit' : 'Click a kit on the wall'}<em>${left}</em></h3>${all.map((k) => `<button type="button" class="kit ${k.mine ? 'mine' : k.by ? 'taken' : ''}" data-kit="${k.kit}"><img src="${itemIcon(`blockbound:${BOX_KIT_NAMES[k.kit].icon}`)}" alt=""><span><b>${BOX_KIT_NAMES[k.kit].name}</b><i>${k.mine ? 'Yours' : k.by ? nameOf(k.by) : esc(BOX_KIT_NAMES[k.kit].about)}</i><u>${boxKitShown(map, k.kit).map((o) => `<s title="${esc(getItem(o.item)?.displayName ?? '')}"><img src="${itemIcon(o.item)}" alt="">${o.count > 1 ? o.count : ''}</s>`).join('')}</u></span></button>`).join('')}`;
  }

  /** Two sides at either end of the clock, more of them all in a row. */
  private sidesKey = '';
  private sides(m: MatchViewM | null): void {
    const t = m?.teams ?? [], key = JSON.stringify([t, m?.you?.team]);
    if (key === this.sidesKey) return;
    this.sidesKey = key;
    this.parts.sides.querySelectorAll('.m-side').forEach((e) => e.remove());
    const box = (r: { id: TeamId; score: number; up: number }) => { const d = document.createElement('div'); d.className = `m-side ${m?.you?.team === r.id ? 'mine' : ''}`; d.style.setProperty('--team', TEAMS[r.id].css); d.innerHTML = `<b>${r.score}</b><span>${TEAMS[r.id].name}</span><i>${'<u></u>'.repeat(Math.min(8, r.up))}</i>`; return d; };
    const middle = this.parts.sides.querySelector('.m-clock')!, half = Math.ceil(t.length / 2);
    t.forEach((r, i) => { if (i < half) this.parts.sides.insertBefore(box(r), middle); else this.parts.sides.appendChild(box(r)); });
  }

  private rows(m: MatchViewM): string {
    const most = innerHeight < 500 ? 5 : 10, all: (Row & { at: number })[] = m.rows.map((r, i) => ({ ...r, at: i + 1 })), mine = all.findIndex((r) => r.id === this.me), list = all.slice(0, most);
    if (mine >= most) list[most - 1] = all[mine];
    return `<table>${list.map((r) => `<tr class="${r.id === this.me ? 'me' : ''} ${r.up ? '' : 'gone'} ${r.away ? 'away' : ''}">${m.teams ? '' : `<td class="n">${r.at}</td>`}<td class="who"><i style="background:${TEAMS[r.team].css}"></i>${nameOf(r.name)}</td><td class="note">${esc(r.away ? 'gone' : r.note ?? '')}</td><td class="pts">${r.score}</td></tr>`).join('')}</table>`;
  }

  private run(m: MatchViewM): string {
    const r = m.run!;
    return `<b>${clock(r.ticks)}</b><div class="stages">${Array.from({ length: r.stages }, (_, i) => `<i class="${i < r.stage ? 'on' : ''}"></i>`).join('')}</div>${r.best ? `<span>Best ${clock(r.best)}</span>` : ''}`;
  }

  private feed(m: MatchViewM, now: number): void {
    const last = this.lines.at(-1)?.n ?? 0;
    if (m.feed.length && m.feed.at(-1)!.n < last) this.lines = []; // another match
    for (const f of m.feed) if (f.n > (this.lines.at(-1)?.n ?? 0) || !this.lines.length) this.lines.push({ ...f, until: now + FEED_MS });
    const live = this.lines.filter((l) => l.until > now).slice(-5), key = live.map((l) => l.n).join();
    if (key === this.feedKey) return;
    this.feedKey = key;
    const colour = new Map(m.rows.map((r) => [r.name, TEAMS[r.team].css]));
    this.html(this.parts.feed, live.map((l) => {
      let h = esc(l.text);
      for (const [n, c] of colour) h = h.split(esc(n)).join(`<b style="color:${c}">${nameOf(n)}</b>`);
      return `<div>${h}</div>`;
    }).join(''));
  }

  private results(m: MatchViewM): string {
    const medal = (n: number) => `<td class="place p${n}">${n}</td>`;
    return `<h3>${esc(GAMES[m.game].name)}</h3><table>${m.results!.slice(0, 12).map((r) => `<tr class="${r.id === this.me ? 'me' : ''}">${medal(r.place)}<td class="who"><i style="background:${TEAMS[r.team].css}"></i>${nameOf(r.name)}</td><td class="note">${esc(r.note ?? (r.kills ? `${r.kills} out` : ''))}</td><td class="pts">${r.score}</td></tr>`).join('')}</table>`;
  }

  private shout(m: MatchViewM | null, now: number): void {
    const c = m?.call;
    if (c && c.n !== this.callN) { this.callN = c.n; this.callUntil = now + ({ count: 1200, go: 900, info: 3000, out: 2500 } as Record<string, number>)[c.kind || 'info'] || Infinity; }
    const live = c && now < this.callUntil && (c.big || c.sub), key = live ? `${c.n}` : '';
    if (key === this.callKey) return;
    this.callKey = key;
    this.call.className = `call ${live ? c.kind : ''}`;
    this.big.textContent = live ? c.big : '';
    this.sub.textContent = live ? c.sub : '';
    this.big.style.animation = 'none';
    void this.big.offsetWidth;
    this.big.style.animation = '';
  }
}
