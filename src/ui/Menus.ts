import { MOST_BUDDIES, NAME_LENGTH, USUAL_NAMES, type BotActions } from '../buddies/names';
import type { WorldMeta } from '../save/WorldStorage';
import { GAME_VERSION } from '../version';
import { clipName } from '../clips/lengths';
import { modCards } from './Mods';
import { DIFFICULTIES, type Difficulty, type GameMode } from '../game/protocol';
import { MOST_FPS, SETTING_LIMITS, SKIN_LAYERS, VIEWS, defaultSettings, isTouchDevice, type Settings } from '../game/settings';
import { variantOf } from '../world/gen/variants';
import { canNarrate } from './Subtitles';
import { KIND_NAMES, WorldSetup, type WorldChoice } from './WorldSetup';
import { canFullscreen } from './fullscreen';
import { keyName, keyOf, type BindId, type Keys } from '../input/bindings';
import { KEY_BINDS_HTML, bindKeys, hotbarKeys } from './KeyBinds';
import { Backdrop } from './Backdrop';
import { tileDataUrl } from './icons';
import { ALL_SOUNDS, categoryOf, type SoundCategory } from '../audio/SoundEngine';
import type { SoundName } from '../audio/names';
import { MOBS } from '../mobs/defs';

const SPLASHES = [
  'Now in 3D!', 'Block by block!', 'Seeded and deterministic!', '100% procedural!', 'Chunk-based!',
  'Also try mining!', 'Touch friendly!', 'Saved in your browser!', 'Infinite-ish!', 'Built with WebGL2!',
];


export const DIFFICULTY_NAMES: Record<Difficulty, string> = { peaceful: 'Peaceful', easy: 'Easy', normal: 'Normal', hard: 'Hard' };
const nextDifficulty = (d: Difficulty): Difficulty => DIFFICULTIES[(DIFFICULTIES.indexOf(d) + 1) % DIFFICULTIES.length];

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** The pages of the Sound Test. */
export const SOUND_GROUPS = ['Block Materials', 'Other Blocks', 'Items', 'Player', 'Animals', 'Monsters', 'Surroundings', 'Menus & Matches'] as const;

/** The page a sound is listed on. */
export function soundGroup(name: SoundName): (typeof SOUND_GROUPS)[number] {
  const [head, second] = name.split('.');
  if (head === 'ui' || head === 'match') return 'Menus & Matches';
  if (head === 'ambient' || head === 'weather' || second === 'lightning_bolt' || head === 'particle') return 'Surroundings';
  if (head === 'block') return /\.(break|place|step|hit|fall)$/.test(name) ? 'Block Materials' : 'Other Blocks';
  if (head === 'item' || head === 'event') return 'Items';
  if (second === 'player' || second === 'generic' || !(second.replace(/^baby_/, '') in MOBS || ['puffer_fish', 'ghastling'].includes(second))) return categoryOf(name) === 'hostile' ? 'Monsters' : second === 'player' || second === 'generic' ? 'Player' : 'Items';
  return categoryOf(name) === 'hostile' ? 'Monsters' : 'Animals';
}

/** The sliders of Music & Sounds, in the order of Java's. */
const LEVELS: [keyof typeof SETTING_LIMITS & `${string}olume`, string, SoundCategory | 'music'][] = [
  ['musicVolume', 'Music', 'music'], ['weatherVolume', 'Weather', 'weather'], ['effectsVolume', 'Blocks & Effects', 'effects'], ['hostileVolume', 'Hostile Mobs', 'hostile'],
  ['friendlyVolume', 'Friendly Mobs', 'friendly'], ['playerVolume', 'Players', 'player'], ['ambientVolume', 'Ambient', 'ambient'], ['uiVolume', 'Interface', 'ui'],
];

/** The credits as they are written: headings, paragraphs and tables, with their links. */
export function creditsHtml(md: string): string {
  const inline = (t: string) => esc(t).replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/`([^`]+)`/g, '$1');
  return md.split('\n').map((l) => {
    if (/^#+ /.test(l)) return `<h3>${inline(l.replace(/^#+ /, ''))}</h3>`;
    if (/^\|[ -|]*-[ -|]*$/.test(l) && !/[a-z]/i.test(l)) return '';
    if (l.startsWith('|')) { const [who, licence, from, what] = l.split('|').slice(1, -1).map((c) => c.trim()); return who === 'Author' || who === 'Title' ? '' : `<p>${[who, licence, from, what].filter(Boolean).map(inline).join(' &middot; ')}</p>`; }
    return l.trim() ? `<p>${inline(l)}</p>` : '';
  }).join('');
}

export interface MenuActions {
  /** A slider of the options was dragged a little. */
  sliderMoved(): void;
  singleplayer(): void;
  multiplayer(): void;
  /** Set up a match against the bot. */
  pvp(): void;
  /** The seven MCC games. */
  minigames(): void;
  skins(): void;
  options(back: () => void): void;
  /** The words at the end of the End, and who made the game. */
  credits(back: () => void): void;
  playWorld(meta: WorldMeta): void;
  createWorld(name: string, seed: string, mode: GameMode, difficulty: Difficulty, hardcore: boolean, more: WorldChoice, cheats: boolean, bots: string[]): void;
  renameWorld(meta: WorldMeta, name: string): Promise<void>;
  /** A file of it goes to whoever asks; what to tell them. */
  backupWorld(meta: WorldMeta): Promise<string>;
  restoreWorld(file: Blob): Promise<void>;
  /** Those who play along in this world; null: it is no world for that. */
  bots(): BotActions | null;
  /** May commands be used in the open world? Null where that is not for this menu to say. */
  cheats(): boolean | null;
  setCheats(on: boolean): void;
  /** The open world's difficulty, or null on the title screen. */
  difficulty(): { value: Difficulty; locked: boolean; hardcore?: boolean } | null;
  setDifficulty(d: Difficulty): void;
  deleteWorld(meta: WorldMeta): Promise<void>;
  listWorlds(): Promise<WorldMeta[]>;
  resume(): void;
  waypoints(): void;
  /** Can this browser record, and save what it has. */
  canClip(): boolean;
  /** How many chunks one can see at most in the world one is in. */
  farthest(): number;
  /** The saved clips. */
  gallery(back: () => void): void;
  saveClip(): void;
  saveAndQuit(): void;
  settingsChanged(s: Settings, key: keyof Settings): void;
  /** Play a sound by name, for the Sound Test screen. */
  playSound(name: SoundName): void;
  /** Let a volume be heard, after its slider moved. */
  previewSound(of: SoundCategory | 'music' | 'master'): void;
}

const EXTRAS = '<div class="btn-row"><button class="btn half" data-action="mods">Mods...</button><button class="btn half" data-action="gallery">Gallery...</button></div>';

/**
 * All full-screen menus. Exactly one screen is visible at a time; the HUD and
 * inventory live in their own components.
 */
export class Menus {
  readonly root: HTMLDivElement;
  /** The views behind the menus outside a world. */
  readonly backdrop: Backdrop;

  constructor(parent: HTMLElement, private actions: MenuActions, private settings: () => Settings) {
    this.backdrop = new Backdrop(parent, () => tileDataUrl('dirt', 4, 0.3));
    this.root = document.createElement('div');
    this.root.className = 'menus';
    parent.appendChild(this.root);
  }

  hide(): void {
    this.root.innerHTML = '';
    this.backdrop.hide();
  }

  /** Which screen is up, or null. */
  get screen(): string | null { return (this.root.firstElementChild as HTMLElement | null)?.dataset.screen ?? null; }

  get visible(): boolean {
    return this.root.childElementCount > 0;
  }

  show(html: string, opts: { /** Not in a world: the views of the backdrop are behind it. */ outside?: boolean; dim?: boolean; id: string }): HTMLDivElement {
    this.root.innerHTML = '';
    if (opts.outside) this.backdrop.show(opts.id !== 'main'); else this.backdrop.hide();
    const el = document.createElement('div');
    el.className = `screen ${opts.outside ? 'outside' : ''} ${opts.dim ? 'dim' : ''}`;
    el.dataset.screen = opts.id;
    el.innerHTML = html;
    this.root.appendChild(el);
    return el;
  }

  /** Shown under the main menu buttons when worlds cannot be saved in this browser. */
  saveNotice: string | null = null;

  mainMenu(): void {
    const splash = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
    const el = this.show(`
      <div class="logo-wrap">
        <h1 class="logo">BLOCKBOUND</h1>
        ${this.settings().splashes ? `<div class="splash">${esc(splash)}</div>` : ''}
      </div>
      <button class="btn" data-action="singleplayer">Singleplayer</button>
      <button class="btn" data-action="multiplayer">Multiplayer</button>
      <div class="btn-row"><button class="btn half" data-action="pvp">PvP Bot</button><button class="btn half" data-action="minigames">MCC Minigames</button></div>
      <div class="btn-row"><button class="btn half" data-action="options">Options...</button><button class="btn half" data-action="skins">Skins...</button></div>
      <div class="btn-row"><button class="btn half" data-action="mods">Mods...</button><button class="btn half" data-action="gallery">Gallery...</button></div>
      ${this.saveNotice ? `<div class="save-notice" data-testid="save-notice">${esc(this.saveNotice)}</div>` : ''}
      <div class="version">${GAME_VERSION}</div>
      <div class="footer-note">Not affiliated with Mojang or Microsoft</div>`, { outside: true, id: 'main' });
    el.querySelector('[data-action=singleplayer]')!.addEventListener('click', () => this.actions.singleplayer());
    el.querySelector('[data-action=multiplayer]')!.addEventListener('click', () => this.actions.multiplayer());
    el.querySelector('[data-action=pvp]')!.addEventListener('click', () => this.actions.pvp());
    el.querySelector('[data-action=minigames]')!.addEventListener('click', () => this.actions.minigames());
    el.querySelector('[data-action=skins]')!.addEventListener('click', () => this.actions.skins());
    el.querySelector('[data-action=options]')!.addEventListener('click', () => this.actions.options(() => this.mainMenu()));
    this.extras(el, () => this.mainMenu(), false);
  }

  async worldList(): Promise<void> {
    const el = this.show(`
      <h2>Select World</h2>
      <div class="world-list" data-list><div class="world-empty">Loading...</div></div>
      <div class="btn-row">
        <button class="btn half" data-action="play" disabled>Play Selected World</button>
        <button class="btn half" data-action="create">Create New World</button>
      </div>
      <div class="btn-row">
        <button class="btn half" data-action="edit" disabled>Edit</button>
        <button class="btn half" data-action="delete" disabled>Delete</button>
      </div>
      <div class="btn-row">
        <button class="btn half" data-action="recreate" disabled>Re-Create</button>
        <button class="btn half" data-action="cancel">Cancel</button>
      </div>`, { outside: true, id: 'worlds' });
    const list = el.querySelector<HTMLDivElement>('[data-list]')!;
    const play = el.querySelector<HTMLButtonElement>('[data-action=play]')!;
    const del = el.querySelector<HTMLButtonElement>('[data-action=delete]')!;
    let selected: WorldMeta | null = null;
    el.querySelector('[data-action=create]')!.addEventListener('click', () => this.createWorld());
    el.querySelector('[data-action=cancel]')!.addEventListener('click', () => this.mainMenu());
    play.addEventListener('click', () => selected && this.actions.playWorld(selected));
    del.addEventListener('click', () => selected && this.confirmDelete(selected));
    const edit = el.querySelector<HTMLButtonElement>('[data-action=edit]')!, again = el.querySelector<HTMLButtonElement>('[data-action=recreate]')!;
    edit.addEventListener('click', () => selected && this.editWorld(selected));
    again.addEventListener('click', () => selected && this.createWorld(selected));

    const worlds = await this.actions.listWorlds();
    list.innerHTML = '';
    if (worlds.length === 0) {
      list.innerHTML = '<div class="world-empty">No worlds yet. Create one!</div>';
      return;
    }
    for (const w of worlds) {
      const entry = document.createElement('div');
      entry.className = 'world-entry';
      entry.dataset.worldId = w.id;
      const date = new Date(w.lastPlayed).toLocaleString();
      entry.innerHTML = `<div class="name">${esc(w.name)}</div>
        <div class="meta">${esc(date)} &middot; ${w.hardcore ? '<span class="hardcore-label">Hardcore Mode!</span>' : w.gameMode === 'creative' ? 'Creative' : 'Survival'}</div>
        <div class="meta">Seed: ${esc(w.seedText || String(w.seed))}${variantOf(w.generator).kind !== 'default' ? ` &middot; ${KIND_NAMES[variantOf(w.generator).kind]}` : ''}</div>`;
      entry.addEventListener('click', () => {
        list.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
        entry.classList.add('selected');
        selected = w;
        play.disabled = false;
        del.disabled = edit.disabled = again.disabled = false;
      });
      entry.addEventListener('dblclick', () => this.actions.playWorld(w));
      list.appendChild(entry);
    }
  }

  /** vanilla EditWorldScreen: another name, and a copy to keep. */
  private editWorld(w: WorldMeta): void {
    const el = this.show(`
      <h2>Edit World</h2>
      <div class="field"><label for="world-rename">World Name</label><input id="world-rename" type="text" maxlength="32" value="${esc(w.name)}" autocomplete="off"></div>
      <button class="btn" data-action="backup">Save a Backup File</button>
      <button class="btn" data-action="restore">Open a Backup File...</button>
      <div class="hint mc-text" data-said style="font-size:calc(6*var(--px));color:#a0a0a0">A backup is the whole world in one file. Keep it somewhere safe; opening it adds the world to your list again, here or on another device.</div>
      <input type="file" class="hidden" data-file>
      <div class="btn-row foot"><button class="btn half" data-action="save">Save</button><button class="btn half" data-action="cancel">Cancel</button></div>`, { outside: true, id: 'edit-world' });
    const name = el.querySelector<HTMLInputElement>('#world-rename')!, said = el.querySelector<HTMLElement>('[data-said]')!, file = el.querySelector<HTMLInputElement>('[data-file]')!;
    const back = () => void this.worldList(), save = async () => { if (name.value.trim()) await this.actions.renameWorld(w, name.value.trim()); back(); };
    name.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') void save(); });
    el.querySelector('[data-action=save]')!.addEventListener('click', () => void save());
    el.querySelector('[data-action=cancel]')!.addEventListener('click', back);
    el.querySelector('[data-action=backup]')!.addEventListener('click', async () => {
      said.textContent = 'Packing the world...';
      try { said.textContent = await this.actions.backupWorld(w); } catch (e) { said.textContent = (e as Error).message; }
    });
    el.querySelector('[data-action=restore]')!.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      said.textContent = 'Opening the backup...';
      try { await this.actions.restoreWorld(f); back(); } catch (e) { said.textContent = (e as Error).message; }
    });
  }

  private confirmDelete(w: WorldMeta): void {
    const el = this.show(`
      <h2>Are you sure you want to delete this world?</h2>
      <p class="mc-text" style="color:#a0a0a0">'${esc(w.name)}' will be lost forever! (A long time!)</p>
      <div class="btn-row">
        <button class="btn half" data-action="yes">Delete</button>
        <button class="btn half" data-action="no">Cancel</button>
      </div>`, { outside: true, id: 'confirm-delete' });
    el.querySelector('[data-action=yes]')!.addEventListener('click', async () => {
      await this.actions.deleteWorld(w);
      void this.worldList();
    });
    el.querySelector('[data-action=no]')!.addEventListener('click', () => void this.worldList());
  }

  /** `like`: with the seed and the choices of that one (vanilla's Re-Create). */
  createWorld(like?: WorldMeta): void {
    // Game modes in vanilla's order: Survival, Hardcore (survival with one life at Hard), Creative.
    const modes = ['survival', 'hardcore', 'creative'] as const;
    let mode: (typeof modes)[number] = like?.hardcore ? 'hardcore' : like?.gameMode === 'creative' ? 'creative' : 'survival';
    let difficulty: Difficulty = like?.difficulty ?? 'normal';
    const el = this.show(`
      <div data-form><h2>Create New World</h2>
      <div class="field">
        <label for="world-name">World Name</label>
        <input id="world-name" type="text" maxlength="32" value="${esc(like ? `Copy of ${like.name}`.slice(0, 32) : 'New World')}" autocomplete="off">
      </div>
      <div class="field">
        <label for="world-seed">Seed for the world generator</label>
        <input id="world-seed" type="text" maxlength="64" value="${esc(like ? like.seedText || String(like.seed) : '')}" placeholder="Random if blank" autocomplete="off">
        <div class="hint">Numbers and text both work. The same seed always generates the same world.</div>
      </div>
      <div class="btn-row"><button class="btn half" data-action="mode">Game Mode: Survival</button><button class="btn half" data-action="difficulty">Difficulty: Normal</button></div>
      <div class="hint mc-text" data-mode-hint style="font-size:calc(6*var(--px));color:#a0a0a0;margin-bottom:calc(4*var(--px))"></div>
      <div class="btn-row"><button class="btn half" data-action="cheats">Allow Commands: OFF</button><button class="btn half" data-action="bots">Bots: None</button></div>
      <div class="hint mc-text" data-bots-hint style="font-size:calc(6*var(--px));color:#a0a0a0"></div>
      <div data-bot-names></div>
      ${WorldSetup.buttons({ bonus: true, rules: true })}
      <div class="btn-row foot">
        <button class="btn half" data-action="create">Create New World</button>
        <button class="btn half" data-action="cancel">Cancel</button>
      </div></div>`, { outside: true, id: 'create' });
    const modeBtn = el.querySelector<HTMLButtonElement>('[data-action=mode]')!;
    const hint = el.querySelector<HTMLDivElement>('[data-mode-hint]')!;
    const diffBtn = el.querySelector<HTMLButtonElement>('[data-action=difficulty]')!;
    let updateMode = () => {
      modeBtn.textContent = `Game Mode: ${{ survival: 'Survival', hardcore: 'Hardcore', creative: 'Creative' }[mode]}`;
      hint.textContent = {
        survival: 'Gather blocks by breaking them. Hardness and tool rules apply.',
        hardcore: 'Same as Survival Mode, locked at hardest difficulty, and one life only.',
        creative: 'Unlimited blocks, instant breaking, double-tap jump to fly.',
      }[mode];
      // Hardcore fixes the difficulty (vanilla greys the button out).
      diffBtn.disabled = mode === 'hardcore';
      diffBtn.textContent = `Difficulty: ${mode === 'hardcore' ? 'Hardcore' : DIFFICULTY_NAMES[difficulty]}`;
    };
    updateMode();
    modeBtn.addEventListener('click', () => { mode = modes[(modes.indexOf(mode) + 1) % modes.length]; updateMode(); });
    diffBtn.addEventListener('click', () => { difficulty = nextDifficulty(difficulty); updateMode(); });
    // (Vanilla: on in Creative and off otherwise, until it is chosen; never on in Hardcore.)
    let cheats: boolean | null = like?.commands?.cheats ?? null;
    const cheatBtn = el.querySelector<HTMLButtonElement>('[data-action=cheats]')!, may = () => mode !== 'hardcore' && (cheats ?? mode === 'creative');
    updateMode = ((was) => () => { was(); cheatBtn.disabled = mode === 'hardcore'; cheatBtn.textContent = `Allow Commands: ${may() ? 'ON' : 'OFF'}`; })(updateMode);
    updateMode();
    cheatBtn.addEventListener('click', () => { cheats = !may(); updateMode(); });
    const setup = new WorldSetup(el, el.querySelector<HTMLElement>('[data-form]')!, { bonus: true, rules: true, debug: true });
    if (like) setup.copy(like);
    const name = el.querySelector<HTMLInputElement>('#world-name')!;
    const seed = el.querySelector<HTMLInputElement>('#world-seed')!;
    // Players who come along and can be talked to: none to three, each with a name of its own.
    let bots = 0;
    const botBtn = el.querySelector<HTMLButtonElement>('[data-action=bots]')!, botNames = el.querySelector<HTMLDivElement>('[data-bot-names]')!, fields: HTMLInputElement[] = [];
    botBtn.addEventListener('click', () => {
      bots = (bots + 1) % (MOST_BUDDIES + 1);
      botBtn.textContent = `Bots: ${bots || 'None'}`;
      el.querySelector('[data-bots-hint]')!.textContent = bots ? 'They play with you, help you and do what you ask. Talk to them in the chat.' : '';
      while (fields.length < bots) {
        const k = fields.length, d = document.createElement('div');
        d.className = 'field';
        d.innerHTML = `<label for="bot-${k}">Name of Bot ${k + 1}</label><input id="bot-${k}" type="text" maxlength="${NAME_LENGTH}" value="${USUAL_NAMES[k]}" autocomplete="off">`;
        const input = d.querySelector('input')!;
        input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(); });
        fields.push(input);
        botNames.append(d);
      }
      fields.forEach((f, k) => f.parentElement!.classList.toggle('hidden', k >= bots));
    });
    const submit = () => this.actions.createWorld(name.value.trim() || 'New World', seed.value, mode === 'creative' ? 'creative' : 'survival', mode === 'hardcore' ? 'hard' : difficulty, mode === 'hardcore', setup.choice, may(), fields.slice(0, bots).map((f) => f.value));
    el.querySelector('[data-action=create]')!.addEventListener('click', submit);
    el.querySelector('[data-action=cancel]')!.addEventListener('click', () => void this.worldList());
    for (const input of [name, seed]) input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(); });
    name.focus();
    name.select();
  }

  loading(text: string, progress: number): void {
    let el = this.root.querySelector<HTMLDivElement>('[data-screen=loading]');
    if (!el) {
      el = this.show(`<div class="loading-text" data-text></div><div class="progress"><div data-bar></div></div>`, { outside: true, id: 'loading' });
    }
    el.querySelector('[data-text]')!.textContent = text;
    (el.querySelector('[data-bar]') as HTMLDivElement).style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  }

  message(title: string, body: string, button: string, onClick: () => void): void {
    const el = this.show(`<h2>${esc(title)}</h2><p class="mc-text" style="max-width:80vw;text-align:center">${esc(body)}</p><button class="btn" data-action="ok">${esc(button)}</button>`, { outside: true, id: 'message' });
    el.querySelector('[data-action=ok]')!.addEventListener('click', onClick);
  }

  /** The menu of a game on a server elsewhere, which goes on behind it. */
  pauseOnline(name: string, asks: number, act: { players(): void; friends(): void; server(): void; leave(): void; /** On arena servers. */ kit?(): void; /** Where there is a world to find one's way in. */ waypoints?(): void; /** Where the minigames are. */ mcc?: { games(): void; stats(): void; /** Out of a match. */ lobby?(): void } }): void {
    const back = () => this.pauseOnline(name, asks, act), el = this.show(`
      <h2>Game Menu</h2>
      <p class="mc-text" style="color:#a0a0a0;margin-top:0">${esc(name)}</p>
      <button class="btn" data-action="resume">Back to Game</button>
      ${act.mcc ? `<div class="btn-row"><button class="btn half" data-action="mcc-games">Games...</button><button class="btn half" data-action="mcc-stats">Statistics...</button></div>${act.mcc.lobby ? '<button class="btn" data-action="mcc-lobby">Back to the Lobby</button>' : ''}` : ''}
      <div class="btn-row"><button class="btn half" data-action="players">Players...</button><button class="btn half" data-action="friends">Friends...${asks ? `<b class="net-badge">${asks}</b>` : ''}</button></div>
      ${act.kit ? '<div class="btn-row"><button class="btn half" data-action="kit">Edit Kit...</button><button class="btn half" data-action="server">Server...</button></div>' : act.waypoints ? '<div class="btn-row"><button class="btn half" data-action="waypoints">Waypoints...</button><button class="btn half" data-action="server">Server...</button></div>' : '<button class="btn" data-action="server">Server...</button>'}
      <div class="btn-row"><button class="btn half" data-action="options">Options...</button><button class="btn half" data-action="controls">Controls...</button></div>
      ${EXTRAS}
      ${this.clipButton()}
      <button class="btn" data-action="leave">Disconnect</button>`, { dim: true, id: 'pause' });
    el.querySelector('[data-action=clip]')?.addEventListener('click', () => this.actions.saveClip());
    el.querySelector('[data-action=resume]')!.addEventListener('click', () => this.actions.resume());
    el.querySelector('[data-action=options]')!.addEventListener('click', () => this.actions.options(back));
    this.extras(el, back, true);
    el.querySelector('[data-action=controls]')!.addEventListener('click', () => this.controls(back, true));
    for (const k of ['games', 'stats', 'lobby'] as const) el.querySelector(`[data-action=mcc-${k}]`)?.addEventListener('click', () => act.mcc![k]!());
    for (const k of ['players', 'friends', 'server', 'leave', 'kit', 'waypoints'] as const) el.querySelector(`[data-action=${k}]`)?.addEventListener('click', () => act[k]!());
  }

  /** Somebody wants to leave in the middle of a fight: what it costs, and how long until it does not. */
  combatWarning(c: { until: number; foe: string }, heart: boolean, leave: () => void, back: () => void): void {
    const el = this.show(`<h2>You Are in Combat!</h2>
      <p class="mc-text" style="max-width:80vw;text-align:center">You are fighting ${esc(c.foe)}. If you leave now, you die here${heart ? ', lose a heart' : ''} and drop everything you carry.</p>
      <p class="mc-text" data-testid="combat-wait" style="color:#ffd27a"></p>
      <div class="btn-row"><button class="btn half" data-main data-action="stay">Keep Playing</button><button class="btn half" data-action="die"></button></div>`, { dim: true, id: 'combat' });
    const wait = el.querySelector<HTMLElement>('[data-testid=combat-wait]')!, die = el.querySelector<HTMLButtonElement>('[data-action=die]')!;
    const draw = () => {
      const left = Math.ceil((c.until - performance.now()) / 1000);
      wait.textContent = left > 0 ? `Safe to leave in ${left} s` : 'You can leave safely now.';
      die.textContent = left > 0 ? 'Leave and Die' : 'Disconnect';
      if (left <= 0 || !el.isConnected) clearInterval(clock);
    };
    const clock = setInterval(draw, 250);
    draw();
    el.querySelector('[data-action=stay]')!.addEventListener('click', back);
    die.addEventListener('click', () => { clearInterval(clock); leave(); });
  }
  private extras(el: HTMLElement, back: () => void, inGame: boolean): void {
    el.querySelector('[data-action=mods]')!.addEventListener('click', () => this.mods(back, inGame));
    el.querySelector('[data-action=gallery]')!.addEventListener('click', () => this.actions.gallery(back));
  }
  private clipButton(): string { const s = this.settings().clips; return s && this.actions.canClip() ? `<button class="btn" data-action="clip">Save Clip (Last ${clipName(s)})</button>` : ''; }

  /** `match`: what a match's menu offers in place of saving (see PvpMenus). */
  pause(worldName: string, match?: { restart(): void; setup(): void; leave(): void; /** What it is called, where not a match. */ what?: string; /** Minigames: what the first two do there. */ mcc?: { first: string; second: string } }): void {
    const el = this.show(`
      <h2>Game Menu</h2>
      <p class="mc-text" style="color:#a0a0a0;margin-top:0">${esc(worldName)}</p>
      <button class="btn" data-action="resume">Back to Game</button>
      ${!match && this.actions.bots() ? '<div class="btn-row"><button class="btn half" data-action="options">Options...</button><button class="btn half" data-action="bots">Bots...</button></div>' : '<button class="btn" data-action="options">Options...</button>'}
      ${EXTRAS}
      ${match ? '<button class="btn" data-action="controls">Controls...</button>' : '<div class="btn-row"><button class="btn half" data-action="controls">Controls...</button><button class="btn half" data-action="waypoints">Waypoints...</button></div>'}
      ${this.clipButton()}
      ${match ? `<div class="btn-row"><button class="btn half" data-action="restart">${match.mcc?.first ?? `Restart ${match.what ?? 'Match'}`}</button><button class="btn half" data-action="setup">${match.mcc?.second ?? 'Change Setup'}</button></div>
      <button class="btn" data-action="leave">Leave ${match.what ?? 'Match'}</button>` : '<button class="btn" data-action="quit">Save and Quit to Title</button>'}`, { dim: true, id: 'pause' });
    el.querySelector('[data-action=resume]')!.addEventListener('click', () => this.actions.resume());
    el.querySelector('[data-action=options]')!.addEventListener('click', () => this.actions.options(() => this.pause(worldName, match)));
    el.querySelector('[data-action=controls]')!.addEventListener('click', () => this.controls(() => this.pause(worldName, match), true));
    el.querySelector('[data-action=bots]')?.addEventListener('click', () => this.bots(() => this.pause(worldName, match)));
    this.extras(el, () => this.pause(worldName, match), true);
    el.querySelector('[data-action=clip]')?.addEventListener('click', () => this.actions.saveClip());
    if (match) for (const k of ['restart', 'setup', 'leave'] as const) el.querySelector(`[data-action=${k}]`)!.addEventListener('click', () => match[k]());
    else {
      el.querySelector('[data-action=quit]')!.addEventListener('click', () => this.actions.saveAndQuit());
      el.querySelector('[data-action=waypoints]')!.addEventListener('click', () => this.actions.waypoints());
    }
  }

  /** Who plays along in this world: more of them, fewer, other names. */
  bots(back: () => void): void {
    const act = this.actions.bots();
    if (!act) { back(); return; }
    const names = act.names(), hardcore = act.hardcore;
    const el = this.show(`
      <h2>Bots</h2>
      <p class="mc-text" style="color:#a0a0a0;margin-top:0;max-width:86vw;text-align:center">They play with you, help you and do what you ask. Talk to them in the chat: "get 10 iron", "build a big stone house", "follow me", "what can you do".</p>
      ${names.map((n, k) => `<div class="field"><label for="bot-${k}">Name of Bot ${k + 1}</label><div class="btn-row"><input id="bot-${k}" type="text" maxlength="${NAME_LENGTH}" value="${esc(n)}" autocomplete="off" style="flex:1;min-width:0"><button class="btn" data-remove="${k}" style="width:auto;padding:0 calc(6*var(--px))">Remove</button></div></div>`).join('')}
      ${names.length < MOST_BUDDIES ? `<button class="btn" data-action="add">Add a Bot</button>` : ''}
      ${hardcore ? '<p class="mc-text" style="color:#ffb0a0;margin:0">In Hardcore a bot that dies is gone for good.</p>' : ''}
      <button class="btn" data-action="done" data-main>Done</button>`, { dim: true, id: 'bots' });
    const inputs = [...el.querySelectorAll<HTMLInputElement>('input')], keep = () => { inputs.forEach((f, k) => { if (f.value.trim() && f.value !== names[k]) names[k] = act.rename(names[k], f.value) ?? names[k]; }); };
    for (const f of inputs) f.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { keep(); f.blur(); } });
    el.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach((b) => b.addEventListener('click', () => { keep(); act.remove(names[+b.dataset.remove!]); this.bots(back); }));
    el.querySelector('[data-action=add]')?.addEventListener('click', () => { keep(); act.add(''); this.bots(back); });
    el.querySelector('[data-action=done]')!.addEventListener('click', () => { keep(); back(); });
  }

  /** The keys the player has chosen. */
  get keys(): Keys { return this.settings().keys; }

  controls(back: () => void, inGame = false): void {
    const again = () => this.controls(back, inGame), k = (id: BindId) => keyName(keyOf(this.keys, id));
    const keyboard = `
        <h3>Keyboard and mouse</h3>
        <p>Press ${esc(k('jump'))} twice to fly in creative, ${esc(k('sneak'))} or ${esc(k('flyDown'))} to go down again.</p>
        <p>Hold ${esc(k('sprint'))} to sprint, or press ${esc(k('forward'))} twice.</p>
        <p>Hold ${esc(k('use'))} to eat, draw a bow, load a crossbow or raise a shield.</p>
        <p>With Clips switched on in Mods, ${esc(k('clip'))} saves the last stretch of the game as a video. It is kept in the Gallery, to watch and to share.</p>
        <p>${esc(k('waypoints'))} opens your waypoints: places to find again, with a sign and a beam of light over each. Where you died last is among them.</p>
        <p>The wheel goes along the hotbar. Ctrl+${esc(k('drop'))} drops the whole stack.</p>
        <p>In the inventory, point at a slot and press ${hotbarKeys(this.keys)}, ${esc(k('swapHands'))} or ${esc(k('drop'))} to move or drop what is in it.</p>`, touch = `
        <h3>Touch (hold the phone sideways)</h3>
        <p>Left: direction pad, sneak in its middle. Tap forwards twice to sprint.</p>
        <p>Right: drag to look, tap to use, place or attack, hold to break or eat.</p>
        <p>Jump button: tap twice to fly in creative. Item button: hold to raise a shield, draw a bow, load a crossbow or eat.</p>
        <p>Hotbar: tap to select, hold to drop. The slot beside it swaps hands.</p>`, pad = `
        <h3>Controller</h3>
        <p>Left stick: walk (press it to sprint). Right stick: look (press it to sneak). A: jump, twice to fly in creative. B: sneak, or fly down.</p>
        <p>Right trigger: attack and break. Left trigger: use and place. Bumpers: go along the hotbar. X: swap hands. Y: inventory. Down on the pad: drop.</p>
        <p>In menus: the left stick or the pad moves the pointer, A clicks, X right-clicks, Y moves a stack across, B goes back, the right stick scrolls.</p>
        <h3>Boats</h3>
        <p>Drive and steer as you walk: forwards and back are the engine, left and right the helm. Sneak gets out. The inventory key opens the Expedition Boat's hold.</p>
        <p>Submarine: ${esc(k('jump'))} rises and ${esc(k('flyDown'))} dives; on a controller A and X, on a touch screen the two round buttons.</p>`;
    const el = this.show(`
      <h2>Controls</h2>
      <div class="btn-row"><button class="btn half" data-action="keys">Key Binds...</button><button class="btn half" data-action="mouse">Mouse &amp; Touch...</button></div>
      <div class="mc-text controls-help">
        ${isTouchDevice() ? touch + pad + keyboard : keyboard + pad + touch}
      </div>
      <button class="btn" data-action="back">Done</button>`, { outside: !inGame, dim: inGame, id: 'controls' });
    el.querySelector('[data-action=back]')!.addEventListener('click', back);
    el.querySelector('[data-action=keys]')!.addEventListener('click', () => this.keyBinds(again, inGame));
    el.querySelector('[data-action=mouse]')!.addEventListener('click', () => this.mouseTouchOptions(again, inGame));
  }

  keyBinds(back: () => void, inGame: boolean): void {
    const el = this.show(KEY_BINDS_HTML, { outside: !inGame, dim: inGame, id: 'key-binds' });
    bindKeys(el, () => this.keys, (k) => { const s = this.settings(); s.keys = k; this.actions.settingsChanged(s, 'keys'); }, back);
  }

  /** F11 was pressed: the button in Options, if that is open, says so. */
  refreshFullscreen(): void {
    const b = document.querySelector('[data-screen=options] [data-setting=fullscreen]');
    if (b) b.textContent = `Fullscreen: ${this.settings().fullscreen ? 'ON' : 'OFF'}`;
  }

  options(back: () => void, inGame: boolean): void {
    const s = this.settings();
    const el = this.show(`
      <h2>Options</h2>
      <div class="options-grid" data-grid></div>
      <div class="btn-row">
        <button class="btn half" data-action="reset">Reset to Defaults</button>
        <button class="btn half" data-action="done">Done</button>
      </div>`, { outside: !inGame, dim: inGame, id: 'options' });
    const grid = el.querySelector<HTMLDivElement>('[data-grid]')!;
    const { slider, toggle, link } = this.optionControls(grid, s);
    const onOff = (v: boolean) => (v ? 'ON' : 'OFF');
    slider('fov', (v) => `FOV: ${v === 70 ? 'Normal' : v === 110 ? 'Quake Pro' : v}`, 1);
    link('mods', 'Mods...', () => this.mods(() => this.options(back, inGame), inGame));
    link('sounds', 'Music & Sounds...', () => this.soundOptions(() => this.options(back, inGame), inGame));
    slider('renderDistance', (v) => `Render Distance: ${v} chunks${inGame && v > this.actions.farthest() ? ` (${this.actions.farthest()} here)` : ''}`, 1);
    slider('sensitivity', (v) => `Sensitivity: ${v === 0 ? '*yawn*' : v === 1 ? 'HYPERSPEED!!!' : Math.round(v * 200) + '%'}`, 0.01);
    slider('brightness', (v) => `Brightness: ${v === 0 ? 'Moody' : v === 1 ? 'Bright' : '+' + Math.round(v * 100) + '%'}`, 0.01);
    slider('renderScale', (v) => `Render Scale: ${Math.round(v * 100)}%`, 0.05);
    toggle('dynamicResolution', (v) => `Dynamic Resolution: ${onOff(v)}`, (v) => !v);
    slider('guiScale', (v) => `GUI Scale: ${v === 0 ? 'Auto' : v}`, 1);
    toggle('fullscreen', (v) => (canFullscreen() ? `Fullscreen: ${onOff(v)}` : isTouchDevice() ? 'Fullscreen: Not Available' : 'Fullscreen: Press F11'), (v) => !v);
    grid.querySelector<HTMLButtonElement>('[data-setting=fullscreen]')!.disabled = !canFullscreen();
    toggle('fancyLeaves', (v) => `Graphics: ${v ? 'Fancy' : 'Fast'}`, (v) => !v);
    toggle('smoothLighting', (v) => `Smooth Lighting: ${onOff(v)}`, (v) => !v);
    toggle('clouds', (v) => `Clouds: ${v ? 'Fancy' : 'OFF'}`, (v) => !v);
    toggle('view', (v) => `View: ${v === 'first' ? 'First Person' : v === 'back' ? 'From Behind' : 'From the Front'}`, (v) => VIEWS[(VIEWS.indexOf(v) + 1) % VIEWS.length]);
    toggle('viewBobbing', (v) => `View Bobbing: ${onOff(v)}`, (v) => !v);
    toggle('entityShadows', (v) => `Entity Shadows: ${onOff(v)}`, (v) => !v);
    slider('damageTilt', (v) => `Damage Tilt: ${v === 0 ? 'OFF' : Math.round(v * 100) + '%'}`, 0.01);
    toggle('fovEffects', (v) => `FOV Effects: ${onOff(v)}`, (v) => !v);
    toggle('toggleSneak', (v) => `Sneak: ${v ? 'Toggle' : 'Hold'}`, (v) => !v);
    toggle('toggleSprint', (v) => `Sprint: ${v ? 'Toggle' : 'Hold'}`, (v) => !v);
    toggle('autoJump', (v) => `Auto-Jump: ${onOff(v)}`, (v) => !v);
    toggle('mainHand', (v) => `Main Hand: ${v === 'left' ? 'Left' : 'Right'}`, (v) => (v === 'left' ? 'right' : 'left'));
    toggle('attackIndicator', (v) => `Attack Indicator: ${{ off: 'OFF', crosshair: 'Crosshair', hotbar: 'Hotbar' }[v]}`, (v) => (v === 'crosshair' ? 'hotbar' : v === 'hotbar' ? 'off' : 'crosshair'));
    toggle('narrator', (v) => `Narrator: ${!canNarrate() ? 'Not Available' : { off: 'OFF', all: 'Narrates All', chat: 'Narrates Chat', system: 'Narrates System' }[v]}`, (v) => (v === 'off' ? 'all' : v === 'all' ? 'chat' : v === 'chat' ? 'system' : 'off'));
    grid.querySelector<HTMLButtonElement>('[data-setting=narrator]')!.disabled = !canNarrate();
    const diff = inGame ? this.actions.difficulty() : null;
    if (diff) {
      // Vanilla's in-game Options screen carries the world difficulty.
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.action = 'difficulty';
      let value = diff.value;
      const label = () => {
        b.textContent = diff.hardcore ? 'Difficulty: Hardcore' : `Difficulty: ${DIFFICULTY_NAMES[value]}${diff.locked ? ' (locked)' : ''}`;
      };
      label();
      b.disabled = diff.locked;
      b.addEventListener('click', () => { value = nextDifficulty(value); this.actions.setDifficulty(value); label(); });
      grid.appendChild(b);
    }
    let cheats = inGame ? this.actions.cheats() : null;
    if (cheats !== null) {
      const b = document.createElement('button'), label = () => { b.textContent = `Allow Commands: ${onOff(!!cheats)}`; };
      b.className = 'btn';
      b.dataset.action = 'cheats';
      b.disabled = !!diff?.hardcore;
      label();
      b.addEventListener('click', () => { cheats = !cheats; this.actions.setCheats(cheats); label(); });
      grid.appendChild(b);
    }
    toggle('particles', (v) => `Particles: ${{ all: 'All', decreased: 'Decreased', minimal: 'Minimal' }[v]}`, (v) => (v === 'all' ? 'decreased' : v === 'decreased' ? 'minimal' : 'all'));
    slider('maxFps', (v) => `Max Framerate: ${v >= MOST_FPS ? 'Unlimited' : `${v} fps`}`, 10);
    const again = () => this.options(back, inGame);
    link('skinParts', 'Skin Customization...', () => this.skinParts(again, inGame));
    link('chatSettings', 'Chat Settings...', () => this.chatSettings(again, inGame));
    link('accessibility', 'Accessibility Settings...', () => this.accessibility(again, inGame));
    link('mouseTouch', 'Mouse & Touch...', () => this.mouseTouchOptions(() => this.options(back, inGame), inGame));
    link('keyBinds', 'Key Binds...', () => this.keyBinds(() => this.options(back, inGame), inGame));
    link('controls', 'Controls...', () => this.controls(() => this.options(back, inGame), inGame));
    if (!inGame) link('roll', 'Credits...', () => this.actions.credits(again));
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
    el.querySelector('[data-action=reset]')!.addEventListener('click', () => {
      const here = defaultSettings();
      for (const k of Object.keys(here) as (keyof Settings)[]) {
        (s as unknown as Record<string, unknown>)[k] = here[k];
        this.actions.settingsChanged(s, k);
      }
      this.options(back, inGame);
    });
  }

  /** A page of Options with a title, some controls and Done. */
  private page(id: string, title: string, back: () => void, inGame: boolean) {
    const el = this.show(`
      <h2>${title}</h2>
      <div class="options-grid" data-grid></div>
      <div class="btn-row"><button class="btn" data-action="done">Done</button></div>`, { outside: !inGame, dim: inGame, id });
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
    const grid = el.querySelector<HTMLDivElement>('[data-grid]')!;
    return { grid, ...this.optionControls(grid, this.settings()) };
  }

  /** Which parts of the outer layer of one's skin are shown, and which hand is the main one (vanilla SkinCustomizationScreen). */
  skinParts(back: () => void, inGame: boolean): void {
    const s = this.settings(), { grid, toggle } = this.page('skin-parts', 'Skin Customization', back, inGame);
    SKIN_LAYERS.forEach((name, i) => {
      const b = document.createElement('button'), label = () => { b.textContent = `${name}: ${s.skinParts & (1 << i) ? 'OFF' : 'ON'}`; };
      b.className = 'btn';
      b.dataset.part = String(i);
      label();
      b.addEventListener('click', () => { s.skinParts ^= 1 << i; label(); this.actions.settingsChanged(s, 'skinParts'); });
      grid.append(b);
    });
    toggle('mainHand', (v) => `Main Hand: ${v === 'left' ? 'Left' : 'Right'}`, (v) => (v === 'left' ? 'right' : 'left'));
  }

  /** What of the chat is shown over the world, and how (vanilla ChatOptionsScreen). */
  chatSettings(back: () => void, inGame: boolean): void {
    const { toggle, slider } = this.page('chat-settings', 'Chat Settings', back, inGame), onOff = (v: boolean) => (v ? 'ON' : 'OFF'), part = (name: string) => (v: number) => `${name}: ${v === 0 ? 'OFF' : `${Math.round(v * 100)}%`}`;
    toggle('chat', (v) => `Chat: ${{ all: 'Shown', commands: 'Commands Only', off: 'Hidden' }[v]}`, (v) => (v === 'all' ? 'commands' : v === 'commands' ? 'off' : 'all'));
    toggle('chatColours', (v) => `Colors: ${onOff(v)}`, (v) => !v);
    slider('chatOpacity', part('Chat Text Opacity'), 0.05);
    slider('chatBackground', part('Text Background Opacity'), 0.05);
    slider('chatSize', part('Chat Text Size'), 0.05);
    slider('chatSpacing', part('Line Spacing'), 0.05);
    slider('chatWidth', part('Width'), 0.05);
    slider('chatHeight', part('Height'), 0.05);
    slider('chatTime', (v) => `Lines Stay: ${v} s`, 1);
    toggle('chatSuggestions', (v) => `Command Suggestions: ${onOff(v)}`, (v) => !v);
  }

  /** What makes the game easier to look at, to hear and to bear (vanilla AccessibilityOptionsScreen). */
  accessibility(back: () => void, inGame: boolean): void {
    const { grid, toggle, slider } = this.page('accessibility', 'Accessibility Settings', back, inGame), onOff = (v: boolean) => (v ? 'ON' : 'OFF'), part = (name: string) => (v: number) => `${name}: ${v === 0 ? 'OFF' : `${Math.round(v * 100)}%`}`;
    toggle('narrator', (v) => `Narrator: ${!canNarrate() ? 'Not Available' : { off: 'OFF', all: 'Narrates All', chat: 'Narrates Chat', system: 'Narrates System' }[v]}`, (v) => (v === 'off' ? 'all' : v === 'all' ? 'chat' : v === 'chat' ? 'system' : 'off'));
    grid.querySelector<HTMLButtonElement>('[data-setting=narrator]')!.disabled = !canNarrate();
    toggle('subtitles', (v) => `Show Subtitles: ${onOff(v)}`, (v) => !v);
    toggle('autoJump', (v) => `Auto-Jump: ${onOff(v)}`, (v) => !v);
    toggle('toggleSneak', (v) => `Sneak: ${v ? 'Toggle' : 'Hold'}`, (v) => !v);
    toggle('toggleSprint', (v) => `Sprint: ${v ? 'Toggle' : 'Hold'}`, (v) => !v);
    toggle('fovEffects', (v) => `FOV Effects: ${onOff(v)}`, (v) => !v);
    slider('distortion', part('Distortion Effects'), 0.01);
    slider('darknessPulse', part('Darkness Pulsing'), 0.01);
    slider('damageTilt', part('Damage Tilt'), 0.01);
    slider('glintSpeed', part('Glint Speed'), 0.01);
    slider('glintStrength', part('Glint Strength'), 0.01);
    toggle('hideFlashes', (v) => `Hide Sky Flashes: ${onOff(v)}`, (v) => !v);
    toggle('splashes', (v) => `Hide Splash Texts: ${onOff(!v)}`, (v) => !v);
    slider('toastTime', (v) => `Notification Time: ${v}x`, 0.5);
    toggle('idleFps', (v) => `Fewer Pictures When Idle: ${onOff(v)}`, (v) => !v);
  }

  /** The built-in helpers, each a card with a switch. */
  mods(back: () => void, inGame: boolean): void {
    const s = this.settings(), el = this.show(`
      <h2>Mods</h2>
      <div class="mod-grid" data-grid></div>
      <div class="btn-row"><button class="btn half" data-action="gallery">Gallery...</button><button class="btn half" data-action="done" data-main>Done</button></div>`, { outside: !inGame, dim: inGame, id: 'mods' });
    modCards(el.querySelector('[data-grid]')!, s, (key) => this.actions.settingsChanged(s, key), new Set(this.actions.canClip() ? [] : ['clips'] as const));
    el.querySelector('[data-action=gallery]')!.addEventListener('click', () => this.actions.gallery(() => this.mods(back, inGame)));
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
  }

  /** Volumes, each heard as its slider moves; muting; how often there is music; every sound there is, and who made them. */
  soundOptions(back: () => void, inGame: boolean): void {
    const s = this.settings();
    const el = this.show(`
      <h2>Music &amp; Sound Options</h2>
      <div class="options-grid" data-grid></div>
      <div class="btn-row"><button class="btn" data-action="done">Done</button></div>`, { outside: !inGame, dim: inGame, id: 'sounds' });
    const again = () => this.soundOptions(back, inGame), { slider, toggle, link } = this.optionControls(el.querySelector<HTMLDivElement>('[data-grid]')!, s);
    const label = (name: string) => (v: number) => `${name}: ${v === 0 ? 'OFF' : Math.round(v * 100) + '%'}`;
    slider('volume', label('Master Volume'), 0.01, () => this.actions.previewSound('master'));
    toggle('muted', (v) => `Mute Everything: ${v ? 'ON' : 'OFF'}`, (v) => !v);
    for (const [key, name, of] of LEVELS) slider(key, label(name), 0.01, () => this.actions.previewSound(of));
    toggle('musicFrequency', (v) => `Music Frequency: ${{ constant: 'Constant', frequent: 'Frequent', default: 'Default' }[v]}`, (v) => (v === 'default' ? 'frequent' : v === 'frequent' ? 'constant' : 'default'));
    toggle('subtitles', (v) => `Show Subtitles: ${v ? 'ON' : 'OFF'}`, (v) => !v);
    link('soundTest', 'Sound Test...', () => this.soundTest(again, inGame));
    link('credits', 'Sound Credits...', () => void this.soundCredits(again, inGame));
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
  }

  /** Who made the sounds and the music: docs/AUDIO_CREDITS.md, as a list. */
  async soundCredits(back: () => void, inGame: boolean): Promise<void> {
    const el = this.show(`
      <h2>Sound Credits</h2>
      <div class="credits" data-credits>...</div>
      <div class="btn-row"><button class="btn" data-action="done">Done</button></div>`, { outside: !inGame, dim: inGame, id: 'sound-credits' });
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
    const md = await import('../../docs/AUDIO_CREDITS.md?raw').then((m) => m.default, () => 'The list could not be loaded.');
    el.querySelector('[data-credits]')!.innerHTML = creditsHtml(md);
  }

  /**
   * Every sound in the game, grouped, each a button that plays it (a random
   * variant, like in play), so the sounds can be judged in the game itself.
   */
  soundTest(back: () => void, inGame: boolean, group = 0): void {
    const el = this.show(`
      <h2>Sound Test</h2>
      <div class="btn-row"><button class="btn" data-action="group"></button></div>
      <div class="options-grid sound-grid" data-grid></div>
      <div class="btn-row"><button class="btn" data-action="done">Done</button></div>`, { outside: !inGame, dim: inGame, id: 'sound-test' });
    const g = SOUND_GROUPS[group];
    const groupBtn = el.querySelector<HTMLButtonElement>('[data-action=group]')!;
    groupBtn.textContent = `Group: ${g}`;
    groupBtn.addEventListener('click', () => this.soundTest(back, inGame, (group + 1) % SOUND_GROUPS.length));
    const grid = el.querySelector<HTMLDivElement>('[data-grid]')!;
    for (const name of ALL_SOUNDS.filter((n) => soundGroup(n) === g)) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.sound = name;
      b.textContent = name.replace(/^(block|entity|item|ambient)\./, '').replace(/_/g, ' ');
      b.title = name;
      b.addEventListener('click', () => this.actions.playSound(name));
      grid.appendChild(b);
    }
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
  }

  /** Mouse and touch settings, a sub-screen of Options (like vanilla's "Mouse Settings..."). */
  mouseTouchOptions(back: () => void, inGame: boolean): void {
    const s = this.settings();
    const el = this.show(`
      <h2>Mouse &amp; Touch Settings</h2>
      <div class="options-grid" data-grid></div>
      <div class="btn-row"><button class="btn" data-action="done">Done</button></div>`, { outside: !inGame, dim: inGame, id: 'mouse-touch' });
    const { slider, toggle } = this.optionControls(el.querySelector<HTMLDivElement>('[data-grid]')!, s);
    slider('scrollSensitivity', (v) => `Scroll Wheel: ${v === 0 ? 'OFF' : Math.round(v * 100) + '%'}`, 0.05);
    toggle('invertY', (v) => `Invert Mouse: ${v ? 'ON' : 'OFF'}`, (v) => !v);
    toggle('touchControls', (v) => `Touch Controls: ${v === 'auto' ? 'Auto' : v === 'on' ? 'ON' : 'OFF'}`, (v) => (v === 'auto' ? 'on' : v === 'on' ? 'off' : 'auto'));
    slider('touchSensitivity', (v) => `Touch Sensitivity: ${Math.round(v * 200)}%`, 0.01);
    slider('gamepadSensitivity', (v) => `Controller Sensitivity: ${Math.round(v * 200)}%`, 0.01);
    slider('touchButtonSize', (v) => `Button Size: ${Math.round(v * 100)}%`, 0.05);
    el.querySelector('[data-action=done]')!.addEventListener('click', back);
  }

  /** Builders for option sliders, toggles and sub-screen buttons appended to `grid`. */
  private optionControls(grid: HTMLDivElement, s: Settings) {
    const slider = (key: keyof typeof SETTING_LIMITS, label: (v: number) => string, step: number, moved?: () => void) => {
      const [lo, hi] = SETTING_LIMITS[key];
      const wrap = document.createElement('div');
      wrap.className = 'slider';
      wrap.dataset.setting = key;
      wrap.innerHTML = `<div class="track"></div><div class="thumb"></div><div class="label"></div><input type="range" min="${lo}" max="${hi}" step="${step}" aria-label="${key}">`;
      const input = wrap.querySelector('input')!;
      const thumb = wrap.querySelector<HTMLDivElement>('.thumb')!;
      const lab = wrap.querySelector<HTMLDivElement>('.label')!;
      const sync = () => {
        const v = s[key] as number;
        input.value = String(v);
        lab.textContent = label(v);
        thumb.style.left = `calc(${((v - lo) / (hi - lo)) * 100}% - ${((v - lo) / (hi - lo)) * 8}px * var(--ui-scale))`;
      };
      input.addEventListener('input', () => {
        (s as unknown as Record<string, number>)[key] = Number(input.value);
        sync();
        this.actions.settingsChanged(s, key);
        if (moved) moved(); else this.actions.sliderMoved();
      });
      sync();
      grid.appendChild(wrap);
    };
    const toggle = <K extends keyof Settings>(key: K, label: (v: Settings[K]) => string, next: (v: Settings[K]) => Settings[K]) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.setting = key;
      b.textContent = label(s[key]);
      b.addEventListener('click', () => {
        s[key] = next(s[key]);
        b.textContent = label(s[key]);
        this.actions.settingsChanged(s, key);
      });
      grid.appendChild(b);
    };
    const link = (action: string, text: string, open: () => void) => {
      const b = document.createElement('button');
      b.className = 'btn';
      b.dataset.action = action;
      b.textContent = text;
      b.addEventListener('click', open);
      grid.appendChild(b);
    };
    return { slider, toggle, link };
  }
}
