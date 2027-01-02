import { KIND_NAMES, WorldSetup } from './WorldSetup';
import { DIFFICULTIES } from '../game/protocol';
import { COMMAND_NAMES, HOUSE, LEVELS, REACHES, type Reach } from '../commands/names';
import type { Online } from '../net/Online';
import { HAIRS, LIMITS, SERVER_MODES, SHIRTS, SKINS, type Audience, type JoinInfo, type MemberInfo, type OwnProfile, type OwnSkin, type Outfit, type Privacy, type PublicProfile, type ServerInfo, type ServerMode, type ServerRules, type TalkLine, type WorldInfo } from '../net/wire';
import { hairColour, shirtColour, skinColour } from '../engine/player/playerModel';
import type { MatchSetup } from '../pvp/kit';
import { GAMES, GAME_IDS } from '../mcc/games';
import { playable } from '../mcc/games/index';
import { itemIcon } from './icons';
import { DIFFICULTY_NAMES, esc, type Menus } from './Menus';
import { PlayerPreview } from './PlayerPreview';
import { skinFace } from './SkinMenus';
import type { Skin } from '../skin/skin';

export interface OnlineActions {
  /** Go and play there. */
  play(id: string, password?: string): void;
  /** Settle the kit of an arena server with the match screen, then come back. */
  arenaSetup(setup: MatchSetup | undefined, done: (s: MatchSetup) => void): void;
  title(): void;
  /** The Skins screens, and what is worn. */
  skins(back: () => void): void;
  worn(): Skin | null;
  /** Back from a screen opened in the game. */
  game(): void;
  /** Write to someone. */
  message(username: string): void;
}

type Tab = 'servers' | 'mine' | 'friends' | 'profile';
const MODE_NAMES: Record<ServerMode, string> = { survival: 'Survival', lifesteal: 'Lifesteal', hardcore: 'Hardcore', creative: 'Creative', arena: 'PvP Practice', mcc: 'MCC Minigames' };
const NOTES: Partial<Record<ServerMode, string>> = {
  lifesteal: 'Kill a player and take one of their hearts. Everyone starts with 10, the most is 20, and at 0 you are banned.',
  hardcore: 'Hard difficulty and one life. Whoever dies can only watch.',
  mcc: `A lobby with the MCC games${GAME_IDS.every(playable) ? ': Battle Box, Parkour Tag, Sky Battle, Parkour Warrior, TGTTOS, Survival Games and Hole in the Wall' : `. Ready to play: ${GAME_IDS.filter(playable).map((g) => GAMES[g].name).join(', ')}. The others are being built`}. Bots fill the free places.`,
};
const MODE_ICONS: Record<ServerMode, string> = { survival: 'blockbound:grass_block', lifesteal: 'blockbound:enchanted_golden_apple', hardcore: 'blockbound:wither_skeleton_skull', creative: 'blockbound:bricks', arena: 'blockbound:diamond_sword', mcc: 'blockbound:slime_ball' };
const AUDIENCE: Record<Audience, string> = { everyone: 'Everyone', friends: 'Friends', nobody: 'Nobody' };
const next = <T>(all: readonly T[], v: T): T => all[(all.indexOf(v) + 1) % all.length];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function ago(t: number, now = Date.now()): string {
  const m = Math.floor((now - t) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${plural(m, 'minute')} ago` : m < 1440 ? `${plural(Math.floor(m / 60), 'hour')} ago` : m < 43_200 ? `${plural(Math.floor(m / 1440), 'day')} ago` : new Date(t).toLocaleDateString();
}
function playTime(s: number): string { const m = Math.floor(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; }
/** Bars like vanilla's server list: five for a quick connection. */
export function bars(ping: number): string { const n = ping <= 0 ? 0 : ping < 80 ? 5 : ping < 150 ? 4 : ping < 250 ? 3 : ping < 500 ? 2 : 1; return `<span class="bars b${n}" title="${Math.round(ping)} ms"><i></i><i></i><i></i><i></i><i></i></span>`; }
const css = (c: readonly number[]) => `rgb(${c.join(',')})`;
/** A small face in someone's colours. */
export function face(o: Outfit): string {
  const s = o.own?.id ? faces.skin(o.own) : null;
  // (One that has to be fetched first is put in wherever it is wanted once it is here.)
  if (s instanceof Promise) void s.then((k) => { if (k) for (const e of document.querySelectorAll<HTMLElement>(`.face[data-own="${o.own!.id}"]`)) { e.classList.add('own'); e.style.backgroundImage = `url(${skinFace(k)})`; } });
  else if (s) return `<span class="face own" style="background-image:url(${skinFace(s)})"></span>`;
  return `<span class="face"${s ? ` data-own="${o.own!.id}"` : ''} style="--skin:${css(skinColour(o.skin))};--hair:${css(hairColour(o.hair))};--shirt:${css(shirtColour(o.shirt))}"></span>`;
}
/** Where skins of players' own come from. */
export const faces: { skin: (own: OwnSkin) => Skin | null | Promise<Skin | null> } = { skin: () => null };

/** Every screen of the multiplayer part: logging in, servers, friends, profile, and running a server. */
export class OnlineMenus {
  private tab: Tab = 'servers';
  private query = '';
  private mode: ServerMode | '' = '';
  private sort: 'players' | 'new' | 'name' = 'players';
  private page = 0;
  /** Opened from the pause menu: screens are seen through, and lead back there. */
  private inGame = false;
  private redraw: (() => void) | null = null;
  private preview: PlayerPreview | null = null;
  /** A server to go to once logged in (from an invitation link). */
  goal: string | null = null;

  constructor(private menus: Menus, private online: Online, private act: OnlineActions) {}

  /** Friends, invitations or players changed. */
  changed(): void { if (['net-lobby', 'net-players', 'net-talk'].includes(this.menus.screen ?? '')) this.redraw?.(); }

  // --- Small helpers -----------------------------------------------------------------------------

  private show(html: string, id: string): HTMLDivElement {
    this.redraw = null;
    const el = this.menus.show(html, { outside: !this.inGame, dim: this.inGame, id });
    el.classList.add('net');
    // What is typed stays in its field; Enter presses the screen's main button.
    el.addEventListener('keydown', (e) => {
      if (!(e.target instanceof HTMLInputElement)) return;
      e.stopPropagation();
      if (e.key === 'Enter') { const b = e.target.closest('[data-form]')?.querySelector<HTMLButtonElement>('[data-main]') ?? el.querySelector<HTMLButtonElement>('[data-main]'); if (b && !b.disabled) b.click(); }
      if (e.key === 'Escape') e.target.blur();
    });
    return el;
  }
  /** A press of a button that asks the server for something: the button waits, and what goes wrong is told below. */
  private on(el: HTMLElement, action: string, f: (b: HTMLButtonElement) => unknown): void {
    for (const b of el.querySelectorAll<HTMLButtonElement>(`[data-action="${action}"]`)) b.addEventListener('click', () => void this.run(b, () => f(b)));
  }
  private async run(b: HTMLButtonElement | null, f: () => unknown): Promise<void> {
    const at = this.menus.root.firstElementChild;
    this.tell('');
    if (b) b.disabled = true;
    try { await f(); } catch (e) { if (this.menus.root.firstElementChild === at) this.tell(e instanceof Error ? e.message : String(e)); } finally { if (b?.isConnected) b.disabled = false; }
  }
  private tell(text: string, good = false): void {
    const el = this.menus.root.querySelector<HTMLElement>('.net-error');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('good', good);
  }
  private val(el: HTMLElement, name: string): string { return el.querySelector<HTMLInputElement>(`[name=${name}]`)!.value; }
  private field(name: string, label: string, more: { type?: string; value?: string; max?: number; hint?: string; auto?: string; place?: string } = {}): string {
    return `<div class="field"><label for="net-${name}">${esc(label)}</label><input id="net-${name}" name="${name}" type="${more.type ?? 'text'}" value="${esc(more.value ?? '')}" maxlength="${more.max ?? 64}" placeholder="${esc(more.place ?? '')}" autocomplete="${more.auto ?? 'off'}" autocapitalize="off" autocorrect="off" spellcheck="false">${more.hint ? `<div class="hint">${esc(more.hint)}</div>` : ''}</div>`;
  }
  /** Yes or no before something that cannot be taken back. */
  private confirm(title: string, text: string, yes: string, back: () => void, f: (typed: string) => unknown, ask?: { label: string; type?: string; max?: number }): void {
    const el = this.show(`<h2>${esc(title)}</h2><p class="mc-text net-text">${esc(text)}</p>${ask ? this.field('typed', ask.label, { type: ask.type, max: ask.max ?? 128, auto: ask.type === 'password' ? 'current-password' : 'off' }) : ''}
      <div class="net-error" role="alert"></div>
      <div class="btn-row"><button class="btn half" data-main data-action="yes">${esc(yes)}</button><button class="btn half" data-action="no">Cancel</button></div>`, 'net-confirm');
    this.on(el, 'yes', () => f(ask ? this.val(el, 'typed') : ''));
    this.on(el, 'no', back);
    el.querySelector('input')?.focus();
  }

  /** Do this to a server, then go on; but whoever went to another screen in the meantime (told that it stopped, say) is left there. */
  private async done(op: 'restartServer' | 'stopServer' | 'deleteServer', id: string, then: () => unknown): Promise<void> {
    const at = this.menus.root.firstElementChild;
    await this.online.ask(op, { id }, 40_000);
    if (!this.inGame && this.menus.root.firstElementChild === at) await then();
  }

  // --- Coming in -------------------------------------------------------------------------------------

  /** From the title screen: connect, then log in or straight to the servers. */
  async open(tab?: Tab): Promise<void> {
    this.inGame = false;
    if (tab) this.tab = tab;
    if (this.online.loggedIn) { this.arrived(); return; }
    const el = this.show('<div class="loading-text">Connecting to the multiplayer server...</div><p class="mc-text net-text" data-slow></p><button class="btn" data-action="cancel">Cancel</button>', 'net-connecting');
    // Free hosts let a server sleep when nobody plays, and take about a minute to wake it.
    const slow = setTimeout(() => { const p = el.querySelector('[data-slow]'); if (p) p.textContent = 'This is taking a while. The host may be waking the server up, which can take a minute.'; }, 4000);
    let left = false;
    this.on(el, 'cancel', () => { left = true; this.act.title(); });
    try {
      for (const from = performance.now(); ;) {
        try { await this.online.connect(); break; } catch (e) {
          // A sleeping host refuses at first; one that is not there at all refuses at once, every time.
          const waited = performance.now() - from;
          if (left || (e as { code?: string }).code !== 'offline' || waited > 75_000 || waited < 3000) throw e;
          await new Promise((go) => setTimeout(go, 3000));
          if (left) return;
        }
      }
      if (!left) { if (this.online.loggedIn) this.arrived(); else this.login(); }
    } catch (e) { if (!left) this.offline(e instanceof Error ? e.message : String(e)); } finally { clearTimeout(slow); }
  }
  private arrived(): void {
    const g = this.goal;
    this.goal = null;
    if (g) void this.server(g, () => this.lobby()); else this.lobby();
  }

  offline(why: string): void {
    this.inGame = false;
    const el = this.show(`<h2>Can't Connect</h2><p class="mc-text net-text">${esc(why)}</p>
      <p class="mc-text net-text grey">Multiplayer needs the BLOCKBOUND server program running somewhere. ${this.online.address ? `This page is looking for it at ${esc(this.online.address)}.` : 'This page does not know of one yet.'} Worlds in this browser work without it.</p>
      ${this.field('address', 'Server address', { value: this.online.custom ? this.online.address : '', place: this.online.address || 'game.example.com', max: 200 })}
      <div class="net-error" role="alert"></div>
      <button class="btn" data-main data-action="retry">Try Again</button><button class="btn" data-action="back">Back to Title</button>`, 'net-offline');
    this.on(el, 'retry', () => { this.online.setAddress(this.val(el, 'address')); return this.open(); });
    this.on(el, 'back', () => this.act.title());
  }

  login(message = ''): void {
    const el = this.show(`<h2>Log In</h2>
      <form data-form onsubmit="return false">${this.field('username', 'Username', { value: this.online.lastName, max: LIMITS.username.max, auto: 'username' })}
      ${this.field('password', 'Password', { type: 'password', max: LIMITS.password.max, auto: 'current-password' })}
      <div class="net-error" role="alert">${esc(message)}</div>
      <button type="button" class="btn" data-main data-action="go">Log In</button></form>
      <button class="btn" data-action="signup">Create an Account</button>
      <div class="btn-row"><button class="btn half" data-action="forgot">Forgot Password</button><button class="btn half" data-action="back">Cancel</button></div>`, 'net-login');
    this.on(el, 'go', async () => { await this.online.logIn(this.val(el, 'username'), this.val(el, 'password')); this.arrived(); });
    this.on(el, 'signup', () => this.signup());
    this.on(el, 'forgot', () => this.forgot());
    this.on(el, 'back', () => this.act.title());
    el.querySelector<HTMLInputElement>(this.online.lastName ? '[name=password]' : '[name=username]')!.focus();
  }

  private signup(): void {
    const { username, password } = LIMITS, el = this.show(`<h2>Create an Account</h2>
      <form data-form onsubmit="return false">${this.field('username', 'Username', { max: username.max, auto: 'username', hint: `${username.min}-${username.max} letters, digits or _. Everyone can see it, and it cannot be changed.` })}
      ${this.field('password', 'Password', { type: 'password', max: password.max, auto: 'new-password', hint: `At least ${password.min} characters. Use one you use nowhere else.` })}
      ${this.field('again', 'Password again', { type: 'password', max: password.max, auto: 'new-password' })}
      <div class="net-error" role="alert"></div>
      <button type="button" class="btn" data-main data-action="go">Create Account</button></form>
      <button class="btn" data-action="back">I Have an Account</button>
      <p class="mc-text net-text grey">No email or real name is asked for, or kept.</p>`, 'net-signup');
    this.on(el, 'go', async () => {
      if (this.val(el, 'password') !== this.val(el, 'again')) throw new Error('The two passwords are not the same.');
      this.code(await this.online.signUp(this.val(el, 'username'), this.val(el, 'password')));
    });
    this.on(el, 'back', () => this.login());
    el.querySelector('input')!.focus();
  }

  private forgot(): void {
    const el = this.show(`<h2>Choose a New Password</h2><p class="mc-text net-text">You need the recovery code you were shown when you made the account.</p>
      <form data-form onsubmit="return false">${this.field('username', 'Username', { value: this.online.lastName, max: LIMITS.username.max, auto: 'username' })}
      ${this.field('code', 'Recovery code', { max: 40, place: 'XXXXX-XXXXX-XXXXX-XXXXX' })}
      ${this.field('password', 'New password', { type: 'password', max: LIMITS.password.max, auto: 'new-password' })}
      <div class="net-error" role="alert"></div>
      <button type="button" class="btn" data-main data-action="go">Change Password</button></form><button class="btn" data-action="back">Back</button>`, 'net-forgot');
    this.on(el, 'go', async () => this.code(await this.online.recover(this.val(el, 'username'), this.val(el, 'code'), this.val(el, 'password'))));
    this.on(el, 'back', () => this.login());
  }

  /** The recovery code, shown this once. */
  private code(code: string): void {
    const el = this.show(`<h2>Your Recovery Code</h2><p class="mc-text net-text">Write this down and keep it safe. It is the only way back into your account if you forget your password, and it is shown only now.</p>
      <div class="net-code" data-testid="recovery-code">${esc(code)}</div>
      <button class="btn" data-action="copy">Copy</button><button class="btn" data-main data-action="done">I Have Written It Down</button>`, 'net-code');
    this.on(el, 'copy', (b) => this.copy(b, code));
    this.on(el, 'done', () => this.arrived());
  }
  private async copy(b: HTMLButtonElement, text: string): Promise<void> {
    const was = b.textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy it yourself'; }
    setTimeout(() => { b.textContent = was; }, 1500);
  }

  // --- The lobby ---------------------------------------------------------------------------------------

  lobby(tab: Tab = this.tab): void {
    this.tab = tab;
    const me = this.online.me;
    if (!me) { void this.open(); return; }
    const asks = () => this.online.social.invites.length + this.online.social.friends.filter((f) => f.status === 'asks').length + Object.values(this.online.social.unread ?? {}).reduce((s, n) => s + n, 0);
    const el = this.show(`
      <div class="net-head"><h2>Multiplayer</h2><div class="net-me">${face(me.outfit)}<span>${esc(me.tag)}</span><span data-ping></span></div></div>
      <div class="net-tabs" role="tablist">${([['servers', 'Servers'], ['mine', 'My Servers'], ['friends', 'Friends'], ['profile', 'Profile']] as const).map(([k, n]) => `<button class="btn" role="tab" aria-selected="${k === tab}" data-tab="${k}">${n}<b class="net-badge hidden"></b></button>`).join('')}</div>
      <div class="net-body" data-body></div>
      <div class="net-error" role="alert"></div>
      <div class="btn-row net-foot" data-foot></div>`, 'net-lobby');
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-tab]')) b.addEventListener('click', () => this.lobby(b.dataset.tab as Tab));
    const head = () => {
      el.querySelector('[data-ping]')!.innerHTML = bars(this.online.ping);
      const badge = el.querySelector('[data-tab=friends] .net-badge')!, n = asks();
      badge.textContent = String(n);
      badge.classList.toggle('hidden', !n);
    };
    head();
    const body = el.querySelector<HTMLElement>('[data-body]')!, foot = el.querySelector<HTMLElement>('[data-foot]')!;
    if (tab === 'servers') this.serversTab(body, foot);
    if (tab === 'mine') this.mineTab(body, foot);
    if (tab === 'friends') this.friendsTab(body, foot, () => this.lobby('friends'));
    if (tab === 'profile') this.profileTab(body, foot, me);
    const inner = this.redraw as (() => void) | null;
    this.redraw = () => { head(); inner?.(); };
  }
  private leaveLobby(): void { if (this.inGame) this.act.game(); else this.act.title(); }

  private entry(s: ServerInfo): string {
    const state = s.state === 'stopped' ? '<em class="off">Stopped</em>' : `<em>${s.online}/${s.capacity}</em>`;
    return `<div class="world-entry net-server" tabindex="0" data-server="${esc(s.id)}"><img src="${itemIcon(MODE_ICONS[s.rules.mode])}" alt="">
      <div class="mid"><div class="name">${s.visibility === 'private' ? '<span class="lock" title="Private"></span>' : ''}${esc(s.name)}</div><div class="meta">${esc(s.description || `A ${MODE_NAMES[s.rules.mode]} server`)}</div>
      <div class="meta dim">${MODE_NAMES[s.rules.mode]}${s.rules.mode === 'survival' || s.rules.mode === 'lifesteal' ? `, ${DIFFICULTY_NAMES[s.rules.difficulty]}` : ''}${(s.rules.mode === 'survival' || s.rules.mode === 'hardcore') && s.rules.pvp ? ', PvP' : ''} &middot; ${s.role === 'owner' ? 'Yours' : `by ${esc(s.owner)}`}${s.role === 'admin' ? ' &middot; Administrator' : ''}${s.visited ? ` &middot; joined ${ago(s.visited)}` : ''}</div></div>
      <div class="right">${state}${s.state === 'running' ? '<span class="lamp on" title="Running"></span>' : s.state === 'asleep' ? '<span class="lamp" title="Starts when someone joins"></span>' : '<span class="lamp off" title="Stopped"></span>'}</div></div>`;
  }
  /** A list one can choose from; twice to go in. */
  private pickable(list: HTMLElement, all: ServerInfo[], chosen: (s: ServerInfo | null) => void, open: (s: ServerInfo) => void): void {
    for (const e of list.querySelectorAll<HTMLElement>('[data-server]')) {
      const s = all.find((x) => x.id === e.dataset.server)!;
      const pick = () => { list.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected')); e.classList.add('selected'); chosen(s); };
      e.addEventListener('click', pick);
      e.addEventListener('focus', pick);
      e.addEventListener('dblclick', () => open(s));
      e.addEventListener('keydown', (k) => { if (k.key === 'Enter') open(s); });
    }
  }
  private enter(s: ServerInfo): void {
    // Whoever is no member of a server with a password is asked for it first.
    if (s.password && !s.role) this.askPassword(s.id, s.name); else this.act.play(s.id);
  }
  askPassword(id: string, name: string, wrong = ''): void {
    const el = this.show(`<h2>${esc(name)}</h2><p class="mc-text net-text">This server has a password.</p>
      <form data-form onsubmit="return false">${this.field('password', 'Password', { type: 'password', max: LIMITS.serverPassword })}<div class="net-error" role="alert">${esc(wrong)}</div>
      <div class="btn-row"><button type="button" class="btn half" data-main data-action="go">Join Server</button><button type="button" class="btn half" data-action="back">Cancel</button></div></form>`, 'net-password');
    this.on(el, 'go', () => this.act.play(id, this.val(el, 'password')));
    this.on(el, 'back', () => this.lobby());
    el.querySelector('input')!.focus();
  }

  private serversTab(body: HTMLElement, foot: HTMLElement): void {
    body.innerHTML = `<div class="net-tools"><input name="query" type="text" class="inv-search" placeholder="Search servers" value="${esc(this.query)}" maxlength="40" aria-label="Search servers">
      <button class="btn" data-action="mode"></button><button class="btn" data-action="sort"></button><button class="btn" data-action="refresh">Refresh</button></div>
      <div class="world-list net-list" data-testid="server-list"></div><div class="net-pages"></div>`;
    foot.innerHTML = '<button class="btn" data-action="join" disabled>Join Server</button><button class="btn" data-action="details" disabled>Details...</button><button class="btn" data-action="code">Join by Code...</button><button class="btn" data-action="create">Create Server...</button><button class="btn" data-action="back">Back</button>';
    const list = body.querySelector<HTMLElement>('.net-list')!, join = foot.querySelector<HTMLButtonElement>('[data-action=join]')!, details = foot.querySelector<HTMLButtonElement>('[data-action=details]')!, modeB = body.querySelector<HTMLElement>('[data-action=mode]')!, sortB = body.querySelector<HTMLElement>('[data-action=sort]')!;
    let picked: ServerInfo | null = null, asked = 0;
    const choose = (s: ServerInfo | null) => { picked = s; join.disabled = details.disabled = !s; };
    const load = async (quiet = false) => {
      const mine = ++asked;
      modeB.textContent = `Mode: ${this.mode ? MODE_NAMES[this.mode] : 'All'}`;
      sortB.textContent = `Sort: ${{ players: 'Most Players', new: 'Newest', name: 'Name' }[this.sort]}`;
      if (!quiet) { choose(null); list.innerHTML = '<div class="world-empty">Looking for servers...</div>'; }
      const r = await this.online.ask<{ servers: ServerInfo[]; total: number }>('servers', { query: this.query, mode: this.mode || undefined, sort: this.sort, page: this.page });
      if (mine !== asked || !list.isConnected) return;
      const was = picked?.id;
      list.innerHTML = r.servers.map((s) => this.entry(s)).join('') || `<div class="world-empty">${this.query || this.mode ? 'No public server matches that.' : 'No public servers yet. Create the first one!'}</div>`;
      this.pickable(list, r.servers, choose, (s) => this.enter(s));
      const again = r.servers.find((s) => s.id === was);
      choose(again ?? null);
      if (again) list.querySelector(`[data-server="${again.id}"]`)?.classList.add('selected');
      const pages = Math.ceil(r.total / 20), p = body.querySelector<HTMLElement>('.net-pages')!;
      p.innerHTML = pages > 1 ? `<button class="btn" data-action="prev" ${this.page ? '' : 'disabled'}>&lt;</button><span class="mc-text">Page ${this.page + 1} of ${pages}</span><button class="btn" data-action="next" ${this.page < pages - 1 ? '' : 'disabled'}>&gt;</button>` : '';
      this.on(p, 'prev', () => { this.page--; return load(); });
      this.on(p, 'next', () => { this.page++; return load(); });
    };
    let typing = 0;
    const q = body.querySelector<HTMLInputElement>('[name=query]')!;
    q.addEventListener('input', () => { clearTimeout(typing); typing = window.setTimeout(() => { this.query = q.value; this.page = 0; void this.run(null, load); }, 300); });
    this.on(body, 'mode', () => { this.mode = next(['', ...SERVER_MODES], this.mode); this.page = 0; return load(); });
    this.on(body, 'sort', () => { this.sort = next(['players', 'new', 'name'] as const, this.sort); this.page = 0; return load(); });
    this.on(body, 'refresh', () => load());
    this.on(foot, 'join', () => { if (picked) this.enter(picked); join.disabled = !picked; });
    this.on(foot, 'details', () => picked && this.server(picked.id, () => this.lobby('servers')));
    this.on(foot, 'code', () => this.byCode());
    this.on(foot, 'create', () => this.create());
    this.on(foot, 'back', () => this.leaveLobby());
    void this.run(null, load);
    // Counts stay true while one looks at them.
    const timer = setInterval(() => { if (!list.isConnected) clearInterval(timer); else if (!document.hidden) void load(true).catch(() => undefined); }, 10_000);
  }

  private byCode(): void {
    const el = this.show(`<h2>Join by Code</h2><p class="mc-text net-text">Every server has a code of eight characters. Its owner finds it under Details.</p>
      <form data-form onsubmit="return false">${this.field('code', 'Server code', { max: 80, place: 'ABCD-2345' })}<div class="net-error" role="alert"></div>
      <div class="btn-row"><button type="button" class="btn half" data-main data-action="go">Find Server</button><button type="button" class="btn half" data-action="back">Cancel</button></div></form>`, 'net-code-entry');
    this.on(el, 'go', () => this.server(/[?&]join=([\w-]+)/.exec(this.val(el, 'code'))?.[1] ?? this.val(el, 'code'), () => this.lobby('servers')));
    this.on(el, 'back', () => this.lobby('servers'));
    el.querySelector('input')!.focus();
  }

  private mineTab(body: HTMLElement, foot: HTMLElement): void {
    body.innerHTML = '<div class="world-list net-list" data-testid="my-servers"><div class="world-empty">Loading...</div></div>';
    foot.innerHTML = '<button class="btn" data-action="join" disabled>Join Server</button><button class="btn" data-action="details" disabled>Details...</button><button class="btn" data-action="create">Create Server...</button><button class="btn" data-action="worlds">My Worlds...</button><button class="btn" data-action="back">Back</button>';
    const list = body.querySelector<HTMLElement>('.net-list')!, join = foot.querySelector<HTMLButtonElement>('[data-action=join]')!, details = foot.querySelector<HTMLButtonElement>('[data-action=details]')!;
    let picked: ServerInfo | null = null;
    void this.run(null, async () => {
      const all = await this.online.ask<ServerInfo[]>('myServers');
      const own = all.filter((s) => s.role === 'owner'), rest = all.filter((s) => s.role !== 'owner');
      const part = (title: string, l: ServerInfo[]) => (l.length ? `<div class="net-part">${title}</div>${l.map((s) => this.entry(s)).join('')}` : '');
      list.innerHTML = part('Your servers', own) + part('Recently joined', rest) || '<div class="world-empty">You have no servers yet, and have not joined any.</div>';
      this.pickable(list, all, (s) => { picked = s; join.disabled = !s || s.state === 'stopped'; details.disabled = !s; }, (s) => this.enter(s));
    });
    this.on(foot, 'join', () => picked && this.enter(picked));
    this.on(foot, 'details', () => picked && this.server(picked.id, () => this.lobby('mine')));
    this.on(foot, 'create', () => this.create());
    this.on(foot, 'worlds', () => this.worlds());
    this.on(foot, 'back', () => this.leaveLobby());
  }

  // --- One server --------------------------------------------------------------------------------------

  link(id: string): string { const u = new URL(location.href); u.hash = ''; u.search = `?join=${id}`; return u.href; }

  async server(id: string, back: () => void): Promise<void> {
    const s = await this.online.ask<ServerInfo & { closed?: boolean }>('server', { id });
    if (s.closed) { this.askPassword(s.id, 'Private Server'); return; }
    const admin = s.role === 'owner' || s.role === 'admin', code = `${s.id.slice(0, 4)}-${s.id.slice(4)}`;
    const row = (a: string, b: string) => `<tr><th>${a}</th><td>${b}</td></tr>`;
    const el = this.show(`<h2 data-testid="server-name">${esc(s.name)}</h2>${s.description ? `<p class="mc-text net-text">${esc(s.description)}</p>` : ''}
      <table class="net-table mc-text">
        ${row('Status', { running: 'Running', asleep: 'Asleep (starts when someone joins)', stopped: 'Stopped' }[s.state])}
        ${row('Players', `${s.online} of ${s.capacity}${s.players?.length ? `: ${s.players.map(esc).join(', ')}` : ''}`)}
        ${row('Mode', `${MODE_NAMES[s.rules.mode]}${s.rules.mode === 'arena' || s.rules.mode === 'mcc' ? '' : `, ${DIFFICULTY_NAMES[s.rules.difficulty]}, PvP ${s.rules.pvp ? 'on' : 'off'}${s.rules.keepInventory ? ', items kept on death' : ''}`}`)}
        ${row(s.rules.mode === 'arena' ? 'Arena' : s.rules.mode === 'mcc' ? 'Games' : 'World', esc(s.world))}${row('Owner', esc(s.owner))}
        ${row('Access', `${s.visibility === 'public' ? 'Public' : 'Private: by invitation'}${s.password ? (s.visibility === 'public' ? ', with a password' : ' or password') : ''}`)}
        ${row('Code', `<span class="net-id" data-testid="server-code">${esc(code)}</span>`)}</table>
      <div class="net-error" role="alert"></div>
      ${s.state === 'stopped' && admin ? '<button class="btn" data-main data-action="start">Start Server</button>' : `<button class="btn" data-main data-action="join" ${s.state === 'stopped' ? 'disabled' : ''}>Join Server</button>`}
      <div class="btn-row"><button class="btn half" data-action="invite">Invite Friends...</button><button class="btn half" data-action="copy">Copy Link</button></div>
      ${admin ? `<div class="btn-row"><button class="btn half" data-action="edit">Settings...</button><button class="btn half" data-action="people">Players &amp; Bans...</button></div>` : ''}
      <div class="btn-row">${s.role && s.role !== 'owner' ? '<button class="btn half" data-action="forget">Leave for Good</button>' : ''}<button class="btn half" data-action="back">Back</button></div>`, 'net-server');
    const here = () => this.server(id, back);
    this.on(el, 'join', () => this.enter(s));
    this.on(el, 'start', async () => { await this.online.ask('startServer', { id }); return here(); });
    this.on(el, 'invite', () => this.invite(s.id, s.name, here));
    this.on(el, 'copy', (b) => this.copy(b, this.link(s.id)));
    this.on(el, 'edit', () => this.edit(s, here));
    this.on(el, 'people', () => this.people(s, here));
    this.on(el, 'forget', () => this.confirm('Leave This Server?', s.visibility === 'private' ? 'You will need a new invitation to come back.' : 'It will no longer be on your list.', 'Leave', here, async () => { await this.online.ask('forgetServer', { id }); this.lobby('mine'); }));
    this.on(el, 'back', back);
  }

  private invite(id: string, name: string, back: () => unknown): void {
    const el = this.show(`<h2>Invite to ${esc(name)}</h2><div class="world-list net-list small"></div>
      <div data-form class="net-tools"><input name="username" type="text" class="inv-search" placeholder="Someone else's username" maxlength="16" autocapitalize="off" aria-label="Username"><button class="btn" data-main data-action="other">Invite</button></div>
      <div class="net-error" role="alert"></div><button class="btn" data-action="back">Done</button>`, 'net-invite');
    const list = el.querySelector<HTMLElement>('.net-list')!, friends = this.online.social.friends.filter((f) => f.status === 'friend');
    list.innerHTML = friends.map((f) => `<div class="net-row"><span class="lamp ${f.online ? 'on' : ''}"></span><span class="grow">${esc(f.tag)}</span><button class="btn" data-action="ask" data-who="${esc(f.username)}">Invite</button></div>`).join('') || '<div class="world-empty">No friends on your list yet.</div>';
    const ask = async (username: string) => { await this.online.ask('invite', { id, username }); this.tell(`${username} has been invited.`, true); };
    this.on(el, 'ask', async (b) => { await ask(b.dataset.who!); b.textContent = 'Invited'; });
    this.on(el, 'other', () => ask(this.val(el, 'username')));
    this.on(el, 'back', back);
  }

  /** The choices of a server's rules, shared by making and changing one. */
  private rulesForm(el: HTMLElement, r: ServerRules, kind: 'new' | 'world' | 'arena' | 'mcc', drawMore: () => void, own = true): void {
    const box = el.querySelector<HTMLElement>('[data-rules]')!, onOff = (b: boolean) => (b ? 'ON' : 'OFF');
    let listing = false;
    const draw = () => {
      const world = r.mode !== 'arena' && r.mode !== 'mcc';
      if (listing) { commands(); return; }
      box.innerHTML = `${kind === 'arena' || kind === 'mcc' ? '' : `<button class="btn" data-rule="mode">Mode: ${MODE_NAMES[r.mode]}</button>`}${world ? `<button class="btn" data-rule="difficulty"${r.mode === 'hardcore' ? ' disabled' : ''}>Difficulty: ${DIFFICULTY_NAMES[r.mode === 'hardcore' ? 'hard' : r.difficulty]}</button>
        <button class="btn" data-rule="pvp"${r.mode === 'lifesteal' ? ' disabled' : ''}>Player Combat: ${onOff(r.pvp || r.mode === 'lifesteal')}</button><button class="btn" data-rule="keepInventory">Keep Items on Death: ${onOff(r.keepInventory)}</button><button class="btn" data-rule="combatLog">Combat Logging: ${r.combatLog ? 'Deadly (15 s)' : 'Allowed'}</button><button class="btn" data-rule="elytraCombat">Elytra in Combat: ${r.elytraCombat === false ? 'Not Allowed' : 'Allowed'}</button>${this.field('border', 'Border (blocks from the middle)', { value: r.border ? String(r.border) : '', max: 7, place: 'Off' })}${this.field('maces', 'Mace Limit (how many can be crafted)', { value: r.maces ? String(r.maces) : '', max: 3, place: 'Off' })}${own ? `<div class="net-pair"><button class="btn" data-rule="commands">Commands...</button><button class="btn" data-rule="commandBlocks">Command Blocks: ${onOff(r.commandBlocks !== false)}</button></div>` : ''}${NOTES[r.mode] ? `<p class="mc-text net-text grey" data-testid="mode-note">${NOTES[r.mode]}</p>` : ''}` : r.mode === 'mcc' ? `<p class="mc-text net-text grey" data-testid="mode-note">${NOTES.mcc}</p>` : '<button class="btn" data-rule="kit">Arena &amp; Kit...</button>'}`;
      const press = (k: string, f: () => void) => box.querySelector(`[data-rule=${k}]`)?.addEventListener('click', () => { f(); draw(); drawMore(); });
      press('mode', () => { r.mode = next(kind === 'new' ? SERVER_MODES : SERVER_MODES.filter((m) => m !== 'arena' && m !== 'mcc'), r.mode); });
      press('difficulty', () => { r.difficulty = next(DIFFICULTIES, r.difficulty); });
      press('pvp', () => { r.pvp = !r.pvp; });
      press('keepInventory', () => { r.keepInventory = !r.keepInventory; });
      press('combatLog', () => { r.combatLog = !r.combatLog; });
      press('elytraCombat', () => { r.elytraCombat = r.elytraCombat === false; });
      press('commandBlocks', () => { r.commandBlocks = r.commandBlocks === false; });
      press('commands', () => { listing = true; });
      const maces = box.querySelector<HTMLInputElement>('[name=maces]');
      if (maces) { maces.inputMode = 'numeric'; maces.addEventListener('input', () => { maces.value = maces.value.replace(/\D/g, ''); r.maces = Number(maces.value) || 0; }); }
      const far = box.querySelector<HTMLInputElement>('[name=border]');
      if (far) { far.inputMode = 'numeric'; far.addEventListener('input', () => { far.value = far.value.replace(/\D/g, ''); r.border = Number(far.value) || 0; }); }
    };
    // Who may use which command: as it comes (for each its own), or as the owner sets it.
    const usual = (c: string): Reach => { const l = LEVELS[c] ?? 2; return l === 0 ? 'everyone' : 'admins'; }, WHO: Record<Reach, string> = { everyone: 'Everyone', admins: 'Admins', owner: 'Owner' };
    const commands = () => {
      box.innerHTML = `<p class="mc-text net-text grey">Who may use each command. Command blocks can use what admins may.</p><div class="net-commands" data-testid="command-reach">${COMMAND_NAMES.map((c) => { const set = r.commands?.[c]; return `<button class="btn${set ? ' changed' : ''}" data-command="${c}"><span>/${c}</span><b>${WHO[set ?? usual(c)]}</b></button>`; }).join('')}</div><div class="net-pair"><button class="btn" data-rule="usual">Reset All</button><button class="btn" data-rule="listed">Done</button></div>`;
      const list = box.querySelector<HTMLElement>('.net-commands')!;
      list.scrollTop = this.commandsAt;
      list.addEventListener('scroll', () => { this.commandsAt = list.scrollTop; });
      for (const b of list.querySelectorAll<HTMLElement>('[data-command]')) b.addEventListener('click', () => {
        const c = b.dataset.command!, to = next(REACHES.filter((x) => x !== 'everyone' || !HOUSE.has(c)), r.commands?.[c] ?? usual(c)), { [c]: _, ...rest } = r.commands ?? {};
        r.commands = to === usual(c) ? rest : { ...rest, [c]: to };
        commands();
        box.querySelector<HTMLElement>(`[data-command="${c}"]`)?.focus();
      });
      box.querySelector('[data-rule=usual]')!.addEventListener('click', () => { r.commands = {}; commands(); });
      box.querySelector('[data-rule=listed]')!.addEventListener('click', () => { listing = false; draw(); drawMore(); });
    };
    draw();
  }
  private commandsAt = 0;

  /** What was typed into the form when another screen came between. */
  private draft: Record<string, string> = {};
  private newRules: ServerRules = { mode: 'survival', difficulty: 'normal', pvp: true, keepInventory: false };
  create(fresh = true): void {
    if (fresh) { this.draft = {}; this.newRules = { mode: 'survival', difficulty: 'normal', pvp: true, keepInventory: false }; }
    const d = this.draft, r = this.newRules;
    let visibility = d.visibility ?? 'private', capacity = Number(d.capacity ?? LIMITS.capacity.usual), world = d.world ?? '', worlds: WorldInfo[] = [];
    const el = this.show(`<div data-form><h2>Create Server</h2><div class="net-form"><div>
      ${this.field('name', 'Server name', { value: d.name ?? `${this.online.me?.tag ?? 'My'}'s Server`.slice(0, LIMITS.serverName.max), max: LIMITS.serverName.max })}
      ${this.field('description', 'Description', { value: d.description, max: LIMITS.serverDescription, place: 'Optional' })}
      ${this.field('password', 'Password', { type: 'password', value: d.password, max: LIMITS.serverPassword, place: 'Optional', auto: 'new-password' })}
      <div class="net-pair"><button class="btn" data-pick="visibility"></button><button class="btn" data-pick="capacity"></button></div></div>
      <div><div class="net-choices" data-rules></div><div data-world><button class="btn" data-pick="world"></button>
      <div data-new>${this.field('worldName', 'World name', { value: d.worldName ?? 'World', max: LIMITS.worldName })}${this.field('seed', 'Seed', { value: d.seed, max: 40, place: 'Leave blank for a random seed' })}${WorldSetup.buttons({ bonus: false, rules: false })}</div></div></div></div>
      <p class="mc-text net-text grey" data-who></p><div class="net-error" role="alert"></div>
      <div class="btn-row"><button class="btn half" data-main data-action="create">Create Server</button><button class="btn half" data-action="back">Cancel</button></div></div>`, 'net-create');
    const land = new WorldSetup(el, el.querySelector<HTMLElement>('[data-form]')!, { bonus: false, rules: false, debug: false });
    const pick = (k: string) => el.querySelector<HTMLButtonElement>(`[data-pick=${k}]`)!;
    const save = () => { for (const i of el.querySelectorAll('input')) d[i.name] = i.value; Object.assign(d, { visibility, capacity: String(capacity), world }); };
    const draw = () => {
      pick('visibility').textContent = visibility === 'public' ? 'Public' : 'Private';
      pick('capacity').textContent = `Players: ${capacity}`;
      const w = worlds.find((x) => x.id === world);
      pick('world').textContent = `World: ${w ? w.name : 'New'}`;
      pick('world').classList.toggle('hidden', !worlds.length);
      el.querySelector('[data-world]')!.classList.toggle('hidden', r.mode === 'arena' || r.mode === 'mcc');
      el.querySelector('[data-new]')!.classList.toggle('hidden', !!w);
      el.querySelector('[data-who]')!.textContent = visibility === 'public' ? 'Anyone can find it in the list and join. With a password, only those who know it.' : 'Only those you invite can join. With a password, anyone who has the code and knows it can join too.';
      el.querySelector('[data-rule=kit]')?.addEventListener('click', () => { save(); this.act.arenaSetup(r.arena, (a) => { r.arena = a; this.create(false); }); });
    };
    this.rulesForm(el, r, 'new', draw);
    pick('visibility').addEventListener('click', () => { visibility = visibility === 'public' ? 'private' : 'public'; draw(); });
    pick('capacity').addEventListener('click', () => { capacity = next([2, 4, 6, 8, 10, 15, 20], capacity); draw(); });
    pick('world').addEventListener('click', () => { world = next(['', ...worlds.map((w) => w.id)], world); draw(); });
    draw();
    void this.online.ask<WorldInfo[]>('worlds').then((w) => { worlds = w.filter((x) => !x.usedBy); if (el.isConnected) draw(); }, () => undefined);
    this.on(el, 'create', async () => {
      save();
      const s = await this.online.ask<ServerInfo>('createServer', { name: d.name, description: d.description, password: d.password || undefined, visibility, capacity, rules: r, world: world || undefined, worldName: d.worldName, seed: d.seed, land: land.choice.land, layers: land.choice.layers });
      this.tab = 'mine';
      await this.server(s.id, () => this.lobby('mine'));
    });
    this.on(el, 'back', () => this.lobby());
  }

  private edit(s: ServerInfo, back: () => unknown): void {
    const own = s.role === 'owner', r: ServerRules = { ...s.rules };
    let visibility = s.visibility, capacity = s.capacity, pass: 'keep' | 'none' | 'new' = 'keep';
    const el = this.show(`<h2>Settings of ${esc(s.name)}</h2><div class="net-form"><div>
      ${own ? this.field('name', 'Server name', { value: s.name, max: LIMITS.serverName.max }) : ''}${this.field('description', 'Description', { value: s.description, max: LIMITS.serverDescription })}
      ${own ? `<div class="net-pair"><button class="btn" data-pick="visibility"></button><button class="btn" data-pick="capacity"></button></div><button class="btn" data-pick="pass"></button><div data-pass>${this.field('password', 'New password', { type: 'password', max: LIMITS.serverPassword, auto: 'new-password' })}</div>` : ''}</div>
      <div><div class="net-choices" data-rules></div></div></div><div class="net-error" role="alert"></div>
      <div class="btn-row"><button class="btn half" data-main data-action="save">Save</button><button class="btn half" data-action="back">Cancel</button></div>
      <div class="btn-row">${s.state === 'stopped' ? '<button class="btn half" data-action="start">Start Server</button>' : '<button class="btn half" data-action="restart">Restart Server</button><button class="btn half" data-action="stop">Stop Server</button>'}${own ? '<button class="btn half danger" data-action="delete">Delete Server</button>' : ''}</div>`, 'net-edit');
    const pick = (k: string) => el.querySelector<HTMLButtonElement>(`[data-pick=${k}]`)!, id = s.id, here = () => this.edit(s, back);
    const draw = () => {
      if (own) {
        pick('visibility').textContent = visibility === 'public' ? 'Public' : 'Private';
        pick('capacity').textContent = `Players: ${capacity}`;
        pick('pass').textContent = `Password: ${{ keep: s.password ? 'Unchanged' : 'None', none: 'Remove', new: 'New' }[pass]}`;
        el.querySelector('[data-pass]')!.classList.toggle('hidden', pass !== 'new');
      }
      el.querySelector('[data-rule=kit]')?.addEventListener('click', () => this.act.arenaSetup(r.arena, (a) => this.edit({ ...s, rules: { ...r, arena: a } }, back)));
    };
    this.rulesForm(el, r, r.mode === 'arena' || r.mode === 'mcc' ? r.mode : 'world', draw, own);
    if (own) {
      pick('visibility').addEventListener('click', () => { visibility = visibility === 'public' ? 'private' : 'public'; draw(); });
      pick('capacity').addEventListener('click', () => { capacity = next([2, 4, 6, 8, 10, 15, 20], capacity); draw(); });
      pick('pass').addEventListener('click', () => { pass = next(s.password ? ['keep', 'new', 'none'] as const : ['keep', 'new'] as const, pass); draw(); });
    }
    draw();
    this.on(el, 'save', async () => {
      await this.online.ask('editServer', { id, description: this.val(el, 'description'), rules: r, ...(own ? { name: this.val(el, 'name'), visibility, capacity, ...(pass === 'keep' ? {} : { password: pass === 'none' ? null : this.val(el, 'password') }) } : {}) });
      return back();
    });
    this.on(el, 'back', back);
    this.on(el, 'start', async () => { await this.online.ask('startServer', { id }); return back(); });
    this.on(el, 'restart', () => this.confirm('Restart the Server?', 'The world is saved. Everyone playing comes back by themselves after a moment.', 'Restart', here, () => this.done('restartServer', id, back)));
    this.on(el, 'stop', () => this.confirm('Stop the Server?', 'The world is saved and everyone has to leave. Nobody can join until it is started again.', 'Stop', here, () => this.done('stopServer', id, back)));
    this.on(el, 'delete', () => this.confirm('Delete the Server?', `"${s.name}", its members and bans will be gone. The world stays under My Worlds.`, 'Delete', here, () => this.done('deleteServer', id, () => this.lobby('mine'))));
  }

  /** Members, bans and reports. */
  private async people(s: ServerInfo, back: () => unknown): Promise<void> {
    const [all, reports] = await Promise.all([this.online.ask<MemberInfo[]>('members', { id: s.id }), this.online.ask<{ id: string; by: string; about: string; reason: string; context: string[]; at: number }[]>('reports', { id: s.id })]);
    const own = s.role === 'owner', here = () => this.people(s, back), NAMES = { owner: 'Owner', admin: 'Administrator', member: 'Member', guest: 'Visitor', invited: 'Invited', banned: 'Banned' };
    const el = this.show(`<h2>Players of ${esc(s.name)}</h2><div class="world-list net-list tall" data-testid="members">
      ${reports.length ? `<div class="net-part">Reports</div>${reports.map((r) => `<div class="net-row tall"><span class="grow"><b>${esc(r.about)}</b> reported by ${esc(r.by)}, ${ago(r.at)}<br>${esc(r.reason)}${r.context.length ? `<br><i>${r.context.map(esc).join('<br>')}</i>` : ''}</span><button class="btn" data-action="done" data-report="${esc(r.id)}">Done</button></div>`).join('')}<div class="net-part">Players</div>` : ''}
      ${all.map((m) => `<div class="net-row"><span class="lamp ${m.online ? 'on' : ''}"></span><span class="grow">${esc(m.tag)}${m.tag !== m.username ? ` <small>${esc(m.username)}</small>` : ''}<small> ${NAMES[m.role]}${m.muted ? ', muted' : ''}${m.until ? ` until ${new Date(m.until).toLocaleString()}` : ''}${m.reason ? `: ${esc(m.reason)}` : ''}</small></span>${m.role === 'owner' || m.username === this.online.me?.username || (m.role === 'admin' && !own) ? '' : `<button class="btn" data-action="manage" data-who="${esc(m.username)}">...</button>`}</div>`).join('')}</div>
      <div class="net-error" role="alert"></div><button class="btn" data-action="back">Back</button>`, 'net-people');
    this.on(el, 'manage', (b) => this.manage(s, all.find((m) => m.username === b.dataset.who)!, here));
    this.on(el, 'done', async (b) => { await this.online.ask('reportDone', { id: s.id, report: b.dataset.report }); return here(); });
    this.on(el, 'back', back);
  }

  /** What an administrator can do to one player. */
  private manage(s: { id: string; role?: string }, m: MemberInfo, back: () => unknown): void {
    const own = s.role === 'owner', id = s.id, username = m.username, ask = (op: string, d: object = {}) => async () => { await this.online.ask(op, { id, username, ...d }); return back(); };
    const banned = m.role === 'banned', known = m.role === 'member' || m.role === 'admin' || m.role === 'guest';
    const el = this.show(`<h2>${esc(m.tag)}</h2><div class="net-error" role="alert"></div>
      ${banned ? '<button class="btn" data-action="unban">Lift the Ban</button>' : `
      ${own && known ? `<button class="btn" data-action="role">${m.role === 'admin' ? 'No Longer Administrator' : 'Make Administrator'}</button>` : ''}
      ${m.online ? '<div class="btn-row"><button class="btn half" data-action="survival">Set to Survival</button><button class="btn half" data-action="creative">Set to Creative</button></div>' : ''}
      ${known ? `<button class="btn" data-action="mute">${m.muted ? 'Let Them Speak Again' : 'Mute for an Hour'}</button>` : ''}
      ${m.online ? '<button class="btn" data-action="kick">Kick...</button>' : ''}
      <div class="btn-row"><button class="btn half" data-action="ban1">Ban for a Day...</button><button class="btn half" data-action="ban">Ban for Good...</button></div>
      ${m.role === 'member' || m.role === 'invited' ? `<button class="btn" data-action="dismiss">${m.role === 'invited' ? 'Take Back the Invitation' : 'Remove from Members'}</button>` : ''}`}
      <button class="btn" data-action="back">Back</button>`, 'net-manage');
    const why = (title: string, yes: string, op: string, d: object = {}) => () => this.confirm(title, `${m.tag} will see the reason.`, yes, () => this.manage(s, m, back), async (reason) => ask(op, { ...d, reason })(), { label: 'Reason (optional)', max: LIMITS.reason });
    this.on(el, 'unban', ask('unban'));
    this.on(el, 'role', ask('role', { role: m.role === 'admin' ? 'member' : 'admin' }));
    for (const mode of ['survival', 'creative']) this.on(el, mode, ask('mode', { mode }));
    this.on(el, 'mute', ask('silence', { minutes: m.muted ? 0 : 60 }));
    this.on(el, 'kick', why('Kick this Player?', 'Kick', 'kick'));
    this.on(el, 'ban1', why('Ban for a Day?', 'Ban', 'ban', { minutes: 1440 }));
    this.on(el, 'ban', why('Ban for Good?', 'Ban', 'ban'));
    this.on(el, 'dismiss', ask('dismiss'));
    this.on(el, 'back', back);
  }

  private async worlds(): Promise<void> {
    const all = await this.online.ask<WorldInfo[]>('worlds'), here = () => this.worlds();
    const el = this.show(`<h2>My Online Worlds</h2><p class="mc-text net-text grey">These are kept on the server. A world stays when its server is deleted; use it again when you create another.</p>
      <div class="world-list net-list">${all.map((w) => `<div class="net-row"><span class="grow">${esc(w.name)}<small> Seed ${esc(w.seed)}${w.kind ? ` &middot; ${KIND_NAMES[w.kind]}` : ''} &middot; played ${ago(w.lastPlayed)} &middot; ${w.usedBy ? `used by ${esc(w.usedBy)}` : 'free'}</small></span>
      <button class="btn" data-action="rename" data-id="${esc(w.id)}">Rename</button>${w.usedBy ? '' : `<button class="btn" data-action="delete" data-id="${esc(w.id)}">Delete</button>`}</div>`).join('') || '<div class="world-empty">No worlds yet. Creating a server makes one.</div>'}</div>
      <div class="net-error" role="alert"></div><button class="btn" data-action="back">Back</button>`, 'net-worlds');
    const of = (b: HTMLElement) => all.find((w) => w.id === b.dataset.id)!;
    this.on(el, 'rename', (b) => { const w = of(b); this.confirm('Rename World', w.name, 'Rename', here, async (name) => { await this.online.ask('renameWorld', { id: w.id, name }); return here(); }, { label: 'New name', max: LIMITS.worldName }); });
    this.on(el, 'delete', (b) => { const w = of(b); this.confirm('Delete this World?', `"${w.name}" and everything built in it will be lost forever.`, 'Delete', here, async () => { await this.online.ask('deleteWorld', { id: w.id }); return here(); }); });
    this.on(el, 'back', () => this.lobby('mine'));
  }

  // --- Friends ------------------------------------------------------------------------------------------

  /** From the pause menu. */
  friends(): void { this.inGame = true; this.tab = 'friends'; this.lobby('friends'); }

  private friendsTab(body: HTMLElement, foot: HTMLElement, back: () => void): void {
    body.innerHTML = `<div class="net-tools" data-form><input name="username" type="text" class="inv-search" placeholder="Add a friend by username" maxlength="16" autocapitalize="off" aria-label="Username"><button class="btn" data-main data-action="add">Add Friend</button></div>
      <div class="world-list net-list tall" data-testid="friends"></div>`;
    foot.innerHTML = '<button class="btn" data-action="back">Back</button>';
    this.on(foot, 'back', () => this.leaveLobby());
    this.on(body, 'add', async () => {
      const i = body.querySelector<HTMLInputElement>('[name=username]')!;
      if (!i.value.trim()) return;
      await this.online.ask('friend', { username: i.value });
      this.tell(`${i.value.trim()} will see that you asked.`, true);
      i.value = '';
    });
    const list = body.querySelector<HTMLElement>('.net-list')!, inGame = this.inGame;
    let drawn = '';
    const draw = () => {
      const { friends, party, invites, blocked, unread } = this.online.social, me = this.online.me!.username, lead = party?.leader === me;
      const lamp = (on: boolean) => `<span class="lamp ${on ? 'on' : ''}"></span>`, b = (action: string, text: string, data: Record<string, string>) => `<button class="btn" data-action="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${text}</button>`;
      const html = [
        invites.length ? `<div class="net-part">Invitations</div>${invites.map((i) => `<div class="net-row"><span class="grow">${esc(i.fromTag)} invites you to ${i.kind === 'party' ? 'a party' : esc(i.server!.name)}<small> ${ago(i.at)}</small></span>${b('yes', i.kind === 'party' ? 'Accept' : 'Join', { invite: i.id })}${b('no', 'Decline', { invite: i.id })}</div>`).join('')}` : '',
        party ? `<div class="net-part">Party</div>${party.members.map((m) => `<div class="net-row">${lamp(m.online)}<span class="grow">${esc(m.tag)}<small>${m.username === party.leader ? ' Leader' : ''}${m.server ? ` on ${esc(m.server.name)}` : ''}</small></span>${m.server && m.username !== me && !inGame ? b('follow', 'Join', { id: m.server.id }) : ''}${lead && m.username !== me ? b('out', 'Remove', { who: m.username }) : ''}${m.username === me ? b('part', 'Leave Party', {}) : ''}</div>`).join('')}${party.invited.map((n) => `<div class="net-row dim">${lamp(false)}<span class="grow">${esc(n)}<small> Invited</small></span></div>`).join('')}` : '',
        `<div class="net-part">Friends</div>${friends.map((f) => `<div class="net-row">${lamp(f.online)}<span class="grow">${esc(f.tag)}${f.tag !== f.username ? ` <small>${esc(f.username)}</small>` : ''}<small> ${f.status === 'asks' ? 'wants to be friends' : f.status === 'asked' ? 'has not answered yet' : f.online ? (f.server ? `Playing on ${esc(f.server.name)}` : 'Online') : f.lastPlayed ? `Last played ${ago(f.lastPlayed)}` : 'Offline'}</small></span>
          ${f.status === 'asks' ? b('accept', 'Accept', { who: f.username }) + b('drop', 'Decline', { who: f.username }) : f.status === 'asked' ? b('drop', 'Cancel', { who: f.username })
          : `${f.server && !inGame ? b('follow', 'Join', { id: f.server.id }) : ''}${f.online && (!party || lead) && !party?.members.some((m) => m.username === f.username) ? b('party', 'Party', { who: f.username }) : ''}${b('talk', `Message${unread?.[f.username] ? `<b class="net-badge">${unread[f.username]}</b>` : ''}`, { who: f.username })}${b('player', '...', { who: f.username })}`}</div>`).join('') || '<div class="world-empty small">No friends yet. Add one by username, or from the list of players on a server.</div>'}`,
        blocked.length ? `<div class="net-part">Blocked</div>${blocked.map((n) => `<div class="net-row"><span class="grow">${esc(n)}</span>${b('unblock', 'Unblock', { who: n })}</div>`).join('')}` : '',
      ].join('');
      if (html === drawn) return;
      drawn = html;
      list.innerHTML = html;
      const ask = (op: string) => (x: HTMLElement) => this.online.ask(op, { username: x.dataset.who });
      this.on(list, 'yes', async (x) => { const r = await this.online.ask<{ server?: string }>('answer', { invite: x.dataset.invite, yes: true }); if (r.server) this.act.play(r.server); });
      this.on(list, 'no', (x) => this.online.ask('answer', { invite: x.dataset.invite, yes: false }));
      this.on(list, 'follow', (x) => this.server(x.dataset.id!, back));
      this.on(list, 'accept', ask('accept'));
      this.on(list, 'drop', ask('unfriend'));
      this.on(list, 'out', ask('partyRemove'));
      this.on(list, 'part', () => this.online.ask('partyLeave'));
      this.on(list, 'party', async (x) => { await this.online.ask('partyInvite', { username: x.dataset.who }); this.tell(`${x.dataset.who} has been invited to your party.`, true); });
      this.on(list, 'unblock', ask('unblock'));
      this.on(list, 'talk', (x) => this.talk(x.dataset.who!, back));
      this.on(list, 'player', (x) => this.player(x.dataset.who!, back));
    };
    draw();
    this.redraw = draw;
  }

  /** Whom the screen now open is a conversation with. */
  get talkingTo(): string | null { return this.menus.screen === 'net-talk' ? this.partner : null; }
  private partner = '';

  /** What two friends have written to each other, whether the other is there or not. */
  async talk(username: string, back: () => unknown): Promise<void> {
    const read = () => this.online.ask<TalkLine[]>('talk', { username });
    let lines = await read();
    const tag = this.online.social.friends.find((f) => f.username === username)?.tag ?? username;
    const el = this.show(`<h2 class="net-title"><span class="lamp"></span>${esc(tag)}</h2>
      <div class="world-list net-list tall net-talk" data-testid="talk" role="log"></div>
      <div class="net-tools" data-form><input name="text" type="text" class="inv-search" placeholder="Write to ${esc(tag)}" maxlength="${LIMITS.chat}" autocomplete="off" aria-label="Message"><button class="btn" data-main data-action="send">Send</button></div>
      <div class="net-error" role="alert"></div><button class="btn" data-action="back">Back</button>`, 'net-talk');
    this.partner = username;
    const list = el.querySelector<HTMLElement>('.net-list')!, input = el.querySelector<HTMLInputElement>('[name=text]')!;
    const draw = () => {
      el.querySelector('.lamp')!.classList.toggle('on', !!this.online.social.friends.find((f) => f.username === username)?.online);
      const low = list.scrollTop + list.clientHeight > list.scrollHeight - 40 || !list.childElementCount;
      let day = '';
      list.innerHTML = lines.map((l) => {
        const t = new Date(l.at), d = t.toLocaleDateString(), head = d === day ? '' : `<div class="day">${d === new Date().toLocaleDateString() ? 'Today' : esc(d)}</div>`;
        day = d;
        return `${head}<div class="said ${l.mine ? 'mine' : ''}">${esc(l.text)}<small>${esc(t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</small></div>`;
      }).join('') || `<div class="world-empty small">Nothing yet. What you write is kept until ${esc(tag)} is there.</div>`;
      if (low) list.scrollTop = list.scrollHeight;
    };
    // One look at a time; what comes in during one is caught by the next.
    let looking = false;
    const renew = async () => {
      if (looking) return;
      looking = true;
      try {
        for (let i = 0; i < 3; i++) {
          lines = await read();
          if (!this.online.social.unread?.[username]) break;
          await new Promise((go) => setTimeout(go, 250));
        }
      } finally { looking = false; }
      if (el.isConnected) draw();
    };
    this.on(el, 'send', async () => {
      const text = input.value.trim();
      if (!text) return;
      await this.online.ask('chat', { scope: 'private', to: username, text });
      input.value = '';
      list.scrollTop = list.scrollHeight;
      await renew();
      input.focus();
    });
    this.on(el, 'back', back);
    draw();
    this.redraw = () => { if (this.online.social.unread?.[username]) void renew().catch(() => undefined); else draw(); };
    if (!matchMedia('(pointer: coarse)').matches) input.focus();
  }

  /** Someone's card: who they are, and what one can do about them. */
  async player(username: string, back: () => unknown): Promise<void> {
    const p = await this.online.ask<PublicProfile & { friend: boolean; blocked: boolean; self: boolean }>('player', { username }), here = () => this.player(username, back);
    const online = this.online.who.some((w) => w.username === p.username), asked = this.online.social.friends.find((f) => f.username === p.username && f.status !== 'friend'), server = this.online.link?.info.server;
    const el = this.show(`<h2 class="net-title">${face(p.outfit)}${esc(p.tag)}</h2><p class="mc-text net-text grey">${esc(p.username)} &middot; here since ${new Date(p.created).toLocaleDateString()}${p.lastPlayed ? ` &middot; last played ${ago(p.lastPlayed)}` : ''}</p>
      ${p.bio ? `<p class="mc-text net-text">${esc(p.bio)}</p>` : ''}${p.stats ? this.totals(p) : ''}<div class="net-error" role="alert"></div>
      ${p.self ? '' : `<div class="btn-row"><button class="btn half" data-action="friend" ${asked?.status === 'asked' ? 'disabled' : ''}>${p.friend ? 'Remove Friend' : asked?.status === 'asked' ? 'Asked' : asked ? 'Accept Friend' : 'Add Friend'}</button><button class="btn half" data-action="message">Message</button></div>
      <div class="btn-row"><button class="btn half" data-action="party">Invite to Party</button>${server && !online ? '<button class="btn half" data-action="invite">Invite Here</button>' : ''}</div>
      <div class="btn-row"><button class="btn half" data-action="block">${p.blocked ? 'Unblock' : 'Block'}</button><button class="btn half" data-action="report">Report...</button></div>
      ${server && this.online.role !== 'member' && online ? '<button class="btn" data-action="manage">Manage...</button>' : ''}`}
      <button class="btn" data-action="back">Back</button>`, 'net-player');
    this.on(el, 'friend', async () => { await this.online.ask(p.friend ? 'unfriend' : 'friend', { username }); return here(); });
    this.on(el, 'message', () => (p.friend ? this.talk(p.username, here) : this.act.message(p.username)));
    this.on(el, 'party', async () => { await this.online.ask('partyInvite', { username }); this.tell(`${p.tag} has been invited to your party.`, true); });
    this.on(el, 'invite', async () => { await this.online.ask('invite', { id: server!.id, username }); this.tell(`${p.tag} has been invited.`, true); });
    this.on(el, 'block', async () => { await this.online.ask(p.blocked ? 'unblock' : 'block', { username }); return here(); });
    this.on(el, 'report', () => this.confirm(`Report ${p.tag}`, 'Goes to whoever runs this server, with the last things they wrote. If someone bothers you, block them too: you will not hear from them again.', 'Send Report', here, async (reason) => { await this.online.ask('report', { username, reason }); await here(); this.tell('Thank you. The report has been sent.', true); }, { label: 'What happened?', max: LIMITS.reason }));
    this.on(el, 'manage', async () => {
      const s = { id: server!.id, role: this.online.role }, m = (await this.online.ask<MemberInfo[]>('members', { id: s.id })).find((x) => x.username === p.username);
      if (m) this.manage(s, m, here);
    });
    this.on(el, 'back', back);
  }

  /** Everyone on the server, from the pause menu. */
  players(): void {
    this.inGame = true;
    const el = this.show(`<h2>Players</h2><div class="world-list net-list tall" data-testid="players"></div><div class="net-error" role="alert"></div><button class="btn" data-action="back">Back</button>`, 'net-players');
    const list = el.querySelector<HTMLElement>('.net-list')!;
    const draw = () => {
      list.innerHTML = this.online.who.map((p) => `<div class="net-row">${bars(p.ping)}<span class="grow">${esc(p.tag)}${p.tag !== p.username ? ` <small>${esc(p.username)}</small>` : ''}<small>${p.role === 'owner' ? ' Owner' : p.role === 'admin' ? ' Administrator' : ''}${p.username === this.online.me?.username ? ' (you)' : ''}</small></span>${p.username === this.online.me?.username ? '' : `<button class="btn" data-action="player" data-who="${esc(p.username)}">...</button>`}</div>`).join('');
      this.on(list, 'player', (b) => this.player(b.dataset.who!, () => this.players()));
    };
    draw();
    this.redraw = draw;
    this.on(el, 'back', () => this.act.game());
  }
  /** The server being played on, from the pause menu. */
  thisServer(info: JoinInfo): void { this.inGame = true; void this.run(null, () => this.server(info.server.id, () => this.act.game())); }

  // --- The profile -----------------------------------------------------------------------------------------

  private totals(p: PublicProfile): string {
    const s = p.stats!;
    return `<table class="net-table two mc-text">${([['Time played', playTime(s.playSeconds)], ['Joined servers', s.joins], ['Deaths', s.deaths], ['Players beaten', s.playerKills], ['Creatures killed', s.mobKills], ['Blocks broken', s.blocksBroken], ['Blocks placed', s.blocksPlaced]] as const).map(([a, b]) => `<tr><th>${a}</th><td>${b.toLocaleString()}</td></tr>`).join('')}</table>`;
  }

  private profileTab(body: HTMLElement, foot: HTMLElement, me: OwnProfile): void {
    const outfit = { ...me.outfit }, privacy: Privacy = { ...me.privacy };
    let filter = me.filter;
    body.innerHTML = `<div class="net-profile"><div class="doll"></div><div class="net-form"><div>
      <div class="mc-text grey">Username: ${esc(me.username)}</div>${this.field('tag', 'Gamer tag', { value: me.tag, max: LIMITS.tag.max })}${this.field('bio', 'About you', { value: me.bio, max: LIMITS.bio, place: 'Optional' })}
      ${(['shirt', 'hair', 'skin'] as const).map((k) => `<div class="swatches" data-swatch="${k}" role="group" aria-label="${cap(k)} colour"><span class="mc-text">${cap(k)}</span>${{ shirt: SHIRTS.map((c) => [c, shirtColour(c)] as const), hair: HAIRS.map((c) => [c, hairColour(c)] as const), skin: SKINS.map((c) => [c, skinColour(c)] as const) }[k].map(([c, rgb]) => `<button data-colour="${c}" aria-label="${c}" title="${cap(c)}" style="background:${css(rgb)}"></button>`).join('')}</div>`).join('')}</div>
      <div>${this.totals(me)}<div class="net-choices"><button class="btn" data-pick="profile"></button><button class="btn" data-pick="presence"></button><button class="btn" data-pick="messages"></button><button class="btn" data-pick="filter"></button></div></div></div></div>`;
    foot.innerHTML = '<button class="btn" data-action="save">Save</button><button class="btn" data-action="skins">Skins...</button><button class="btn" data-action="password">Password...</button><button class="btn" data-action="logout">Log Out</button><button class="btn danger" data-action="delete">Delete Account...</button><button class="btn" data-action="back">Back</button>';
    const p = this.preview ??= new PlayerPreview();
    if (p.ok) { p.mount(body.querySelector<HTMLElement>('.doll')!); p.setLook(outfit, this.act.worn()); } else body.querySelector('.doll')!.classList.add('hidden');
    const draw = () => {
      for (const b of body.querySelectorAll<HTMLElement>('[data-colour]')) b.classList.toggle('chosen', outfit[b.parentElement!.dataset.swatch as keyof Outfit] === b.dataset.colour);
      const t = (k: string, s: string) => { body.querySelector(`[data-pick=${k}]`)!.textContent = s; };
      t('profile', `Statistics Seen by: ${AUDIENCE[privacy.profile]}`); t('presence', `Online Seen by: ${AUDIENCE[privacy.presence]}`); t('messages', `Messages from: ${AUDIENCE[privacy.messages]}`); t('filter', `Hide Foul Language: ${filter ? 'ON' : 'OFF'}`);
      p.setLook(outfit, this.act.worn());
    };
    for (const b of body.querySelectorAll<HTMLElement>('[data-colour]')) b.addEventListener('click', () => { (outfit as unknown as Record<string, string>)[b.parentElement!.dataset.swatch!] = b.dataset.colour!; draw(); });
    for (const k of ['profile', 'presence', 'messages'] as const) body.querySelector(`[data-pick=${k}]`)!.addEventListener('click', () => { privacy[k] = next(['everyone', 'friends', 'nobody'] as const, privacy[k]); draw(); });
    body.querySelector('[data-pick=filter]')!.addEventListener('click', () => { filter = !filter; draw(); });
    draw();
    this.on(foot, 'save', async () => {
      await this.online.editProfile({ tag: this.val(body, 'tag'), bio: this.val(body, 'bio'), outfit, privacy, filter });
      this.lobby('profile');
      this.tell('Saved.', true);
    });
    this.on(foot, 'skins', () => this.act.skins(() => this.lobby('profile')));
    this.on(foot, 'password', () => this.password());
    this.on(foot, 'logout', async () => { await this.online.logOut(); this.act.title(); });
    this.on(foot, 'delete', () => this.confirm('Delete Your Account?', 'Your profile, friends, servers and online worlds will be gone forever. Nothing can bring them back.', 'Delete Everything', () => this.lobby('profile'), async (pw) => { await this.online.deleteAccount(pw); this.act.title(); }, { label: 'Your password', type: 'password' }));
    this.on(foot, 'back', () => this.leaveLobby());
    if (this.inGame) for (const a of ['logout', 'delete']) foot.querySelector(`[data-action=${a}]`)!.classList.add('hidden');
  }

  private password(): void {
    const el = this.show(`<h2>Change Password</h2><form data-form onsubmit="return false">${this.field('old', 'Current password', { type: 'password', max: 128, auto: 'current-password' })}${this.field('password', 'New password', { type: 'password', max: 128, auto: 'new-password' })}
      <div class="net-error" role="alert"></div><div class="btn-row"><button type="button" class="btn half" data-main data-action="go">Change</button><button type="button" class="btn half" data-action="back">Cancel</button></div></form>
      <p class="mc-text net-text grey">Every other device is logged out.</p>`, 'net-new-password');
    this.on(el, 'go', async () => { await this.online.changePassword(this.val(el, 'old'), this.val(el, 'password')); this.lobby('profile'); this.tell('Your password is changed.', true); });
    this.on(el, 'back', () => this.lobby('profile'));
  }
}
