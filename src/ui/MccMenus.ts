import { GAME_IDS, GAMES, TEAMS, TEAM_IDS, cleanChoice, seatsOf, type GameId, type MatchChoice } from '../mcc/games';
import { clock, noStats } from '../mcc/stats';
import type { MccPort } from '../mcc/port';
import { playable } from '../mcc/games/index';
import type { Ask, MatchCard, MatchViewM, StatsAnswer } from '../mcc/view';
import { BOT_LEVELS } from '../pvp/kit';
import { LEVEL_NAMES } from '../pvp/PvpSession';
import { byTeam } from './MccShow';
import { itemIcon } from './icons';
import { esc, type Menus } from './Menus';

const KEY = 'blockbound.mcc.choice';
/** The colour each game's card has. */
const ACCENT: Record<GameId, string> = { battle_box: '#c9423a', parkour_tag: '#5aa83a', sky_battle: '#4d9fd6', parkour_warrior: '#e08a2c', tgttos: '#d9b52c', survival_games: '#8a5a34', hole_in_the_wall: '#b552c4' };
const nameOf = (s: string) => esc(s);

export interface MccActions {
  /** Not in the minigames yet: go there, and begin this. */
  enter(choice: MatchChoice): void;
  /** To the title screen, or the menu of the game where one is in it. */
  back(): void;
  /** Close the menu and play. */
  play(): void;
  toast(text: string): void;
}

/** The screens of the minigames: the seven games, how to play one, who plays right now, results and statistics. */
export class MccMenus {
  /** Where one is in the minigames: the way to them. */
  port: MccPort | null = null;
  private last: Partial<Record<GameId, MatchChoice>> = {};

  constructor(private menus: Menus, private actions: MccActions, private own: Pick<MccPort, 'stats' | 'records'>) {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
      for (const g of GAME_IDS) { const c = o[g] ? cleanChoice({ ...(o[g] as object), game: g }) : null; if (c) this.last[g] = c; }
    } catch { /* nothing remembered */ }
  }
  private choiceOf(g: GameId): MatchChoice { return this.last[g] ?? cleanChoice({ game: g })!; }
  private keep(c: MatchChoice): void { this.last[c.game] = c; try { localStorage.setItem(KEY, JSON.stringify(this.last)); } catch { /* just not remembered */ } }

  private async ask(a: Ask): Promise<boolean> {
    const why = await this.port!.ask(a).catch((e) => (e instanceof Error ? e.message : String(e)));
    if (why) this.actions.toast(why);
    return !why;
  }

  /** The seven games, in their order. */
  home(): void {
    const v = this.port?.view, inside = !!this.port, mine = v?.match, el = this.menus.show(`
      <h2>MCC Minigames</h2>
      <div class="mcc-games" data-testid="mcc-games">${GAME_IDS.map((id, i) => { const g = GAMES[id]; return `<button class="btn mcc-card" data-game="${id}" style="--accent:${ACCENT[id]}"${playable(id) ? '' : ' disabled'}><span class="pic"><img src="${itemIcon(`blockbound:${g.icon}`)}" alt=""></span><span class="nm">${i + 1}. ${esc(g.name)}</span><span class="ab">${esc(g.about)}</span><span class="live" data-live="${id}">${playable(id) ? '' : 'Being built'}</span></button>`; }).join('')}</div>
      ${inside ? '<div class="mcc-list" data-testid="mcc-matches"></div>' : ''}
      <div class="btn-row mcc-row">
        ${mine?.phase === 'waiting' ? `<button class="btn" data-action="begin"${mine.you?.host ? '' : ' disabled'}>Begin Now</button><button class="btn" data-action="stop">Stop Waiting</button>` : ''}
        <button class="btn" data-action="stats">Statistics</button>
        <button class="btn" data-action="back">${inside ? 'Back to Game' : 'Back'}</button>
      </div>`, { outside: !inside, dim: inside, id: 'mcc-home' });
    for (const b of el.querySelectorAll<HTMLElement>('[data-game]')) b.addEventListener('click', () => this.setup(b.dataset.game as GameId));
    el.querySelector('[data-action=stats]')!.addEventListener('click', () => void this.stats());
    el.querySelector('[data-action=back]')!.addEventListener('click', () => (inside ? this.actions.play() : this.actions.back()));
    el.querySelector('[data-action=begin]')?.addEventListener('click', () => void this.ask({ do: 'begin' }).then((ok) => ok && this.actions.play()));
    el.querySelector('[data-action=stop]')?.addEventListener('click', () => void this.ask({ do: 'leave' }).then(() => this.home()));
    if (inside) this.live(el);
  }

  /** Who plays what right now, kept up to date while the screen is open. */
  private live(el: HTMLElement): void {
    const list = el.querySelector<HTMLElement>('.mcc-list')!;
    let key = '';
    const draw = () => {
      if (!el.isConnected || !this.port) { clearInterval(timer); return; }
      const v = this.port.view, all = v?.matches ?? [], k = JSON.stringify([all, v?.match?.key]);
      if (k === key) return;
      key = k;
      for (const id of GAME_IDS) { const n = all.filter((m) => m.game === id).reduce((s, m) => s + m.people, 0); el.querySelector(`[data-live="${id}"]`)!.textContent = n ? `${n} playing` : playable(id) ? '' : 'Being built'; }
      list.innerHTML = all.length ? all.map((m) => this.card(m, v?.match?.key === m.key)).join('') : this.port.online ? '<div class="mcc-none">No match is running. Choose a game to open one.</div>' : '';
      for (const b of list.querySelectorAll<HTMLElement>('[data-key]')) b.addEventListener('click', () => void this.ask(b.dataset.do === 'join' ? { do: 'join', key: b.dataset.key! } : { do: 'watch', key: b.dataset.key! }).then((ok) => ok && this.actions.play()));
    };
    const timer = setInterval(draw, 300);
    draw();
  }
  private card(m: MatchCard, mine: boolean): string {
    const g = GAMES[m.game], open = m.phase === 'waiting', map = g.maps.find((x) => x.id === m.map)?.name ?? 'Random map';
    const state = open ? `Waiting: ${m.people} of ${m.seats}` : m.phase === 'done' ? 'Results' : `Round ${m.round} of ${m.rounds}, ${m.people} playing${m.bots ? ` with ${m.bots} bots` : ''}`;
    return `<div class="mcc-match" style="--accent:${ACCENT[m.game]}"><b>${esc(g.name)}</b><span>${esc(g.modes.find((x) => x.id === m.mode)?.name ?? '')}, ${esc(map)}</span><span>${state}${m.closed ? ' (private)' : ''}</span>${mine ? '<i>You are in it</i>' : open ? `<button class="btn" data-do="join" data-key="${esc(m.key)}"${m.people >= m.seats ? ' disabled' : ''}>Join</button>` : `<button class="btn" data-do="watch" data-key="${esc(m.key)}">Watch</button>`}</div>`;
  }

  /** One game: its rules, and how to play it. */
  setup(id: GameId): void {
    if (!playable(id)) { this.actions.toast(`${GAMES[id].name} is still being built.`); if (this.port) this.actions.play(); return; }
    const g = GAMES[id], inside = !!this.port, online = !!this.port?.online;
    let c = this.choiceOf(id), team = '';
    const el = this.menus.show(`
      <h2 class="mcc-title" style="--accent:${ACCENT[id]}"><img src="${itemIcon(`blockbound:${g.icon}`)}" alt="">${esc(g.name)}</h2>
      <ul class="mcc-rules">${g.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      <div class="mcc-opts" data-testid="mcc-options"></div>
      <div class="hint mc-text pvp-hint" data-about></div>
      <div class="btn-row mcc-row"><button class="btn go" data-action="play">Play!</button><button class="btn" data-action="records">Best Times</button><button class="btn" data-action="back">Back</button></div>`, { outside: !inside, dim: inside, id: 'mcc-setup' });
    el.dataset.game = id;
    const opts = el.querySelector<HTMLElement>('.mcc-opts')!, about = el.querySelector<HTMLElement>('[data-about]')!;
    const next = <T>(list: readonly T[], now: T, by: number): T => list[(list.indexOf(now) + by + list.length) % list.length];
    const rows: { key: string; label: string; text(): string; step(by: number): void; when?(): boolean }[] = [
      { key: 'mode', label: 'Players', text: () => { const m = g.modes.find((x) => x.id === c.mode)!; return `${m.name}${m.teams > 2 ? ` (${seatsOf(m)})` : ''}`; }, step: (by) => { c = { ...c, mode: next(g.modes.map((m) => m.id), c.mode, by) }; }, when: () => g.modes.length > 1 },
      { key: 'map', label: 'Map', text: () => g.maps.find((m) => m.id === c.map)?.name ?? 'Random', step: (by) => { c = { ...c, map: next(['random', ...g.maps.map((m) => m.id)], c.map, by) }; }, when: () => g.maps.length > 1 },
      { key: 'rounds', label: 'Rounds', text: () => `${c.rounds}`, step: (by) => { c = { ...c, rounds: next(g.roundChoices, c.rounds, by) }; }, when: () => g.roundChoices.length > 1 },
      { key: 'level', label: 'Bots', text: () => (c.bots ? LEVEL_NAMES[c.level] : 'No bots'), step: (by) => { const all = [...BOT_LEVELS, ...(online ? ['none' as const] : [])], n = next(all, c.bots ? c.level : 'none', by); c = n === 'none' ? { ...c, bots: false } : { ...c, bots: true, level: n }; } },
      ...(g.modes.some((m) => m.size > 1) ? [{ key: 'team', label: 'Team', text: () => (team ? TEAMS[team as 'red'].name : 'Any'), step: (by: number) => { const m = g.modes.find((x) => x.id === c.mode)!; team = next(['', ...TEAM_IDS.slice(0, m.teams)], team, by); }, when: () => g.modes.find((x) => x.id === c.mode)!.size > 1 || g.modes.find((x) => x.id === c.mode)!.teams === 2 }] : []),
      ...(online ? [{ key: 'closed', label: 'Who may join', text: () => (c.closed ? 'My party only' : 'Everyone'), step: () => { c = { ...c, closed: !c.closed }; } }] : []),
    ];
    const draw = () => {
      opts.innerHTML = rows.filter((r) => !r.when || r.when()).map((r) => `<button class="btn mcc-opt" data-key="${r.key}"><span>${r.label}</span><b>${esc(r.text())}</b></button>`).join('');
      for (const b of opts.querySelectorAll<HTMLElement>('[data-key]')) {
        const r = rows.find((x) => x.key === b.dataset.key)!, go = (by: number) => { r.step(by); this.keep(c); draw(); opts.querySelector<HTMLElement>(`[data-key=${r.key}]`)?.focus({ preventScroll: true }); };
        b.addEventListener('click', (e) => go(e.shiftKey ? -1 : 1));
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); go(-1); });
      }
      about.textContent = g.maps.find((m) => m.id === c.map)?.about ?? 'A different map comes up by chance.';
    };
    draw();
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.home());
    const rec = el.querySelector<HTMLButtonElement>('[data-action=records]')!;
    if (!TIMED.includes(id)) rec.remove(); else rec.addEventListener('click', () => void this.records(id));
    el.querySelector('[data-action=play]')!.addEventListener('click', () => {
      if (!this.port) { this.actions.enter(c); return; }
      void (async () => {
        await this.port!.ask({ do: 'team', team });
        if (await this.ask({ do: 'play', choice: c })) this.actions.play();
      })();
    });
  }

  /** After a match: how it went, and once more. */
  result(m: MatchViewM, me: string): void {
    const g = GAMES[m.game], r = m.results ?? [], own = r.find((x) => x.id === me), won = !!own && own.place === 1, kills = g.counts === 'kills', time = g.counts === 'time', walls = g.counts === 'walls', teams = time ? null : byTeam(r);
    const el = this.menus.show(`
      <h1 class="pvp-result ${won ? 'won' : 'lost'}" data-testid="mcc-result">${!own ? 'Match Over' : won ? 'Victory!' : `Number ${own.place}`}</h1>
      <div class="pvp-against mc-text">${esc(g.name)}, ${esc(g.maps.find((x) => x.id === m.map)?.name ?? '')}</div>
      ${teams ? `<table class="mcc-table by"><tr><th></th><th>Team</th>${walls ? '' : '<th>Kills</th>'}<th>Points</th></tr>${teams.map((t) => `<tr class="${t.all.some((x) => x.id === me) ? 'me' : ''}"><td class="place p${t.place}">${t.place}</td><td class="who"><b style="color:${TEAMS[t.team].css}">${TEAMS[t.team].name}</b><em>${t.all.map((x) => `<span class="${x.id === me ? 'you' : ''}">${esc(x.name.replace('[BOT] ', ''))}${x.kills ? ` <u>${x.kills}</u>` : ''}</span>`).join(' ')}</em></td>${walls ? '' : `<td>${t.kills}</td>`}<td>${t.score}</td></tr>`).join('')}</table>${own ? `<div class="mcc-own">You: ${walls ? own.note ?? 'no walls' : `${own.kills} ${own.kills === 1 ? 'kill' : 'kills'}`}, ${own.score} points</div>` : ''}` : `<table class="mcc-table"><tr><th></th><th>Player</th>${kills || time || walls ? '' : `<th>${m.game === 'parkour_tag' ? 'Tags' : 'Kills'}</th>`}<th>${time ? 'Time' : walls ? 'Got past' : ''}</th><th>${kills ? 'Kills' : 'Points'}</th></tr>${r.map((x) => `<tr class="${x.id === me ? 'me' : ''}"><td class="place p${x.place}">${x.place}</td><td class="who"><i style="background:${TEAMS[x.team].css}"></i>${nameOf(x.name)}</td>${kills || time || walls ? '' : `<td>${x.kills}</td>`}<td>${esc(x.note ?? '')}</td><td>${kills ? x.kills : x.score}</td></tr>`).join('')}</table>`}
      <div class="btn-row mcc-row"><button class="btn go" data-action="again">Play Again</button><button class="btn" data-action="other">Other Games</button><button class="btn" data-action="lobby">To the Lobby</button></div>`, { dim: true, id: 'mcc-result' });
    el.querySelector('[data-action=again]')!.addEventListener('click', () => void this.ask({ do: 'play', choice: this.choiceOf(m.game) }).then((ok) => ok && this.actions.play()));
    el.querySelector('[data-action=other]')!.addEventListener('click', () => this.home());
    el.querySelector('[data-action=lobby]')!.addEventListener('click', () => this.actions.play());
  }

  async stats(tab: GameId | 'past' = 'battle_box'): Promise<void> {
    const inside = !!this.port;
    let a: StatsAnswer = { name: 'You', games: {}, past: [] }, why = '';
    try { a = await (this.port ?? this.own).stats(); } catch (e) { why = e instanceof Error ? e.message : String(e); }
    const el = this.menus.show(`<h2>Minigame Statistics</h2>
      <div class="mcc-tabs">${GAME_IDS.map((g) => `<button class="btn" data-tab="${g}" title="${esc(GAMES[g].name)}"><img src="${itemIcon(`blockbound:${GAMES[g].icon}`)}" alt="${esc(GAMES[g].name)}"></button>`).join('')}<button class="btn" data-tab="past">History</button></div>
      <div class="mcc-stats" data-testid="mcc-stats"></div>
      <button class="btn" data-action="back">Back</button>`, { outside: !inside, dim: inside, id: 'mcc-stats' });
    const box = el.querySelector<HTMLElement>('.mcc-stats')!;
    const draw = () => {
      for (const b of el.querySelectorAll<HTMLElement>('[data-tab]')) b.classList.toggle('chosen', b.dataset.tab === tab);
      if (why) { box.innerHTML = `<p>${esc(why)}</p>`; return; }
      if (tab === 'past') {
        box.innerHTML = a.past.length ? `<table class="mcc-table">${a.past.map((p) => `<tr><td class="place p${p.place}">${p.place}</td><td>${esc(GAMES[p.game]?.name ?? p.game)}</td><td>${esc(GAMES[p.game]?.maps.find((m) => m.id === p.map)?.name ?? '')}</td><td>${p.draw ? 'Draw' : p.won ? 'Won' : 'Lost'}</td><td>${p.ticks ? clock(p.ticks) : p.game === 'hole_in_the_wall' ? `${p.score} points` : `${p.kills} out`}</td><td>${new Date(p.at).toLocaleDateString()}</td></tr>`).join('')}</table>` : '<p>No match played yet.</p>';
        return;
      }
      const g = GAMES[tab], s = a.games[tab] ?? noStats(), row = (k: string, v: string | number) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`;
      box.innerHTML = `<h3 style="color:${ACCENT[tab]}">${esc(g.name)}</h3><table class="mcc-table two">${row('Matches', s.played)}${row('Wins', s.wins)}${row('Losses', s.losses)}${s.draws ? row('Draws', s.draws) : ''}${row('Best winning streak', s.bestStreak)}${TIMED.includes(tab) || tab === 'hole_in_the_wall' ? '' : row(tab === 'parkour_tag' ? 'Tags' : 'Eliminations', s.kills)}${TIMED.includes(tab) ? row('Finished', s.finishes) + row('Not finished', s.missed) : (tab === 'hole_in_the_wall' ? row('Walls got past', s.finishes) : '') + row(tab === 'parkour_tag' ? 'Times tagged' : tab === 'hole_in_the_wall' ? 'Times pushed off' : 'Times out', s.deaths)}${row('Points', s.points)}${Object.entries(s.best).map(([m, t]) => row(`Best time, ${esc(g.maps.find((x) => x.id === m)?.name ?? m)}`, clock(t))).join('')}</table>`;
    };
    for (const b of el.querySelectorAll<HTMLElement>('[data-tab]')) b.addEventListener('click', () => { tab = b.dataset.tab as typeof tab; draw(); });
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.home());
    draw();
  }

  /** The best times on each map of a race. */
  async records(id: GameId, map = GAMES[id].maps[0].id): Promise<void> {
    const g = GAMES[id], inside = !!this.port;
    let rows: { name: string; ticks: number }[] = [], why = '';
    try { rows = (await (this.port ?? this.own).records(id, map)).rows; } catch (e) { why = e instanceof Error ? e.message : String(e); }
    const el = this.menus.show(`<h2>Best Times: ${esc(g.name)}</h2>
      <div class="mcc-tabs">${g.maps.map((m) => `<button class="btn ${m.id === map ? 'chosen' : ''}" data-map="${m.id}">${esc(m.name)}</button>`).join('')}</div>
      <div class="mcc-stats" data-testid="mcc-records">${why ? `<p>${esc(why)}</p>` : rows.length ? `<table class="mcc-table">${rows.map((r, i) => `<tr><td class="place p${i + 1}">${i + 1}</td><td>${nameOf(r.name)}</td><td><b>${clock(r.ticks)}</b></td></tr>`).join('')}</table>` : '<p>Nobody has finished this one yet.</p>'}</div>
      <button class="btn" data-action="back">Back</button>`, { outside: !inside, dim: inside, id: 'mcc-records' });
    for (const b of el.querySelectorAll<HTMLElement>('[data-map]')) b.addEventListener('click', () => void this.records(id, b.dataset.map));
    el.querySelector('[data-action=back]')!.addEventListener('click', () => this.setup(id));
  }
}
/** Games where the time counts. */
const TIMED: readonly GameId[] = GAME_IDS.filter((g) => GAMES[g].counts === 'time');
