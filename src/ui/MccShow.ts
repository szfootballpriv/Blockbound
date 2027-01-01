import type { SoundName } from '../audio/names';
import { GAMES, TEAMS, type TeamId } from '../mcc/games';
import { clock } from '../mcc/stats';
import type { How, MatchViewM, News, ResultRow, Who } from '../mcc/view';
import { itemIcon } from './icons';
import { mccIcon, mccImg, type MccIcon } from './mccIcons';
import { esc } from './Menus';

/** `[BOT] Ash`: the tag small and grey, so that names line up. */
export const nameOf = (s: string): string => { const m = /^\[BOT\] (.*)$/.exec(s); return m ? `<small>BOT</small>${esc(m[1])}` : esc(s); };
/** Results too long for a list of everybody: one row for each team, or nothing when everybody fits. */
export const MANY = 12;
export function byTeam(r: readonly ResultRow[]): { team: TeamId; place: number; score: number; kills: number; all: ResultRow[] }[] | null {
  const teams = new Map<TeamId, ResultRow[]>();
  for (const o of r) teams.set(o.team, [...(teams.get(o.team) ?? []), o]);
  if (r.length <= MANY || teams.size === r.length) return null;
  const sum = (a: ResultRow[], k: 'score' | 'kills') => a.reduce((n, o) => n + o[k], 0);
  return [...teams].map(([team, all]) => ({ team, place: Math.min(...all.map((o) => o.place)), score: sum(all, 'score'), kills: sum(all, 'kills'), all })).sort((a, b) => a.place - b.place || b.score - a.score);
}
const inColour = (w: Who): string => `<b style="color:${TEAMS[w.team].css}">${nameOf(w.name)}</b>`;
export const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

const ICON: Record<How, MccIcon> = { killed: 'sword', tagged: 'hand', eliminated: 'sword', 'knocked out': 'boot', fell: 'down' };
/** What was said longer ago than this is no news to whoever comes (back) in. Ticks. */
const STALE = 45;
const FEED_MS = 6500, KILL_MS = 2100, GAIN_MS = 1500, STRIP_MS = 1900;

/**
 * How the minigames are presented, the same in all seven: who one has just
 * put out, right under the crosshair; points as they are earned; a banner
 * for what everybody should notice; the title of the game, the count, how
 * a round ended; and the sweep of colour from one round to the next.
 * Everything comes from the news of the match, each of which has a number,
 * and none is shown twice, not even after a lost connection.
 */
export class MccShow {
  /** The newest number seen of each match. */
  private seen = new Map<string, number>();
  private called = new Map<string, number>();
  private lines: { html: string; until: number }[] = [];
  private feedKey = '';
  private strips: { html: string; team: string }[] = [];
  private stripUntil = 0;
  private callUntil = 0;
  private combo = 0; private comboUntil = 0;
  private cover: 'off' | 'shut' | 'open' = 'off'; private coverAt = 0;
  private phase = '';
  private heard = new Map<string, number>();
  /** Counted for the tests: everything that was put on the screen. */
  readonly shown: { what: string; text: string }[] = [];
  onSound: (name: SoundName, volume: number, pitch: number) => void = () => undefined;

  constructor(private readonly el: { kills: HTMLElement; coins: HTMLElement; gains: HTMLElement; strip: HTMLElement; call: HTMLElement; feed: HTMLElement; wipe: HTMLElement }) {}

  /** Nothing of a match on the screen any more. (What was seen stays known.) */
  clear(): void {
    for (const e of [this.el.kills, this.el.coins, this.el.gains, this.el.feed]) e.replaceChildren();
    this.lines = []; this.feedKey = ''; this.strips = []; this.stripUntil = this.callUntil = 0; this.combo = 0;
    this.el.strip.className = 'm-strip'; this.el.strip.replaceChildren();
    this.el.call.className = 'call'; this.el.call.replaceChildren(); this.calling(false);
    this.el.wipe.className = 'm-wipe'; this.cover = 'off'; this.phase = '';
  }

  update(m: MatchViewM, tick: number, me: string, now: number): void {
    this.sweep(m, now);
    this.shout(m, tick, now);
    let last = this.seen.get(m.key);
    if (last === undefined) last = Math.max(0, ...m.news.filter((o) => tick - o.at > STALE).map((o) => o.n));
    for (const o of m.news) if (o.n > last) { last = o.n; this.tell(o, m, me, now); }
    this.seen.set(m.key, last);
    if (this.seen.size > 40) this.seen.delete(this.seen.keys().next().value!);
    this.feed(now);
    this.banner(now);
    this.lamp(m.phase === 'play' && !m.race?.done ? m.race?.light ?? '' : '');
  }
  /** Red light, green light: each has its own sound, and the edge of the screen says it too. */
  private light = '';
  private lamp(is: string): void {
    if (is === this.light) return;
    const was = this.light;
    this.light = is;
    const root = this.el.wipe.parentElement!;
    root.dataset.light = is;
    if (!is || (!was && is === 'green')) return;
    this.log('light', is);
    if (is === 'red') { this.sound('block.note_block.bass', 0.9, 0.8); this.sound('block.note_block.bass', 0.9, 0.6, 110); } else this.sound('block.note_block.pling', 0.7, is === 'green' ? 1.8 : 1.1);
  }

  // --- One piece of news ------------------------------------------------------------------

  private tell(o: News, m: MatchViewM, me: string, now: number): void {
    const pts = o.pts ? `<em>+${o.pts}${mccImg('coin')}</em>` : '', up = !!m.you?.up;
    switch (o.what) {
      case 'line': this.line(this.coloured(o.text ?? '', m), now); return;
      case 'out': {
        const w = o.who!, by = o.by, fell = !by && o.how === 'fell';
        this.line(`${mccImg(ICON[o.how!], '#ffffff')}${inColour(w)} ${fell ? 'fell' : `was ${o.how}`}${by ? ` by ${inColour(by)}` : ''} ${pts}`, now);
        if (by?.id === me) this.kill(o, w, now);
        // Whoever looks on sees each of them as well, only smaller.
        else if (!up && w.id !== me && m.phase === 'play') this.push(`${mccImg(ICON[o.how!])}${inColour(w)} <span>${fell ? 'fell' : o.how}</span>`, TEAMS[w.team].css, now);
        return;
      }
      case 'points': this.gain(o.pts ?? 0, o.text ?? '', now); return;
      case 'stage': this.big('stage', o.text ?? '', o.sub ?? '', '#7dff5a', now); this.sound('block.note_block.chime', 0.7, 1.2); this.sound('block.note_block.chime', 0.6, 1.6, 110); if (o.pts) this.gain(o.pts, '', now); return;
      case 'finish': {
        const w = o.who!, words = `${nth(o.place ?? 1)}${o.ticks ? ` &middot; ${clock(o.ticks)}` : ''}`;
        this.line(`${mccImg('flag')}${inColour(w)} finished ${words} ${pts}`, now);
        if (w.id === me) { this.big('finish', `${nth(o.place ?? 1)} place`, `${o.ticks ? clock(o.ticks) : ''}${this.beats(o.ticks ?? 0) ? ' \u00b7 New best time!' : ''}`, '#ffd84a', now); this.sound('match.round_won', 0.7, 1); this.burst(16); if (o.pts) this.gain(o.pts, 'Finished', now); }
        else if (o.place === 1 || !up) this.push(`${mccImg('flag')}${inColour(w)} <span>finished ${words}</span>`, TEAMS[w.team].css, now);
        return;
      }
      case 'big': {
        const c = o.team ? TEAMS[o.team].css : '#ffffff';
        this.push(`<b style="color:${c}">${esc(o.text ?? '')}</b>${o.sub ? `<span>${this.coloured(o.sub, m)}</span>` : ''}`, c, now);
        if (o.tone === 'alarm') { this.sound('block.bell.use', 0.8, 0.8); this.sound('block.bell.use', 0.6, 0.8, 380); } else if (o.tone === 'sky') { this.sound('block.beacon.activate', 0.7, 1.2); this.sound('block.note_block.chime', 0.6, 1.5, 160); } else this.sound('block.note_block.bell', 0.5, 1);
        return;
      }
    }
  }
  private coloured(text: string, m: MatchViewM): string {
    let h = esc(text);
    for (const r of m.rows) if (h.includes(esc(r.name))) h = h.split(esc(r.name)).join(`<b style="color:${TEAMS[r.team].css}">${nameOf(r.name)}</b>`);
    return h;
  }

  /** The name of whoever one has just put out. */
  private kill(o: News, w: Who, now: number): void {
    const c = TEAMS[w.team].css, d = document.createElement('div');
    this.combo = now < this.comboUntil ? this.combo + 1 : 1;
    this.comboUntil = now + 6000;
    d.className = 'kill'; d.style.setProperty('--team', c); d.dataset.testid = 'mcc-kill'; d.dataset.n = String(o.n);
    d.innerHTML = `<span class="verb">${o.how!.toUpperCase()}${this.combo > 1 ? `<u>x${this.combo}</u>` : ''}</span><div class="nm">${mccImg(ICON[o.how!])}${mccImg('shield', c)}<b>${nameOf(w.name)}</b></div>${o.pts || o.left !== undefined ? `<span class="pts">${o.pts ? `+${o.pts}${mccImg('coin')}` : ''}${o.left ? `<i>${o.left} left</i>` : ''}</span>` : ''}`;
    // The newest on top; not more than two at a time.
    while (this.el.kills.childElementCount > 1) this.el.kills.lastElementChild!.remove();
    this.el.kills.prepend(d);
    setTimeout(() => d.remove(), KILL_MS);
    this.log('kill', `${o.how} ${w.name}`);
    this.burst(o.pts ? 12 : 7);
    const up = Math.min(5, this.combo - 1) * 2;
    this.sound('block.note_block.pling', 0.55, 2 ** ((up - 4) / 12)); this.sound('block.note_block.pling', 0.55, 2 ** ((up + 3) / 12), 90);
  }
  /** Coins fly up and fall. */
  private burst(n: number): void {
    const f = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i'), a = (i / n - 0.5) * 2.6 + (Math.random() - 0.5) * 0.4, far = 26 + Math.random() * 40;
      c.style.cssText = `--x:${(Math.sin(a) * far).toFixed(1)};--y:${(-34 - Math.random() * 46).toFixed(1)};--s:${(0.55 + Math.random() * 0.75).toFixed(2)};animation-delay:${(Math.random() * 0.08).toFixed(3)}s`;
      f.appendChild(c);
    }
    this.el.coins.style.setProperty('--a', `url(${mccIcon('coin')})`); this.el.coins.style.setProperty('--b', `url(${mccIcon('coin2')})`); this.el.coins.style.setProperty('--c', `url(${mccIcon('coin3')})`);
    const all = [...f.children];
    this.el.coins.appendChild(f);
    setTimeout(() => all.forEach((e) => e.remove()), 1250);
  }

  /** Their own best time on this map so far: 0 for none yet, null while nobody knows. */
  best: number | null = null;
  private beats(t: number): boolean { if (this.best === null || !t || (this.best && t >= this.best)) return false; this.best = t; return true; }
  private gain(n: number, why: string, now: number): void {
    if (n <= 0) return;
    void now;
    const d = document.createElement('div');
    d.className = `gain ${n >= 40 ? 'much' : ''}`; d.dataset.testid = 'mcc-gain';
    d.innerHTML = `<b>+${n}</b>${mccImg('coin')}<span>${esc(why)}</span>`;
    while (this.el.gains.childElementCount > 2) this.el.gains.firstElementChild!.remove();
    this.el.gains.appendChild(d);
    setTimeout(() => d.remove(), GAIN_MS);
    this.log('points', `+${n} ${why}`);
    if (n >= 40) { this.sound('entity.player.levelup', 0.45, 1.3); this.burst(10); } else this.sound('entity.experience_orb.pickup', 0.3, 1.1);
  }

  // --- Banners, one after the other ------------------------------------------------------------

  private push(html: string, team: string, now: number): void { this.strips.push({ html, team }); if (this.strips.length > 4) this.strips.shift(); this.banner(now); }
  private banner(now: number): void {
    const e = this.el.strip;
    if (now < this.stripUntil) return;
    const next = this.strips.shift();
    if (!next) { if (e.classList.contains('on')) e.className = 'm-strip'; return; }
    this.stripUntil = now + (this.strips.length > 1 ? STRIP_MS * 0.55 : STRIP_MS);
    e.style.setProperty('--team', next.team);
    e.innerHTML = `<div>${next.html}</div>`;
    this.log('strip', e.textContent ?? '');
    this.again(e, 'm-strip on');
  }
  private line(html: string, now: number): void { this.lines.push({ html, until: now + FEED_MS }); if (this.lines.length > 24) this.lines.shift(); }
  private feed(now: number): void {
    const live = this.lines.filter((l) => l.until > now).slice(-6), key = live.map((l) => l.until + l.html).join();
    if (key === this.feedKey) return;
    this.feedKey = key;
    this.el.feed.innerHTML = live.map((l) => `<div>${l.html}</div>`).join('');
  }

  // --- The words across the middle ---------------------------------------------------------------

  private shout(m: MatchViewM, tick: number, now: number): void {
    const c = m.call, was = this.called.get(m.key);
    if (c.n && c.n !== was) {
      this.called.set(m.key, c.n);
      if (this.called.size > 40) this.called.delete(this.called.keys().next().value!);
      // (Said before one came in: only what still holds.)
      if (was !== undefined || tick - c.at < STALE) this.say(m, now);
    }
    if (this.callUntil && now >= this.callUntil) { this.callUntil = 0; this.el.call.className = 'call'; this.el.call.replaceChildren(); this.calling(false); }
  }
  private say(m: MatchViewM, now: number): void {
    const c = m.call, e = this.el.call, col = c.team ? TEAMS[c.team].css : '#ffffff';
    e.style.setProperty('--team', col);
    this.log(c.kind || 'info', `${c.big} ${c.sub}`.trim());
    const letters = (t: string) => [...t].map((ch, i) => `<s style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</s>`).join('');
    const big = (h: string, sub = esc(c.sub)) => `<div class="big">${h}</div><div class="sub">${sub}</div>`;
    let ms = 2600, html = big(esc(c.big));
    if (c.kind === 'title') {
      const sides = m.teams?.map((t) => `<b style="color:${TEAMS[t.id].css}">${mccImg('shield', TEAMS[t.id].css)}${TEAMS[t.id].name}</b>`).join('<i>VS</i>') ?? '';
      ms = 4200;
      html = `<div class="band"></div><img class="pic" src="${itemIcon(`blockbound:${GAMES[m.game].icon}`)}" alt=""><div class="big">${letters(c.big)}</div><div class="sub">${esc(c.sub)}${m.rounds > 1 ? ` <i>&middot;</i> ${m.rounds} rounds` : ''}</div>${m.teams && m.teams.length <= 4 ? `<div class="vs">${sides}</div>` : ''}`;
      this.sound('ui.toast.in', 0.9, 1);
    } else if (c.kind === 'count') { ms = 1000; html = `<div class="ring n${esc(c.big)}"></div>${big(esc(c.big))}`; }
    else if (c.kind === 'go') { ms = 900; html = `<div class="ring go"></div>${big(esc(c.big))}`; }
    else if (c.kind === 'won' || c.kind === 'lost' || c.kind === 'draw') {
      const end = m.phase === 'done', win = c.kind === 'won';
      ms = end ? 5200 : 3300;
      html = `<div class="band"></div>${end && win ? `<div class="confetti">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${((i * 37) % 100) - 50};--d:${((i * 53) % 90) / 100}s;--c:${['#ffd84a', col, '#ffffff', '#7dff5a'][i % 4]}"></i>`).join('')}</div>` : ''}${end && win ? mccImg('crown') : ''}<div class="big">${end ? letters(c.big) : esc(c.big)}</div><div class="sub">${esc(c.sub)}</div>`;
      if (win) this.burst(end ? 22 : 14);
    } else if (c.kind === 'out') { ms = 2400; html = `${mccImg('skull')}${big(esc(c.big))}`; }
    else if (c.big === '') ms = 1800;
    e.innerHTML = html;
    this.callUntil = now + ms;
    e.style.setProperty('--ms', `${ms}ms`);
    this.again(e, `call on ${c.kind || 'info'}${m.phase === 'done' ? ' end' : ''}`);
    this.calling(c.kind !== 'count' && c.kind !== 'go');
  }
  /** The line that says what to do makes way for something big. */
  private calling(on: boolean): void { this.el.call.parentElement!.classList.toggle('calling', on); }
  /** The same place for a checkpoint and a finish of one's own. */
  private big(kind: string, text: string, sub: string, colour: string, now: number): void {
    const e = this.el.call;
    e.style.setProperty('--team', colour);
    e.innerHTML = `<div class="big">${esc(text)}</div><div class="sub">${esc(sub)}</div>`;
    const ms = kind === 'stage' ? 1500 : 3000;
    e.style.setProperty('--ms', `${ms}ms`);
    this.callUntil = now + ms;
    this.log(kind, `${text} ${sub}`.trim());
    this.again(e, `call on ${kind}`);
    this.calling(true);
  }

  // --- From one round to the next -------------------------------------------------------------------

  /** Colour sweeps over the screen just before everybody is somewhere else, and away once they are there. */
  private sweep(m: MatchViewM, now: number): void {
    const e = this.el.wipe, was = this.phase, new_ = `${m.phase}${m.round}`;
    this.phase = m.phase;
    const shut = (words: string) => { e.style.setProperty('--team', m.you ? TEAMS[m.you.team].css : '#ffd84a'); e.innerHTML = `<b></b><b></b><b></b><em><img src="${itemIcon(`blockbound:${GAMES[m.game].icon}`)}" alt=""></em><span>${words}</span>`; this.again(e, 'm-wipe shut'); this.cover = 'shut'; this.coverAt = now; };
    void new_;
    if (this.cover !== 'shut' && m.phase === 'over' && m.left !== null && m.left <= 9) shut('');
    else if (was === 'over' && m.phase === 'ready') { if (this.cover !== 'shut') shut(''); e.querySelector('span')!.innerHTML = `<small>Next map</small>${esc(m.call.sub)}`; }
    // (Comes in from the lobby: shut at once.)
    else if (was === 'ready' && m.phase === 'count' && this.cover !== 'shut') { shut(''); e.classList.add('now'); }
    if (this.cover === 'shut' && ((m.phase !== 'over' && m.phase !== 'ready' && now - this.coverAt > 380) || now - this.coverAt > 9000)) { this.again(e, 'm-wipe open'); this.cover = 'open'; this.coverAt = now; }
    else if (this.cover === 'open' && now - this.coverAt > 600) { e.className = 'm-wipe'; e.replaceChildren(); this.cover = 'off'; }
  }

  // --- Small things ------------------------------------------------------------------------------------

  /** An animation from its beginning, though it has just run. */
  private again(e: HTMLElement, cls: string): void { e.className = cls.split(' ')[0]; void e.offsetWidth; e.className = cls; }
  private log(what: string, text: string): void { this.shown.push({ what, text: text.replace(/\s+/g, ' ').trim() }); if (this.shown.length > 200) this.shown.shift(); }
  /** One of a kind at a time, so that a lot at once is no noise. */
  private sound(name: SoundName, volume: number, pitch: number, after = 0): void {
    if (after) { setTimeout(() => this.onSound(name, volume, pitch), after); return; }
    const now = performance.now();
    if (now - (this.heard.get(name) ?? -999) < 130) return;
    this.heard.set(name, now);
    this.onSound(name, volume, pitch);
  }
}
