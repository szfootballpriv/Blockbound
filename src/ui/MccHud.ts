import { BOX_KIT_NAMES, GAMES, TEAMS, type BoxKit, type TeamId } from '../mcc/games';
import { boxKitShown } from '../mcc/boxKits';
import { getItem } from '../inventory/items';
import { itemIcon } from './icons';
import { clock } from '../mcc/stats';
import type { MatchViewM, MccView, Row } from '../mcc/view';
import { esc } from './Menus';
import { MANY, MccShow, byTeam, nameOf, nth } from './MccShow';
import { mccImg } from './mccIcons';

/**
 * What a minigame adds to the screen: the clock and the sides along the top,
 * with who is still up and what to do; the game, its rounds and the scores
 * on the right; who was put out on the left. What happens in the middle is
 * `MccShow`'s.
 */
export class MccHud {
  readonly root: HTMLDivElement;
  private parts: Record<'sides' | 'time' | 'round' | 'task' | 'rows' | 'feed' | 'square' | 'run' | 'kits' | 'hunt' | 'results' | 'watch' | 'lobby', HTMLElement>;
  readonly show: MccShow;
  private shown = new Map<HTMLElement, string>();
  /** Numbers on their way up, by what they belong to. */
  private rollsUntil = 0;
  /** What the panel was drawn from. */
  private drew: MccView | null = null;
  private rolls = new Map<string, { from: number; to: number; at: number }>();
  /** How to look at the next player, and how to open the games, in the words of whatever one plays with. */
  help = { next: 'Click: next player', open: 'E: choose a game', hunt: 'H' };
  me = 'local';

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'match-hud mcc-hud hidden';
    this.root.dataset.testid = 'mcc-hud';
    this.root.innerHTML = `
      <div class="m-top"><div class="m-bar"><div class="m-sides a"></div><div class="m-clock"><b class="m-time" data-testid="mcc-time"></b><span class="m-round" data-testid="mcc-round"></span></div></div>
        <div class="m-square"></div><div class="m-run"></div><div class="m-strip" data-testid="mcc-strip"></div><div class="m-task" data-testid="mcc-task"></div></div>
      <div class="m-rows" data-testid="mcc-rows"></div><div class="m-feed" data-testid="mcc-feed"></div>
      <div class="m-watch" data-testid="mcc-watch"></div><div class="m-lobby" data-testid="mcc-lobby"></div>
      <div class="m-results" data-testid="mcc-results"></div><div class="m-kits" data-testid="mcc-kits"></div><div class="m-hunt" data-testid="mcc-hunt"></div>
      <div class="m-kills"></div><div class="m-gains"></div><div class="m-coins"></div>
      <div class="call" data-testid="mcc-call"></div><div class="m-wipe"></div>`;
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => { const k = (e.target as Element).closest<HTMLElement>('[data-kit]')?.dataset.kit; if (k) this.onKit(k as BoxKit); if ((e.target as Element).closest('[data-hunt]')) this.onHunt(); });
    const q = (s: string) => this.root.querySelector<HTMLElement>(s)!;
    this.parts = { sides: q('.m-bar'), time: q('.m-time'), round: q('.m-round'), task: q('.m-task'), rows: q('.m-rows'), feed: q('.m-feed'), square: q('.m-square'), run: q('.m-run'), kits: q('.m-kits'), hunt: q('.m-hunt'), results: q('.m-results'), watch: q('.m-watch'), lobby: q('.m-lobby') };
    this.show = new MccShow({ kills: q('.m-kills'), coins: q('.m-coins'), gains: q('.m-gains'), strip: q('.m-strip'), call: q('.call'), feed: q('.m-feed'), wipe: q('.m-wipe') });
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (!v) { this.show.clear(); this.rolls.clear(); }
  }

  private html(el: HTMLElement, h: string): void { if (this.shown.get(el) !== h) { this.shown.set(el, h); el.innerHTML = h; } }

  update(v: MccView, now: number): void {
    const m = v.match, p = this.parts, on = !!m && m.phase !== 'waiting' && (m.phase !== 'ready' || m.round > 0);
    this.root.classList.toggle('playing', on);
    this.root.dataset.game = m?.game ?? '';
    this.root.dataset.phase = m?.phase ?? '';
    this.root.classList.toggle('many', (m?.teams?.length ?? 0) > 4);
    this.html(p.lobby, on ? '' : this.lobby(v));
    if (!m || !on) { for (const k of ['time', 'round', 'task', 'rows', 'square', 'run', 'kits', 'hunt', 'results', 'watch'] as const) this.html(p[k], ''); this.sides(null, now); if (!m || m.round === 0 && m.phase === 'waiting') this.show.clear(); return; }
    // The clock: the round's own while it is played.
    const left = (m.phase === 'play' || m.kits || m.hunt) && m.left !== null ? Math.ceil(m.left / 20) : null;
    this.html(p.time, left === null ? '' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    p.time.classList.toggle('late', left !== null && left <= 10);
    this.html(p.round, m.rounds > 1 ? `Round ${m.round} / ${m.rounds}` : esc(GAMES[m.game].name));
    this.html(p.task, m.phase === 'done' ? '' : esc(m.task));
    this.sides(m, now);
    this.html(p.square, m.square ? `<div class="sq">${m.square.map((t) => `<i style="${t === 'none' ? '' : `background:${t === 'white' ? '#e9ecec' : TEAMS[t].css}`}"></i>`).join('')}</div>` : '');
    if (m.race) this.race(m, p.run); else this.html(p.run, m.run ? this.run(m) : '');
    p.run.classList.toggle('race', !!m.race);
    this.html(p.kits, m.kits ? this.kits(m.map, m.kits, Math.ceil((m.left ?? 0) / 20)) : '');
    this.html(p.hunt, m.hunt ? this.hunt(m.hunt) : '');
    if (m.phase === 'done') this.html(p.rows, ''); else if (v !== this.drew || now < this.rollsUntil) { this.drew = v; this.html(p.rows, this.panel(m, now)); }
    this.html(p.results, m.phase === 'done' && m.results ? this.results(m) : '');
    this.html(p.watch, m.phase !== 'done' && (!m.you || !m.you.up) ? `<b>${m.run?.done || m.race?.done ? 'You are through' : m.you ? GAMES[m.game].counts === 'time' ? 'Your run is over' : 'You are out' : 'Watching'}</b> ${esc(this.help.next)}` : '');
    this.show.update(m, v.tick, this.me, now);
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
    return `<h3>${all.some((k) => k.mine) ? 'Your kit' : 'Choose your kit'}<em>${left}</em></h3>${all.map((k) => `<button type="button" class="kit ${k.mine ? 'mine' : k.by ? 'taken' : ''}" data-kit="${k.kit}"><img src="${itemIcon(`blockbound:${BOX_KIT_NAMES[k.kit].icon}`)}" alt=""><span><b>${BOX_KIT_NAMES[k.kit].name}</b><i>${k.mine ? 'Yours' : k.by ? nameOf(k.by) : esc(BOX_KIT_NAMES[k.kit].about)}</i><u>${boxKitShown(map, k.kit).map((o) => `<s title="${esc(getItem(o.item)?.displayName ?? '')}"><img src="${itemIcon(o.item)}" alt="">${o.count > 1 ? o.count : ''}</s>`).join('')}</u></span></button>`).join('')}`;
  }

  /** Before a round of Parkour Tag: who hunts, and a way to say "I do" without the bell. */
  onHunt: () => void = () => undefined;
  private hunt(h: NonNullable<MatchViewM['hunt']>): string {
    return `<h3>${h.mine ? 'You are the hunter' : h.by ? `${nameOf(h.by)} hunts for your team` : 'Who hunts for your team?'}</h3>${h.mine || !h.by || /^\[BOT\]/.test(h.by) ? `<button type="button" class="btn small" data-hunt ${h.left > 0 || h.mine ? '' : 'disabled'}>${this.help.hunt ? `<kbd>${esc(this.help.hunt)}</kbd>` : ''}${h.mine ? 'Rather run' : 'I hunt'}</button>` : ''}<i>${h.left > 0 ? `You can hunt ${h.left} more ${h.left === 1 ? 'time' : 'times'}` : 'You have hunted as often as anybody may'}</i>`;
  }

  /** A number that climbs to what it is now. */
  private roll(key: string, to: number, now: number): number {
    const r = this.rolls.get(key);
    if (!r) { this.rolls.set(key, { from: to, to, at: now - 9999 }); return to; }
    const k = Math.min(1, (now - r.at) / 600), here = Math.round(r.from + (r.to - r.from) * (1 - (1 - k) ** 3));
    if (r.to !== to) { r.from = to < here ? to : here; r.to = to; r.at = now; this.rollsUntil = now + 1000; return r.from; }
    return here;
  }
  private rising(key: string, now: number): boolean { const r = this.rolls.get(key); return !!r && now - r.at < 900 && r.to > r.from; }

  /** Two sides at either end of the clock, more of them all in a row: their score, and a head for everybody, a skull for those who are out. */
  private boxes = new Map<TeamId, HTMLElement>();
  private boxKey = '';
  private sides(m: MatchViewM | null, now: number): void {
    const t = m?.teams ?? [], key = `${m?.key}|${t.map((r) => `${r.id}${r.of}`)}|${m?.you?.team}`;
    if (key !== this.boxKey) {
      this.boxKey = key;
      this.boxes.forEach((e) => e.remove()); this.boxes.clear();
      const middle = this.parts.sides.querySelector('.m-clock')!, half = Math.ceil(t.length / 2);
      t.forEach((r, i) => {
        const d = document.createElement('div');
        d.className = 'm-side'; d.style.setProperty('--team', TEAMS[r.id].css);
        if (m?.you?.team === r.id) d.classList.add('mine');
        d.innerHTML = `<b></b><span>${TEAMS[r.id].name}</span><i></i>`;
        this.boxes.set(r.id, d);
        if (i < half) this.parts.sides.insertBefore(d, middle); else this.parts.sides.appendChild(d);
      });
    }
    for (const r of t) {
      const d = this.boxes.get(r.id)!, css = TEAMS[r.id].css, n = this.roll(`${m!.key}${r.id}`, r.score, now), few = t.length > 4;
      this.html(d.querySelector('b')!, String(n));
      this.html(d.querySelector('i')!, few ? (r.of > 1 && GAMES[m!.game].counts !== 'time' ? '<u></u>'.repeat(r.up) + '<u class="x"></u>'.repeat(Math.max(0, r.of - r.up)) : '') : mccImg('person', css).repeat(r.up) + mccImg('skull').repeat(Math.max(0, r.of - r.up)));
      d.classList.toggle('up', this.rising(`${m!.key}${r.id}`, now));
      d.classList.toggle('gone', r.up === 0);
    }
  }

  /** The panel on the right: the game, the map, how the rounds went, the sides in order, and oneself. */
  private panel(m: MatchViewM, now: number): string {
    const low = innerHeight < 500, me = m.rows.find((r) => r.id === this.me), my = m.you?.team, row = (n: number, css: string, name: string, pts: number, cls: string, key: string, note = '') => `<div class="r ${cls} ${this.rising(key, now) ? 'up' : ''}"><u>${n}.</u><span style="color:${css}">${name}</span><s></s>${note ? `<i>${esc(note)}</i>` : ''}<b>${this.roll(key, pts, now)}</b>${mccImg('coin')}</div>`;
    const rounds = m.rounds > 1 ? `<p>Rounds <u>${Array.from({ length: m.rounds }, (_, i) => { const w = m.won[i]; return w === undefined ? `<em>${i === m.round - 1 ? '-' : '/'}</em>` : w === '' ? '<em class="d">D</em>' : my ? (w === my ? '<em class="w">W</em>' : '<em class="l">L</em>') : `<em style="color:${TEAMS[w].css}">${TEAMS[w].name[0]}</em>`; }).join('')}</u></p>` : '';
    const up = m.rows.filter((r) => r.up), left = m.game === 'survival_games' || m.game === 'sky_battle' ? `<p data-testid="mcc-left">Left <u>${m.teams ? `${new Set(up.map((r) => r.team)).size} teams, ` : ''}${up.length} ${up.length === 1 ? 'player' : 'players'}</u></p>` : '';
    const head = `<h4>${esc(GAMES[m.game].name)}</h4>${low ? '' : `<p>Map <u>${esc(GAMES[m.game].maps.find((o) => o.id === m.map)?.name ?? '')}</u></p>`}${rounds}${left}${m.walled && !low ? `<p class="sorts">Walls <u>${m.walled.kinds.map(esc).join(', ')}</u></p>` : ''}`;
    let body: string;
    if (m.teams) body = [...m.teams].sort((a, b) => b.points - a.points).map((t, i) => row(i + 1, TEAMS[t.id].css, `${mccImg('shield', TEAMS[t.id].css)}${TEAMS[t.id].name}`, t.points, t.id === my ? 'me' : '', `p${m.key}${t.id}`)).join('');
    else {
      const through = new Set(m.race?.all.filter((o) => o.done).map((o) => o.id)), most = low ? 4 : 8, all: (Row & { at: number })[] = m.rows.map((r, i) => ({ ...r, at: i + 1 })), mine = all.findIndex((r) => r.id === this.me), list = all.slice(0, most);
      if (mine >= most) list[most - 1] = all[mine];
      body = list.map((r) => row(r.at, TEAMS[r.team].css, nameOf(r.name), r.score, `${r.id === this.me ? 'me' : ''} ${r.up || through.has(r.id) ? '' : 'gone'}`, `p${m.key}${r.id}`, r.away ? 'gone' : r.note)).join('');
    }
    const own = me && m.teams ? `<p class="sub">Your points</p>${row([...m.rows].sort((a, b) => b.score - a.score).findIndex((r) => r.id === me.id) + 1, TEAMS[me.team].css, nameOf(me.name), me.score, 'me', `p${m.key}${me.id}`)}` : '';
    return `${head}${low && m.teams ? '' : `<p class="sub">${m.teams ? 'Teams' : 'Players'}</p>`}${body}${own}${m.you && !low ? `<p class="kd">${GAMES[m.game].counts === 'walls' ? me?.note ?? '' : GAMES[m.game].counts === 'time' ? `${mccImg('down')}${m.you.deaths} ${m.you.deaths === 1 ? 'fall' : 'falls'}` : `${mccImg('sword')}${m.you.kills}${mccImg('skull')}${m.you.deaths}`}</p>` : ''}`;
  }

  private run(m: MatchViewM): string {
    const r = m.run!, bit = (i: number) => `<i class="${i < r.stage ? 'on' : i === r.stage ? 'now' : ''}"></i>`, bits = (from: number, n: number) => Array.from({ length: n }, (_, i) => bit(from + i)).join('');
    // Three obstacles to a stage, with the best medal of its side way; or simply one after the other.
    return `<b>${clock(r.ticks)}</b><div class="stages">${r.medals ? r.medals.map((k, i) => `<span class="st">${bits(i * 3, 3)}<u class="k${k}"></u></span>`).join('') : bits(0, r.stages)}</div>${this.show.best ? `<span>Best ${clock(this.show.best)}</span>` : ''}`;
  }

  /** The race: how long it has been, which place one is in, everybody on the way from the start to the chickens, and what is different this round. */
  private race(m: MatchViewM, el: HTMLElement): void {
    const r = m.race!, by = new Map(m.rows.map((o) => [o.id, o]));
    this.html(el, `<b></b><em></em><div class="track">${r.all.map((o) => `<i class="${o.id === this.me ? 'me' : ''}" style="--c:${TEAMS[by.get(o.id)?.team ?? 'white'].css}"></i>`).join('')}${mccImg('hen')}</div>${r.mod ? `<span class="mod">${mccImg('bolt')}${esc(r.mod)}</span>` : ''}${r.light ? '<div class="lamps"><u></u><u></u><u></u></div>' : ''}`);
    el.querySelector('b')!.textContent = clock(r.ticks);
    el.querySelector('em')!.innerHTML = r.place ? `${nth(r.place)}<small> / ${r.of}</small>` : '';
    el.querySelectorAll<HTMLElement>('.track i').forEach((d, i) => { const o = r.all[i]; d.style.left = `${o.far}%`; d.classList.toggle('done', !!o.done); d.classList.toggle('out', !!o.out); });
    const lamps = el.querySelector<HTMLElement>('.lamps');
    if (lamps) lamps.dataset.is = r.light;
  }

  private results(m: MatchViewM): string {
    // (The rounds are on top already where they decide it: there it says who got how many of the others.)
    const medal = (n: number) => `<td class="place p${n}">${n}</td>`, kills = GAMES[m.game].counts === 'kills', teams = byTeam(m.results!);
    if (teams) return `<h3>${esc(GAMES[m.game].name)}</h3><table class="by">${teams.map((t, i) => `<tr style="--i:${i}" class="${t.all.some((r) => r.id === this.me) ? 'me' : ''}">${medal(t.place)}<td class="who"><b style="color:${TEAMS[t.team].css}">${TEAMS[t.team].name}</b><em>${t.all.map((r) => r.name.replace('[BOT] ', '')).map(esc).join(', ')}</em></td><td class="note">${t.kills ? `${t.kills} out` : ''}</td><td class="pts">${t.score}</td></tr>`).join('')}</table>`;
    return `<h3>${esc(GAMES[m.game].name)}</h3><table>${m.results!.slice(0, MANY).map((r, i) => `<tr style="--i:${i}" class="${r.id === this.me ? 'me' : ''}">${medal(r.place)}<td class="who"><i style="background:${TEAMS[r.team].css}"></i>${nameOf(r.name)}</td><td class="note">${esc(r.note ?? (r.kills && !kills ? `${r.kills} out` : ''))}</td><td class="pts">${kills ? `${r.kills} <small>${r.kills === 1 ? 'kill' : 'kills'}</small>` : r.score}</td></tr>`).join('')}</table>`;
  }
}
