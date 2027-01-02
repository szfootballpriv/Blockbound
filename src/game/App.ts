import { LEVELS } from '../commands/names';
import type { SavedCrew } from '../buddies/Crew';
import { USUAL_NAMES, tidyName } from '../buddies/names';
import { exploredBy } from '../world/gen/structures/index';
import { ClipRecorder, download } from '../clips/ClipRecorder';
import { Gallery, fileName } from '../clips/Gallery';
import { GalleryMenu } from '../ui/GalleryMenu';
import { clipName } from '../clips/lengths';
import { Pace } from '../engine/Pace';
import { ARMOR_SLOT_BASE, OFFHAND_SLOT, loadedLook, type ItemStack } from '../inventory/Inventory';
import { Renderer } from '../engine/Renderer';
import { FACE_TILES, LAYER_ANIM } from '../engine/tiles';
import { WorkerPool } from '../world/WorkerPool';
import { WorldStorage, newWorldId, SAVE_VERSION, type WorldMeta } from '../save/WorldStorage';
import { InputState } from '../input/InputState';
import { KeyboardMouse } from '../input/KeyboardMouse';
import { TouchControls } from '../input/TouchControls';
import { Gamepad } from '../input/Gamepad';
import { Hud } from '../ui/Hud';
import { Subtitles, narrate } from '../ui/Subtitles';
import { ModeSwitch } from '../ui/ModeSwitch';
import { SpectatorMenu } from '../ui/SpectatorMenu';
import { CreditsScreen } from '../ui/Credits';
import { readHotbars, saveHotbar } from '../inventory/savedHotbars';
import { TIPS } from '../ui/itemText';
import { paintHud } from '../clips/hudPainter';
import { InventoryScreen } from '../ui/InventoryScreen';
import { DeathScreen } from '../ui/DeathScreen';
import { SleepScreen } from '../ui/SleepScreen';
import { Menus } from '../ui/Menus';
import { Game, type Words } from './Game';
import { SOUND_CATEGORIES, SoundEngine, type SoundCategory } from '../audio/SoundEngine';
import { UiSounds } from '../audio/UiSounds';
import { MusicPlayer } from '../audio/MusicPlayer';
import { keyName, keyOf, readLayout, type BindId } from '../input/bindings';
import { MOST_FPS, VIEWS, keepPace, keptPace, isTouchDevice, loadSettings, saveSettings, type Settings } from './settings';
import { seedFromString } from '../world/gen/random';
import { PvpSession, arenaMeta } from '../pvp/PvpSession';
import { MccSession, mccMeta, ownAnswers } from '../mcc/MccSession';
import { drawn } from '../mcc/world';
import { PLANS } from '../mcc/maps';
import { GAMES, TEAMS, type GameId, type MatchChoice, type TeamId } from '../mcc/games';
import { QUICK } from '../mcc/quick';
import { DUEL_QUICK } from '../pvp/mateTalk';
import type { MccPort } from '../mcc/port';
import { OnlineMcc, mccTouched } from '../net/mccPort';
import type { MatchViewM, MccView } from '../mcc/view';
import { MccHud } from '../ui/MccHud';
import { MccMenus } from '../ui/MccMenus';
import { ARENA_NAMES } from '../pvp/arena';
import { cleanSetup, type KitLayout, type MatchSetup } from '../pvp/kit';
import { drillSetup, type Drill } from '../pvp/training';
import type { MatchState } from '../pvp/match';
import { Titles } from '../ui/Titles';
import { MatchHud } from '../ui/MatchHud';
import { PvpMenus } from '../ui/PvpMenus';
import { CURRENT_GENERATOR } from '../world/gen/TerrainGenerator';
import { getItem } from '../inventory/items';
import { CRAFTS, craftItem, type CraftType } from '../mobs/crafts';
import { itemIcon } from '../ui/icons';
import { canFullscreen, isFullscreen, setFullscreen } from '../ui/fullscreen';
import { isGround, type DimensionType } from '../world/dimensions';
import { variantOf } from '../world/gen/variants';
import type { WorldChoice } from '../ui/WorldSetup';
import { NetSkins } from '../net/skins';
import { Wardrobe } from '../skin/wardrobe';
import { SkinMenus } from '../ui/SkinMenus';
import { playerModel } from '../engine/player/playerModel';
import { skinOfModel } from '../engine/player/skinModel';
import type { Difficulty, GameMode, MenuSnapshot, ServerMessage } from './protocol';
import { mortal } from './protocol';
import { Online } from '../net/Online';
import type { RemoteLink } from '../net/RemoteLink';
import { NetError } from '../net/connection';
import { LIMITS, type ArenaView } from '../net/wire';
import { Sight } from '../engine/Sight';
import { attackBarIcon } from '../ui/hudIcons';
import { SignEditor } from '../ui/SignEditor';
import { BookScreen } from '../ui/BookScreen';
import { WaypointMarks, WaypointMenu } from '../ui/Waypoints';
import { CommandEditor, type CommandCellView } from '../ui/CommandEditor';
import { Chat } from '../ui/Chat';
import { faces, OnlineMenus } from '../ui/OnlineMenus';
import { blockIdByName, BLOCKS, getBlock } from '../world/blocks';

/** What went wrong with the browser's storage, in words a player can do something with. */
function storageTrouble(e: unknown): string {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'QuotaExceededError') return 'This browser has no room left for saves. Delete a world you no longer need, or free some space on the device.';
  return `The browser did not let the game save (${e instanceof Error ? e.message : String(e)}). Reload the page and try again.`;
}

/**
 * Top-level application: boot, menus, and the lifecycle of game sessions.
 * Long-lived resources (WebGL renderer, worker pool, storage) are created once
 * and reused by every world that is opened.
 */
export class App {
  readonly settings: Settings = loadSettings();
  private prevSettings: Settings = { ...this.settings };
  readonly input = new InputState();
  readonly renderer: Renderer;
  readonly pool: WorkerPool;
  readonly kbm: KeyboardMouse;
  readonly touch: TouchControls;
  readonly hud: Hud;
  readonly inventoryScreen: InventoryScreen;
  readonly deathScreen: DeathScreen;
  readonly sleepScreen: SleepScreen;
  readonly menus: Menus;
  readonly pvpMenus: PvpMenus;
  readonly matchHud: MatchHud;
  readonly mccHud: MccHud;
  readonly mccMenus: MccMenus;
  /** The way to the minigames, when the open world is theirs. */
  mcc: MccPort | null = null;
  readonly clips: ClipRecorder;
  readonly gallery = new Gallery();
  private galleryMenu!: GalleryMenu;
  /** The match being played, when the open world is an arena. */
  session: PvpSession | null = null;
  /** The multiplayer server, its screens and the chat. */
  readonly online = new Online();
  readonly onlineMenus: OnlineMenus;
  readonly chat: Chat;
  readonly titles: Titles;
  readonly signEditor: SignEditor;
  readonly bookScreen: BookScreen;
  readonly commandEditor: CommandEditor;
  private marks: WaypointMarks;
  private waypointMenu: WaypointMenu;
  /** The player's skins, their way to and from the server, and the screens for them. */
  readonly wardrobe = new Wardrobe();
  readonly netSkins = new NetSkins(this.online, this.wardrobe);
  readonly skinMenus: SkinMenus;
  private skinsBack: () => void = () => undefined;
  private openSkins(back: () => void): void { this.skinsBack = back; this.skinMenus.open(); }
  /** The game shows the player's own arm in what they wear, and others in theirs. */
  private dress(): void {
    const g = this.game, me = this.online.me;
    if (!g) return;
    g.hand.setSkin(this.wardrobe.wornSkin ?? (g.link && me ? skinOfModel(playerModel('player', me.outfit)) : null));
    g.own.dress(g.link ? me?.outfit : undefined, this.wardrobe.wornSkin);
    g.mannequins.people.skins = g.others.skins = this.wardrobe.others ? (own) => this.netSkins.get(own) : null;
  }
  /** Counts comings and goings, so that what was on its way for an earlier one is dropped. */
  private trip = 0;
  /** When the finished match's result comes up. */
  private resultAt = 0;
  /** One sound engine for the whole page: menus and every world share it. */
  readonly sound = new SoundEngine();
  readonly ui = new UiSounds(this.sound);
  readonly music = new MusicPlayer(this.sound);
  private setVolumes(s: Settings): void {
    this.sound.setVolume(s.muted ? 0 : s.volume);
    for (const c of SOUND_CATEGORIES) this.sound.setLevel(c, s[`${c}Volume`]);
    this.music.setLevel(s.musicVolume);
    this.music.frequency = s.musicFrequency;
  }
  private previewAt = 0;
  /** A slider moves: let it be heard, a few times a second at most. Music that is silent just now begins. */
  private preview(of: SoundCategory | 'music' | 'master'): void {
    this.sound.unlock();
    if (of === 'music') { this.music.soon(); return; }
    const now = performance.now();
    if (now - this.previewAt < 220) return;
    this.previewAt = now;
    this.sound.preview(of === 'master' ? 'effects' : of);
  }
  game: Game | null = null;
  /** Block registry lookups (used by debugging tools and browser tests). */
  readonly registry = {
    blockId: blockIdByName,
    blockName: (id: number) => getBlock(id).name,
    blockCount: () => BLOCKS.length,
    opaque: (id: number) => getBlock(id).opaque,
    /** Does any of its sides move? */
    animated: (id: number) => [0, 1, 2, 3, 4, 5].some((f) => LAYER_ANIM[FACE_TILES[id * 6 + f]] !== 0),
  };
  /** Dynamic resolution: watches how fast pictures come. */
  private pace = new Pace();
  private worked = 0;
  private toldCapped = false;
  /** How far apart pictures are and what the game itself does for each, evened out (F3). */
  private every = 16.7;
  private ownWork = 5;
  private showDebug = false;
  private lastFrame = performance.now();
  private fpsFrames = 0;
  private fpsTime = performance.now();
  fps = 0;
  private hudTimer = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, readonly storage: WorldStorage) {
    this.renderer = new Renderer(canvas);
    this.renderer.setRenderScale(this.settings.renderScale);
    if (this.settings.dynamicResolution) { this.pace.take(keptPace()); this.renderer.setPaceScale(this.pace.scale); }
    this.renderer.sight = new Sight({ empty: attackBarIcon('empty'), fill: attackBarIcon('fill'), ready: attackBarIcon('ready') });
    this.pool = new WorkerPool();
    // A page from before an update asks for files that are gone: get the new one, once.
    this.pool.onLost = () => {
      try {
        if (Date.now() - Number(sessionStorage.getItem('blockbound.reloaded') ?? 0) < 60_000) return;
        sessionStorage.setItem('blockbound.reloaded', String(Date.now()));
      } catch { return; }
      location.reload();
    };
    this.kbm = new KeyboardMouse(canvas, this.input, () => this.settings, () => this.onPointerLockLost());
    this.kbm.onChat = (command) => { if (this.game?.state !== 'playing') return false; this.openChat(undefined, command ? '/' : ''); return this.chat.open; };
    this.pad = new Gamepad(uiRoot, this.input, () => this.settings);
    this.hud = new Hud(uiRoot, (slot) => this.game?.selectSlot(slot), (slot) => {
      const g = this.game;
      if (!g || g.state !== 'playing') return;
      g.selectSlot(slot);
      g.send({ t: 'drop', all: true });
    }, () => { if (this.game?.state === 'playing') this.input.press('swapHands'); });
    this.touch = new TouchControls(uiRoot, this.input, () => this.settings);
    this.touch.holdAction = () => this.game?.interaction.holdAction() ?? 'attack';
    this.deathScreen = new DeathScreen(uiRoot, {
      respawn: () => this.game?.respawn(),
      title: () => void this.quitToTitle(),
    });
    this.sleepScreen = new SleepScreen(uiRoot, { leave: () => this.game?.leaveBed() });
    this.inventoryScreen = new InventoryScreen(uiRoot, {
      click: (slot, button, shift) => { this.ui.clicked(slot, shift, button); this.game?.send({ t: 'inventoryClick', slot, button, shift }); },
      creativeTake: (item, button, shift) => this.creativeTake(item, button, shift),
      key: (slot, to) => this.game?.send({ t: 'inventoryKey', slot, to }),
      bundle: (slot, index) => this.game?.send({ t: 'bundlePick', slot, index }),
      scroll: () => this.settings.scrollSensitivity,
      creativeKey: (item, to) => this.game?.send({ t: 'creativeSetSlot', slot: to, stack: { ...item, count: getItem(item.item)?.maxStack ?? 64 } }),
      creativeTrash: (all) => {
        const g = this.game;
        if (!g) return;
        g.send({ t: 'creativeSetCursor', stack: null });
        if (!all) return;
        const { slots, armor, offhand } = g.inventory, clear = (slot: number) => g.send({ t: 'creativeSetSlot', slot, stack: null });
        slots.forEach((s, i) => { if (s) clear(i); });
        armor?.forEach((s, i) => { if (s) clear(ARMOR_SLOT_BASE + i); });
        if (offhand) clear(OFFHAND_SLOT);
      },
      hotbar: (row, load) => this.hotbarKeys(row, load),
      hotbarKeys: () => (this.touchMode ? null : keyName(keyOf(this.settings.keys, 'saveHotbar'))),
      button: (index) => this.game?.send({ t: 'menuButton', index }),
      placeRecipe: (id, most) => this.game?.send({ t: 'placeRecipe', id, most }),
      bookPrefs: () => ({ open: this.settings.recipeBook, makeable: this.settings.recipesMakeable }),
      setBookPrefs: (p) => { this.settings.recipeBook = p.open ?? this.settings.recipeBook; this.settings.recipesMakeable = p.makeable ?? this.settings.recipesMakeable; saveSettings(this.settings); },
      rename: (name) => this.game?.send({ t: 'anvilName', name }),
      close: () => this.closeInventory(),
    });
    this.inventoryScreen.uniforms = this.renderer.uniforms;
    this.kbm.onScreen = (acts, ctrl) => this.inventoryScreen.onKeys(acts, ctrl);
    void readLayout();
    this.menus = new Menus(uiRoot, {
      singleplayer: () => void this.menus.worldList(),
      multiplayer: () => void this.onlineMenus.open(),
      pvp: () => this.pvpMenus.setupScreen(),
      minigames: () => this.mccMenus.home(),
      skins: () => this.openSkins(() => this.menus.mainMenu()),
      options: (back) => this.menus.options(back, !!this.game),
      credits: (back) => this.showCredits(true, back),
      playWorld: (meta) => this.once(() => this.startWorld(meta)),
      renameWorld: async (meta, name) => { await this.storage.saveWorld({ ...meta, name }); },
      backupWorld: async (meta) => {
        const blob = await this.storage.backup(meta.id), a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${meta.name.replace(/[^\w -]+/g, '').trim() || 'world'}.blockbound`;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
        return `Saved ${a.download} (${(blob.size / 1048576).toFixed(1)} MB) where this device keeps its downloads.`;
      },
      restoreWorld: async (file) => { await this.storage.restore(file); },
      createWorld: (name, seed, mode, difficulty, hardcore, more, cheats, bots) => this.once(() => this.createWorld(name, seed, mode, difficulty, hardcore, more, cheats, bots)),
      bots: () => { const c = this.session ? null : this.game?.crew; return c ? { hardcore: c.hardcore, names: () => c.names, add: (n) => { c.add(n); }, remove: (n) => c.remove(n), rename: (a, b) => c.rename(a, b) } : null; },
      cheats: () => (this.game && !this.session && !this.game.link ? this.game.cheats : null),
      setCheats: (on) => { if (this.game) this.game.cheats = on; },
      difficulty: () => (this.game && !this.session && !(this.game.link && (this.online.role === 'member' || this.online.rules?.mode === 'arena')) ? { value: this.game.difficulty, locked: this.game.difficultyLocked, hardcore: !!this.game.meta.hardcore } : null),
      setDifficulty: (d) => this.game?.send({ t: 'setDifficulty', difficulty: d }),
      deleteWorld: (meta) => this.storage.deleteWorld(meta.id),
      listWorlds: () => this.storage.listWorlds(),
      waypoints: () => this.waypointMenu.open(() => this.pause(true)),
      resume: () => this.resume(),
      saveAndQuit: () => void this.quitToTitle(),
      settingsChanged: (s, key) => this.onSettingsChanged(s, key),
      canClip: () => ClipRecorder.possible,
      farthest: () => this.game?.farthest ?? Infinity,
      saveClip: () => void this.saveClip(),
      gallery: (back) => void this.galleryMenu.open(back),
      playSound: (name) => { this.sound.unlock(); this.sound.play(name, { patience: 3000 }); },
      previewSound: (of) => this.preview(of),
      sliderMoved: () => { const now = performance.now(); if (now - this.previewAt > 45) { this.previewAt = now; this.ui.play('ui.slider.tick', 0.3); } },
    }, () => this.settings);
    this.subtitles = new Subtitles(uiRoot);
    this.sound.onHeard = (name, at) => this.subtitles.heard(name, at);
    this.credits = new CreditsScreen(uiRoot);
    this.spectators = new SpectatorMenu(uiRoot, { ask: () => this.game?.send({ t: 'spectate', do: 'list' }), go: (id) => this.game?.send({ t: 'spectate', do: 'go', id }), heading: () => 'Teleport to Player' });
    this.modes = new ModeSwitch(uiRoot, (m) => this.game?.send({ t: 'command', text: `gamemode ${m}` }));
    this.kbm.onDebug = (code) => this.debugKey(code);
    this.kbm.onDebugUp = () => { if (this.game) this.modes.take(this.game.mode); };
    this.matchHud = new MatchHud(uiRoot);
    this.mccHud = new MccHud(uiRoot);
    this.mccHud.onHunt = () => void this.mcc?.ask({ do: 'hunt' }).then((why) => { if (why) this.hud.toast(why); });
    this.mccHud.show.onSound = (name, volume, pitch) => this.ui.play(name, volume, pitch);
    this.mccHud.onKit = (kit) => void this.mcc?.ask({ do: 'kit', kit }).then((why) => { if (why) this.hud.toast(why); });
    this.mccMenus = new MccMenus(this.menus, {
      enter: (choice) => this.once(() => this.startMcc(choice)), back: () => this.menus.mainMenu(), play: () => this.resume(), toast: (t) => this.hud.toast(t),
    }, ownAnswers());
    this.clips = new ClipRecorder(this.renderer.canvas, () => [this.hud.root, this.matchHud.root, this.mccHud.root], () => this.sound.output);
    this.setClips();
    this.galleryMenu = new GalleryMenu(this.menus, this.gallery, {
      settings: () => this.settings, changed: (key) => this.onSettingsChanged(this.settings, key), canClip: () => ClipRecorder.possible,
      key: () => (this.touchMode ? null : keyName(keyOf(this.settings.keys, 'clip'))), inGame: () => !!this.game, volume: () => (this.settings.muted ? 0 : this.settings.volume),
    });
    this.marks = new WaypointMarks(uiRoot);
    this.waypointMenu = new WaypointMenu(this.menus, {
      list: () => this.game?.waypoints ?? [], mayGo: () => !!this.game?.mayGo, online: () => !!this.game?.link,
      here: () => { const g = this.game!; return { x: g.physics.x, y: g.physics.y, z: g.physics.z, dimension: g.world.dimension.id }; },
      send: (m) => this.game?.send(m), done: () => this.resume(),
    });
    this.pvpMenus = new PvpMenus(this.menus, {
      fight: (setup, layout) => this.once(() => this.startMatch(setup, layout)),
      train: (drill, layout) => this.once(() => this.startMatch(drillSetup(drill, this.pvpMenus.setup), layout, drill)),
      laidOut: () => this.tellLayout(),
      click: () => this.ui.click(),
    });
    this.signEditor = new SignEditor(uiRoot, (at, lines) => this.signWritten(at, lines));
    this.bookScreen = new BookScreen(uiRoot, {
      write: (slot, at, pages, total) => this.game?.send({ t: 'bookPages', slot, at, pages, total }),
      sign: (slot, title) => this.game?.send({ t: 'signBook', slot, title }),
      lectern: (what, page) => this.game?.send({ t: 'lectern', do: what, ...(page === undefined ? {} : { page }) }),
      // (What anybody may do is done; anything else is only written there, for its reader to see first what it is.)
      run: (text) => { if (LEVELS[text.slice(1).split(' ', 1)[0]] === 0) this.game?.send({ t: 'command', text }); else this.openChat(undefined, text); },
      turned: () => this.ui.play('item.book.page_turn', 0.6),
      closed: () => this.backToPlay(),
      me: () => this.game?.playerName ?? 'Player',
    });
    this.commandEditor = new CommandEditor(uiRoot, { done: (m) => { if (m) this.game?.send(m); this.backToPlay(); }, advise: (id, text) => this.game?.send({ t: 'suggest', id, text }), near: () => !this.game?.link });
    this.titles = new Titles(uiRoot);
    this.chat = new Chat(uiRoot, this.online, {
      close: () => this.chatClosed(),
      command: (text) => this.game?.send({ t: 'command', text }),
      advise: (id, text) => this.game?.send({ t: 'suggest', id, text }),
      alone: (text) => { this.chat.addRich([{ s: `<${this.game?.playerName ?? 'Player'}> ${text}` }]); if (this.game?.crew?.names.length) this.game.crew.heard(text); },
      team: (text) => {
        const g = this.game, you = this.mcc?.view?.match?.you;
        if (g && this.session?.talk) { this.chat.add({ id: 0, kind: 'team', tag: g.playerName, text, at: Date.now(), mine: true }); this.session.talk.heard(text); return; }
        if (!g || !you) return;
        if (g.link) { void this.online.say(text, 'team'); return; }
        this.chat.add({ id: 0, kind: 'team', tag: g.playerName, text, team: you.team, at: Date.now(), mine: true });
        this.mcc!.said?.(text);
      },
      company: () => !!this.game?.crew?.names.length,
    });
    this.chat.onLine = (text, chat) => { const n = this.settings.narrator; if (n === 'all' || n === (chat ? 'chat' : 'system')) narrate(text); };
    this.onlineMenus = new OnlineMenus(this.menus, this.online, {
      play: (id, password) => this.once(() => this.joinServer(id, password)),
      arenaSetup: (setup, done) => this.pvpMenus.setupScreen({ setup, done }),
      title: () => this.menus.mainMenu(),
      skins: (back) => this.openSkins(back),
      worn: () => this.wardrobe.wornSkin,
      game: () => this.pause(true),
      message: (username) => { if (this.game?.link) { this.menus.hide(); this.openChat(username); } else this.menus.message('Not Now', 'You can write to friends from here. For anyone else, join the server they are on.', 'Back', () => this.onlineMenus.lobby('friends')); },
    });
    this.skinMenus = new SkinMenus(this.menus, this.wardrobe, { back: () => this.skinsBack(), outfit: () => this.online.me?.outfit, news: () => this.netSkins.news });
    this.wardrobe.onWorn(() => this.dress());
    this.online.onEnter = () => void this.netSkins.enter();
    this.netSkins.onNews = () => this.skinMenus.told();
    this.netSkins.onTrouble = (t) => this.hud.toast(`Your skin could not be sent: ${t}`);
    faces.skin = (own) => (this.wardrobe.others || own.id === this.online.me?.outfit.own?.id ? this.netSkins.get(own) : null);
    this.inventoryScreen.look = () => ({ outfit: this.game?.link ? this.online.me?.outfit ?? null : null, skin: this.wardrobe.wornSkin, hide: this.settings.skinParts });
    this.wireOnline();
    this.setVolumes(this.settings);
    this.setHelpers(this.settings);
    // Vanilla's button click (SimpleSoundInstance.forUI: volume 0.25).
    uiRoot.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest?.<HTMLButtonElement>('button.btn, .recipe-book button, .recipe-toggle');
      if (b && !b.disabled && !b.dataset.sound) this.ui.click();
    }, true);
    if (!storage.persistent) this.menus.saveNotice = 'This browser blocks saving here: worlds last until the page is closed.';

    window.addEventListener('keydown', (e) => {
      // Without it the browser's own F11 does what it always does.
      if (e.code !== keyOf(this.settings.keys, 'fullscreen') || !canFullscreen() || (e.target as HTMLElement)?.tagName === 'INPUT' && !/^F\d/.test(e.code)) return;
      e.preventDefault();
      if (!e.repeat) this.toggleFullscreen();
    });
    window.addEventListener('resize', () => { this.renderer.resize(); this.applyUiScale(); });
    for (const e of ['keydown', 'mousemove', 'mousedown', 'wheel', 'touchstart', 'touchmove'] as const) window.addEventListener(e, () => { this.touchedAt = performance.now(); }, { passive: true, capture: true });
    window.addEventListener('pagehide', () => { void this.game?.save(); });
    // Ctrl sprints (Java default), and Ctrl+W would close the tab: ask first while a world is open.
    window.addEventListener('beforeunload', (e) => {
      if (this.game && this.game.state !== 'closed' && this.input.sprintHeldWithCtrl) { e.preventDefault(); e.returnValue = ''; }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && this.game.state === 'playing') this.pause();
      else if (document.hidden && this.game && this.game.state !== 'loading') void this.game.save();
    });
    this.applyUiScale();
    document.getElementById('rotate-hint')?.classList.toggle('enabled', this.touchMode);
    this.menus.mainMenu();
    // A link to a server: ?join=CODE
    const code = new URLSearchParams(location.search).get('join');
    if (code) { history.replaceState(null, '', location.pathname); this.onlineMenus.goal = code; void this.onlineMenus.open(); }
    requestAnimationFrame((t) => this.loop(t));
  }

  /** On the way into a world: a second click on the same button must not begin another. */
  private entering = false;
  private once(go: () => Promise<unknown>): void {
    if (this.entering) return;
    this.entering = true;
    this.enterFullscreen();
    go().catch((e) => {
      console.error(e);
      this.menus.message('Something Went Wrong', storageTrouble(e), 'Back to Title', () => this.menus.mainMenu());
    }).finally(() => { this.entering = false; });
  }

  /**
   * With the Fullscreen option on, go full screen while playing, and on touch
   * screens hold landscape. Both need the tap that opens the world (a user
   * gesture), so this runs inside the button's click; browsers that refuse
   * either (iPhone Safari has no element fullscreen) keep the page as it is,
   * and the rotate hint still covers portrait.
   */
  private enterFullscreen(): void {
    if (!this.settings.fullscreen || isFullscreen() || !document.documentElement.requestFullscreen) return;
    void setFullscreen(true).then((on) => {
      if (on && this.touchMode) return (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    }).catch(() => undefined);
  }

  /** F11 (vanilla): full screen on or off, wherever one is. */
  private toggleFullscreen(): void {
    this.settings.fullscreen = !isFullscreen();
    this.onSettingsChanged(this.settings, 'fullscreen');
    this.menus.refreshFullscreen();
  }

  get touchMode(): boolean {
    const t = this.settings.touchControls;
    return t === 'on' || (t === 'auto' && isTouchDevice());
  }

  private applyUiScale(): void {
    let scale = this.settings.guiScale;
    if (scale === 0) {
      const fit = Math.min(window.innerWidth / 320, window.innerHeight / 240);
      scale = Math.max(1, Math.min(4, Math.floor(fit * 2) / 2));
    }
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    this.renderer.setGuiScale(scale);
  }

  private setClips(): void {
    this.clips.trouble = null;
    this.clips.set(ClipRecorder.possible ? this.settings.clips : 0);
  }

  /** Where one is playing, to know a clip by. */
  private whereNow(): string { const g = this.game; return !g ? '' : g.link?.info?.server.name ?? (this.session ? 'PvP Bot' : g.meta.name); }
  private saving = false;
  /** What has just happened, as a film. */
  async saveClip(): Promise<void> {
    if (!this.settings.clips) { this.hud.toast(`Switch on Clips in Mods first, then ${keyName(keyOf(this.settings.keys, 'clip'))} saves one.`, 5000); return; }
    if (this.saving) return;
    this.saving = true;
    try {
      const c = await this.clips.clip();
      if (!c) { this.hud.toast(this.clips.trouble ?? 'Nothing is recorded yet.'); return; }
      const at = Date.now(), long = Math.round(Math.min(c.seconds, this.settings.clips)), what = long >= this.settings.clips ? `the last ${clipName(this.settings.clips).toLowerCase()}` : `${long} seconds`;
      const kept = await this.gallery.add(c.file, { where: this.whereNow(), at, seconds: c.seconds, picture: c.picture }).then(() => true, (e) => { console.warn('The gallery took no clip:', e); return false; });
      // A full disk, or a browser that keeps nothing: the clip is not lost.
      if (!kept || this.settings.clipDownload) download(new File([c.file], fileName({ name: '', at }), { type: c.file.type }));
      this.hud.toast(kept ? `Clip saved: ${what}. It is in your Gallery.` : `Clip saved: ${what}. The Gallery has no room, so it is in your downloads.`, kept ? undefined : 6000);
    } catch (e) { console.error('Saving a clip failed:', e); this.hud.toast('The clip could not be saved.'); } finally { this.saving = false; }
  }

  /** A picture of what there is to see, with all that lies over it, to the downloads (vanilla F2). */
  private snap = false;
  private screenshot(): void {
    this.snap = false;
    const from = this.renderer.canvas, c = document.createElement('canvas'), over = document.createElement('canvas');
    c.width = over.width = from.width; c.height = over.height = from.height;
    const x = c.getContext('2d', { alpha: false })!, y = over.getContext('2d')!;
    x.drawImage(from, 0, 0);
    paintHud([this.hud.root, this.matchHud.root, this.mccHud.root], y);
    x.drawImage(over, 0, 0);
    const d = new Date(), two = (n: number) => String(n).padStart(2, '0'), name = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.png`;
    c.toBlob((b) => { if (b) { download(new File([b], name, { type: 'image/png' })); this.hud.toast(`Saved screenshot as ${name}`, 3000); } }, 'image/png');
  }

  private was: GameMode | null = null;
  /** F3 and another key (vanilla KeyboardHandler.handleDebugKeys). */
  private debugKey(code: string): boolean {
    const g = this.game;
    if (!g || g.state !== 'playing') return false;
    const tell = (text: string) => this.hud.toast(`[Debug]: ${text}`, 2500), secret = g.told.reduced_debug_info, p = g.physics, copy = (text: string, what: string) => void navigator.clipboard?.writeText(text).then(() => tell(what), () => tell('Nothing could be copied'));
    const say = (on: boolean) => (on ? 'shown' : 'hidden'), dim = g.world.dimension.id.replace('blockbound:', 'minecraft:'), n = (v: number) => v.toFixed(2);
    switch (code) {
      case 'KeyA': g.redraw(); tell('Reloading all chunks'); return true;
      case 'KeyB': if (secret) return true; tell(`Hitboxes: ${say(g.shapes.hitboxes = !g.shapes.hitboxes)}`); return true;
      case 'KeyG': if (secret) return true; tell(`Chunk borders: ${say(g.shapes.chunks = !g.shapes.chunks)}`); return true;
      case 'KeyD': this.chat.clear(); return true;
      case 'KeyH': tell(`Advanced tooltips: ${say(TIPS.advanced = !TIPS.advanced)}`); return true;
      case 'KeyC': if (!secret) copy(`/execute in ${dim} run tp @s ${n(p.x)} ${n(p.y)} ${n(p.z)} ${n(((-g.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180)} ${n(-g.pitch * 180 / Math.PI)}`, 'Copied location to clipboard'); return true;
      case 'KeyI': {
        const e = g.interaction.entityTarget, t = g.interaction.target, m = e && g.mobs.positionOf(e.id);
        if (secret) return true;
        if (m) copy(`/summon minecraft:${m.type} ${n(m.x)} ${n(m.y)} ${n(m.z)}`, 'Copied entity to clipboard');
        else if (t) copy(`/setblock ${t.x} ${t.y} ${t.z} ${this.registry.blockName(g.world.getBlock(t.x, t.y, t.z)).replace('blockbound:', 'minecraft:')}`, 'Copied block to clipboard');
        return true;
      }
      case 'KeyN': { const to = g.mode === 'spectator' ? this.was ?? 'creative' : 'spectator'; if (g.mode !== 'spectator') this.was = g.mode; g.send({ t: 'command', text: `gamemode ${to}` }); return true; }
      case 'F4': this.modes.next(g.mode); return true;
      case 'KeyQ': this.hud.toast(['F3 + A = Reload chunks', 'F3 + B = Show hitboxes', 'F3 + C = Copy location as /tp command', 'F3 + D = Clear chat', 'F3 + F4 = Open game mode switcher', 'F3 + G = Show chunk boundaries', 'F3 + H = Advanced tooltips', 'F3 + I = Copy block or entity to clipboard', 'F3 + N = Cycle previous game mode <-> spectator', 'F3 + Q = Show this list'].join('\n'), 9000); return true;
      default: return false;
    }
  }
  private readonly subtitles: Subtitles;
  private readonly modes: ModeSwitch;
  private spectators!: SpectatorMenu;
  private credits!: CreditsScreen;

  private setHelpers(s: Settings): void { this.hud.toastTime = s.toastTime; this.chat.setLook(s); this.hud.setHands(s.attackIndicator, s.mainHand === 'left'); this.subtitles.on = s.subtitles; this.hud.setHelpers({ lowFire: s.lowFire, effectTimes: s.showEffectTimes, armor: s.showArmor, combat: s.showCombat }); }

  private onSettingsChanged(s: Settings, key: keyof Settings): void {
    saveSettings(s);
    if (key === 'renderScale') this.renderer.setRenderScale(s.renderScale);
    if (key === 'renderScale' || key === 'renderDistance' || key === 'dynamicResolution') { this.pace.reset(); keepPace(this.pace.kept); this.renderer.setPaceScale(1); }
    if (key === 'guiScale') this.applyUiScale();
    if (key === 'clips') this.setClips();
    if (key === 'fullscreen') void setFullscreen(s.fullscreen);
    if (key === 'attackIndicator' || key === 'mainHand' || key === 'subtitles' || key === 'lowFire' || key === 'showEffectTimes' || key === 'showArmor' || key === 'showCombat') this.setHelpers(s);
    if (key.startsWith('chat') || key === 'toastTime') this.setHelpers(s);
    if (/olume$|^muted$|^musicFrequency$/.test(key)) this.setVolumes(s);
    if (key === 'touchButtonSize') this.touch.applySize();
    if (key === 'touchControls') {
      document.getElementById('rotate-hint')?.classList.toggle('enabled', this.touchMode);
      if (this.game) {
        this.touch.enabled = this.touchMode;
        this.touch.setVisible(this.touchMode);
        this.touch.reset();
      }
    }
    this.game?.applySettings(this.prevSettings);
    this.prevSettings = { ...s };
  }

  private async createWorld(name: string, seedInput: string, mode: GameMode, difficulty: Difficulty = 'normal', hardcore = false, more: WorldChoice = { land: 0, bonusChest: false, rules: {} }, cheats = mode === 'creative', bots: string[] = []): Promise<void> {
    const debug = variantOf(more.land).kind === 'debug';
    const seed = seedFromString(seedInput);
    const now = Date.now();
    const meta: WorldMeta = {
      id: newWorldId(), name, seedText: seedInput.trim() || String(seed), seed, gameMode: debug ? 'spectator' : mode,
      dimension: 'blockbound:overworld', created: now, lastPlayed: now, playTime: 0, spawn: null, version: SAVE_VERSION, generator: CURRENT_GENERATOR + more.land, ...(more.layers ? { explored: more.layers } : {}), ...(more.bonusChest && !debug ? { bonusChest: true } : {}),
      // Hardcore (vanilla): survival, Hard and locked.
      difficulty: hardcore ? 'hard' : difficulty, ...(hardcore ? { hardcore: true, difficultyLocked: true } : {}), commands: { cheats, ...(Object.keys(more.rules).length ? { rules: more.rules as Record<string, boolean | number> } : {}) },
      ...(bots.length ? { crew: { buddies: bots.reduce<SavedCrew['buddies']>((l, n, look) => [...l, { name: tidyName(n, ['Player', ...l.map((b) => b.name)], USUAL_NAMES[look]), look }], []) } } : {}),
    };
    await this.storage.saveWorld(meta);
    await this.startWorld(meta);
  }

  /** A match against the bot, in an arena of its own: nothing of it is saved and no world is touched. */
  async startMatch(setup: MatchSetup, layout: KitLayout, drill?: Drill): Promise<void> {
    await this.startWorld(arenaMeta(setup, drill), (game) => {
      this.session = new PvpSession(game, setup, layout, drill);
      this.session.onChange = (s) => this.onMatch(s);
      this.matchHud.setVisible(true);
      if (this.session.talk) {
        this.chat.setVisible(true, true); this.touch.setChat(true);
        this.chat.setTeam({ css: '#8fdcff', quick: DUEL_QUICK });
        this.talkHint();
        this.session.onTalk = (tag, text, asks) => { const line = { id: 0, kind: 'team' as const, tag, text, at: Date.now(), bot: true as const, ...(asks ? { asks: true as const } : {}) }; this.chat.add(line); this.lineSound(line); };
      }
      this.session.start();
    });
  }

  // --- The minigames -------------------------------------------------------------------------

  /** To their lobby on this device, and into a match. */
  async startMcc(choice?: MatchChoice): Promise<void> {
    await this.startWorld(mccMeta(), (game) => {
      const s = new MccSession(game, (v) => this.onMcc(v), (t) => this.hud.toast(t), (l) => { const line = { id: 0, kind: 'team' as const, tag: l.from, text: l.text, team: l.team, bot: true as const, at: Date.now(), ...(l.asks ? { asks: true as const } : {}) }; this.chat.add(line); this.lineSound(line); });
      this.enterMcc(s);
      if (!choice) return;
      void s.ask({ do: 'play', choice }).then((why) => { if (why) this.hud.toast(why); });
    });
  }
  /** The world that is open is theirs: this is the way to them. */
  private enterMcc(port: MccPort): void {
    this.mcc = this.mccMenus.port = port;
    this.mccSeen = null;
    this.mccPad = { tag: null, since: 0, done: null };
    this.mccHud.me = this.game!.playerId;
    this.mccHud.setVisible(true);
    this.game!.hour = 6000;
  }
  /** Whoever is on a side can talk to it. */
  private mccTeam(m: MatchViewM | null | undefined): void {
    const on = m?.you?.seat && m.phase !== 'waiting' && m.phase !== 'ready' && GAMES[m.game].modes.find((o) => o.id === m.mode)!.size > 1 ? m.you.team : null;
    if (on === this.talkTeam) return;
    this.talkTeam = on;
    const alone = !this.game?.link;
    if (alone && !on && this.chat.open) this.chat.close();
    this.chat.setTeam(on ? { css: TEAMS[on].css, quick: QUICK[m!.game] } : null);
    if (on) this.talkHint();
    if (alone) { this.chat.setVisible(!!on, true); this.touch.setChat(!!on); }
  }
  private talkTeam: TeamId | null = null;
  /** Told once: how one talks to one's side, and that bots listen. */
  private talkHint(): void {
    if (this.hinted) return;
    this.hinted = true;
    this.hud.toast(`${this.touchMode ? 'Tap the speech bubble' : this.pad.active ? 'Press Right' : `Press ${keyName(keyOf(this.settings.keys, 'chat'))}`} to talk to your team. Bots listen, too.`, 5000);
  }
  private hinted = false;
  private leaveMcc(): void { this.mccTeam(null); this.hud.root.classList.remove('staged'); this.mcc = this.mccMenus.port = null; this.mccSeen = null; this.mccHud.setVisible(false); }
  /** The match whose results are still to be shown. */
  private mccSeen: MatchViewM | null = null;
  private mccPad: { tag: string | null; since: number; done: string | null } = { tag: null, since: 0, done: null };

  /** News of the minigames, a few times a second. */
  private onMcc(v: MccView): void {
    const g = this.game, m = v.match;
    if (!g) return;
    const playing = v.at !== 'lobby' && !!m, colours = new Map(playing ? m.rows.map((r) => [r.id, TEAMS[r.team].css]) : []);
    g.others.nameColour = playing ? (id) => colours.get(id) ?? '#ffffff' : null;
    g.others.outline(playing ? m.outline : undefined);
    g.ghosts = !playing || !!m.ghosts;
    this.mccTeam(playing ? m : null);
    const plan = PLANS.find((p) => p.id === (playing ? m.map : 'lobby'));
    g.hour = plan?.hour ?? 6000;
    if (!playing || !m.ring) g.ring = null;
    else if (!g.ring || g.ring.start !== m.ring.start || g.ring.x !== m.ring.x || g.ring.z !== m.ring.z) g.ring = { ...m.ring, tick: v.tick, at: performance.now() };
    g.airdrops.set((playing && m.drops) || [], v.tick, m?.key ?? '');
    g.setWalls(playing ? m.walled : undefined, m?.walls, v.tick);
    g.stage = playing && m.stage && m.phase === 'done' ? { ...m.stage, since: g.stage?.since ?? performance.now() } : null;
    this.hud.root.classList.toggle('staged', !!g.stage);
    // (Side by side on the podium: one name above the other.)
    const beside = new Map(g.stage ? (m!.results ?? []).map((r, i, all) => [r.id, all.slice(0, i).filter((o) => o.team === r.team).length % 4 * 0.3]) : []);
    g.others.nameLift = g.stage ? (id) => beside.get(id) ?? 0 : null;
    // The bags are packed anew when a round begins or ends.
    if (m && (m.phase === 'count' || m.phase === 'done') && g.state === 'inventory' && this.inventoryScreen.isOpen) this.closeInventory();
    if (m?.phase === 'done' && m.results && m.you) this.mccSeen = m;
    else if (v.at === 'lobby' && this.mccSeen && !m && (g.state === 'playing' || g.state === 'inventory')) {
      const seen = this.mccSeen;
      this.mccSeen = null;
      this.openMcc(() => this.mccMenus.result(seen, g.playerId));
    }
  }
  /** One of their screens, over the game. */
  private openMcc(show: () => void): void {
    const g = this.game;
    if (!g) return;
    if (this.chat.open) this.chat.close();
    if (g.state === 'inventory') this.closeInventory();
    g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    show();
  }
  /** Races: the best time one has had on this map, to run against. */
  private ownBest(m: MatchViewM | null | undefined): void {
    const at = m && GAMES[m.game].counts === 'time' ? `${m.key}/${m.map}` : '', show = this.mccHud.show;
    if (at === this.bestOf) return;
    this.bestOf = at; show.best = null;
    if (at) void this.mcc?.stats().then((s) => { if (this.bestOf === at) show.best = s.games[m!.game]?.best[m!.map] ?? 0; }).catch(() => undefined);
  }
  private bestOf = '';
  /** Once a frame. */
  private frameMcc(g: Game, now: number): void {
    const v = this.mcc!.view;
    if (!v) return;
    const next = this.touchMode ? 'Tap: next player' : this.pad.active ? `${this.pad.name('a')}: next player` : 'Click: next player', open = this.touchMode ? 'tap \u22EF to choose a game' : this.pad.active ? `press ${this.pad.name('y')} to choose a game` : `press ${keyName(keyOf(this.settings.keys, 'inventory'))} to choose a game`;
    this.mccHud.help = { next, open, hunt: this.touchMode || this.pad.active ? '' : keyName(keyOf(this.settings.keys, 'hunt')) };
    this.ownBest(v.match);
    this.mccHud.update(v, now);
    const m = v.match, own = m?.you, team = own?.team, won = m && own && m.phase === 'done' ? m.results?.find((r) => r.id === g.playerId)?.place === 1 : m?.call.kind === 'draw' ? null : m?.call.kind === 'won';
    if (m && v.at !== 'lobby') this.ui.fight(m.phase === 'count' ? 'countdown' : m.phase === 'play' ? 'fight' : m.phase === 'over' ? 'over' : 'done', m.left, team ? won : null); else this.ui.noFight();
    // Standing on a game's plate in the lobby opens it.
    if (v.at !== 'lobby' || m || g.state !== 'playing') return;
    const p = g.physics, pad = drawn(PLANS[0]).marks.pad.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.9 && Math.abs(q.y - p.y) < 1.5)?.tag ?? null, s = this.mccPad;
    if (pad !== s.tag) { s.tag = pad; s.since = now; s.done = null; }
    if (pad && !s.done && now - s.since > 350) { s.done = pad; this.openMcc(() => this.mccMenus.setup(pad as GameId)); }
  }

  private onMatch(s: MatchState): void {
    const g = this.game;
    // The bags are packed anew for each round.
    if (s.phase === 'countdown' && g?.state === 'inventory' && this.inventoryScreen.isOpen) this.closeInventory();
    this.resultAt = s.phase === 'done' ? performance.now() + 2200 : 0;
  }

  private showResult(): void {
    const g = this.game, m = this.session;
    if (!g || !m) return;
    this.resultAt = 0;
    if (this.chat.open) this.chat.close();
    if (g.state === 'inventory') this.closeInventory();
    // A beaten player goes on lying there; a winner's world stops.
    if (g.state !== 'dead') g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    this.touch.enabled = false;
    this.touch.setVisible(false);
    this.matchHud.setVisible(false);
    this.pvpMenus.resultScreen(m.view(), m.tally(), ARENA_NAMES[m.setup.arena], {
      rematch: () => this.rematch(),
      setup: () => void this.quitToTitle(false).then(() => this.pvpMenus.setupScreen()),
      leave: () => void this.quitToTitle(),
    });
  }

  private rematch(): void {
    const g = this.game, m = this.session;
    if (!g || !m) return;
    this.menus.hide();
    if (g.state !== 'dead') g.setState('playing');
    this.matchHud.setVisible(true);
    this.input.releaseAll();
    m.start();
    this.touch.enabled = this.touchMode;
    this.touch.setVisible(this.touchMode);
    if (!this.touchMode) void this.kbm.lock();
  }

  // --- On a server elsewhere ------------------------------------------------------------------

  /** How a line of the chat sounds as it comes in. */
  private lineSound(l: Online['lines'][number]): void {
    if (l.kind === 'join' || l.kind === 'leave') this.ui.play(`ui.server.${l.kind}`, 0.5);
    else if (l.kind === 'warn') this.ui.play('ui.error', 0.5);
    else if (!l.mine && (l.kind === 'private' || l.kind === 'party' || l.kind === 'server' || l.kind === 'team')) { const me = this.online.me?.tag.split('#')[0].toLowerCase(); this.ui.play(l.kind === 'private' || l.asks || (me && l.text.toLowerCase().includes(me)) ? 'ui.chat.mention' : 'ui.chat.message', 0.6); }
  }

  private wireOnline(): void {
    const o = this.online;
    o.onChange = () => this.onlineMenus.changed();
    o.onLine = (l) => {
      this.lineSound(l);
      if (this.game?.link) this.chat.add(l);
      else if (l.kind === 'private' && !l.mine && this.onlineMenus.talkingTo !== l.from) this.hud.toast(`${l.tag}: ${l.text.length > 60 ? `${l.text.slice(0, 60)}...` : l.text}`);
    };
    o.onInvite = (i) => {
      this.ui.play('ui.toast.in', 0.7);
      const text = i.kind === 'party' ? `${i.fromTag} invites you to a party` : `${i.fromTag} invites you to ${i.server!.name}`;
      if (this.game?.link) o.line('info', `${text}. See Friends in the game menu.`); else this.hud.toast(text);
    };
    o.onRules = (r) => { const g = this.game; if (!g?.link) return; g.setBorder(r.border); this.hud.setHardcore(this.oneLife(g)); };
    o.onCombat = (c) => { if (this.game?.link) this.hud.setCombat(c); };
    o.onWings = (until) => { const g = this.game; if (g?.link) { g.wingless = until; this.hud.setWingless(until); } };
    o.onMatch = (v) => this.matchHud.setVisible(!!v && !!this.game?.link);
    o.onMcc = (v) => { if (this.mcc?.online && this.game?.link) this.onMcc(v); };
    o.onLeft = (n) => {
      const g = this.game, id = g?.link?.info.server.id;
      if (!id) return;
      const go = ++this.trip;
      this.returning = !!n.again;
      void this.quitToTitle(false).then(() => {
        if (go !== this.trip) return;
        if (n.again) void this.comeBack(id, go, n.text); else this.menus.message('Disconnected', n.text, 'Back to Servers', () => void this.onlineMenus.open());
      });
    };
    o.onLost = (final) => {
      if (this.returning && !final) return; // under way already
      const id = this.game?.link?.info.server.id, go = ++this.trip;
      this.returning = !!id && !final;
      const over = () => { if (go === this.trip) this.menus.message('Disconnected', final ?? 'The connection to the server was lost.', 'Back to Title', () => this.menus.mainMenu()); };
      if (!id) { if (this.menus.screen?.startsWith('net-') && !['net-login', 'net-signup', 'net-forgot', 'net-offline', 'net-connecting'].includes(this.menus.screen)) over(); return; }
      void this.quitToTitle(false).then(() => { if (final) over(); else if (go === this.trip) void this.comeBack(id, go, 'Connection Lost'); });
    };
    document.addEventListener('visibilitychange', () => { this.hiddenAt = performance.now(); });
    // Browsers draw nothing for a hidden page, but its player is still out there. (They also slow its clocks down: what comes in keeps it going.)
    const behind = () => {
      if (!document.hidden || !this.game?.link) return;
      const now = performance.now(), dt = (now - this.hiddenAt) / 1000;
      if (dt < 0.25) return;
      this.hiddenAt = now;
      this.game.background(dt);
    };
    setInterval(behind, 1000);
    o.onTraffic = behind;
  }
  private hiddenAt = 0;

  /** On the way back to a server; a line that breaks meanwhile is part of it. */
  private returning = false;

  /** The line broke, or the server restarts: try until it works, or the player has enough of it. */
  private async comeBack(id: string, go: number, title: string): Promise<void> {
    const stop = () => go !== this.trip;
    const wait = (text: string) => {
      const el = this.menus.show('<h2></h2><div class="loading-text" data-testid="reconnecting"></div><button class="btn" data-action="cancel">Cancel</button>', { outside: true, id: 'net-reconnect' });
      el.querySelector('h2')!.textContent = title;
      el.querySelector('.loading-text')!.textContent = text;
      el.querySelector('[data-action=cancel]')!.addEventListener('click', () => { this.trip++; this.returning = false; void this.onlineMenus.open(); });
    };
    try {
      for (let i = 0; ; i++) {
        if (!this.online.loggedIn) {
          const back = await this.online.restore((n) => wait(n === 1 ? 'Reconnecting...' : `Reconnecting... (try ${n})`), stop);
          if (stop()) return;
          if (!back) { if (this.online.connected) this.onlineMenus.login('Please log in again.'); else this.onlineMenus.offline('The connection to the server was lost, and it could not be reached again.'); return; }
        }
        try { await this.enterServer(id, undefined, go); return; } catch (e) {
          // It is still putting itself back together, or gone again.
          if (stop()) return;
          if (!(e instanceof NetError) || !['busy', 'stopped', 'timeout', 'offline'].includes(e.code) || i >= 25) throw e;
          wait('Waiting for the server...');
          await new Promise((r) => setTimeout(r, 2000));
          if (stop()) return;
        }
      }
    } catch (e) { if (!stop()) this.menus.message('Could Not Reconnect', e instanceof Error ? e.message : String(e), 'Back to Servers', () => void this.onlineMenus.open()); } finally { if (!stop()) this.returning = false; }
  }

  /** Go and play on a server. */
  async joinServer(id: string, password?: string): Promise<void> {
    if (this.game) await this.quitToTitle(false);
    const go = ++this.trip;
    this.returning = false;
    try { await this.enterServer(id, password, go); } catch (e) {
      if (go !== this.trip) return;
      if (e instanceof NetError && e.code === 'password') { this.onlineMenus.askPassword(id, 'Join Server', password ? e.message : ''); return; }
      this.menus.message('Could Not Join', e instanceof Error ? e.message : String(e), 'Back to Servers', () => void this.onlineMenus.open());
    }
  }
  private async enterServer(id: string, password: string | undefined, go: number): Promise<void> {
    this.menus.loading('Joining the server...', 0);
    const link = await this.online.join(id, { password, view: Math.min(LIMITS.view.max, this.settings.renderDistance + 1), layout: this.pvpMenus.layout });
    if (go !== this.trip) { link.close(); this.online.leave(); return; }
    const mcc = link.info.server.rules.mode === 'mcc';
    if (mcc) link.loose = mccTouched(() => this.game!.world, () => this.online.mcc);
    const { server, mode } = link.info, now = Date.now();
    const meta: WorldMeta = {
      id: 'online', name: server.name, seedText: '', seed: 0, gameMode: mode, dimension: 'blockbound:overworld', created: now, lastPlayed: now, playTime: 0, spawn: null, version: SAVE_VERSION, generator: CURRENT_GENERATOR,
      difficulty: server.rules.difficulty,
    };
    await this.startWorld(meta, mcc ? () => { this.enterMcc(new OnlineMcc(this.online)); if (this.online.mcc) this.onMcc(this.online.mcc); } : undefined, link);
    if (this.game?.link !== link) return;
    this.chat.setVisible(true);
    this.touch.setChat(true);
    this.chat.fill(this.online.lines);
    this.matchHud.setVisible(!!this.online.match);
  }

  private openChat(to?: string, text = ''): void {
    const g = this.game;
    if (!g || ((this.session || (this.mcc && !g.link)) && (!this.chat.teamed || text === '/')) || (g.state !== 'playing' && g.state !== 'paused')) return;
    g.setState('inventory'); // the player stands still, and the world goes on
    this.kbm.unlock();
    this.touch.reset();
    this.chat.show(to, text);
  }
  private chatClosed(): void {
    const g = this.game;
    if (!g || g.state !== 'inventory') return;
    g.setState('playing');
    if (!this.touchMode) void this.kbm.lock();
  }

  /** How the fight on an arena server stands, as the match display shows it: the player on the left, if they are in it. */
  private showMatch(v: ArenaView, now: number): void {
    const me = this.game!.playerId, mine = v.b.id === me, you = mine ? v.b : v.a, other = mine ? v.a : v.b, watching = you.id !== me;
    this.ui.fight(v.phase, v.ticks, watching || !v.winner ? null : v.winner === me);
    this.matchHud.update({ state: { phase: v.phase, round: v.round, ticks: v.ticks, winner: v.winner, message: v.message, score: {} }, rounds: v.rounds, you, bot: other }, now, you.id, watching);
  }

  /** `ready` runs once a world is loaded, before the player gets hold of it. `link`: the world is on a server elsewhere. */
  async startWorld(meta: WorldMeta, ready?: (game: Game) => void, link: RemoteLink | null = null): Promise<void> {
    if (this.game) await this.quitToTitle(false);
    this.menus.loading(link ? 'Joining the server...' : 'Loading world...', 0);
    try {
      // (An arena is made for one match and never stored.)
      const storage = ready || link ? null : this.storage;
      const savedKeys = await storage?.listChunkKeys(meta.id) ?? new Set<string>();
      // A world from before there were structures gets them where nobody has been; that is settled once, before anything is made.
      if (storage && meta.explored === undefined) {
        const mine = `${meta.id}/`, chunks = [...savedKeys].filter((k) => k.startsWith(mine)).map((k) => k.slice(mine.length).split(',').map(Number)).filter((c): c is [number, number] => c.length === 2 && c.every(Number.isInteger));
        const player = await storage.loadPlayer(meta.id), explored = exploredBy(meta, chunks, player && (player.dimension ?? meta.dimension) === meta.dimension ? player : null);
        if (explored !== undefined) { meta.explored = explored; await storage.saveWorld(meta); }
      }
      const game = new Game(meta, this.renderer, this.pool, storage, () => this.settings, this.input, {
        onInventory: (snap) => {
          this.ui.inventory(snap);
          this.hud.setInventory(snap, true);
          this.inventoryScreen.update(snap);
        },
        onHotbar: () => this.ui.hotbar(),
        onCredits: () => this.showCredits(true),
        onHotbarKeys: (slot, load) => this.hotbarKeys(slot, load),
        spectator: {
          key: (slot) => { if (!this.mcc) this.spectators.press(slot); },
          scroll: (by) => { const on = this.spectators.open; if (on) this.spectators.scroll(by); return on; },
          take: () => { if (this.mcc) return; if (this.spectators.open) this.spectators.take(); else this.spectators.show(); },
          players: (list) => this.spectators.receive(list),
        },
        onFlyingChanged: (f) => this.touch.setFlying(f),
        onAttackStrength: (f, ready) => this.hud.setAttackStrength(f, ready),
        onScope: (on) => this.hud.setScope(on),
        toast: (m) => this.hud.toast(m),
        onStats: (st) => this.hud.setStats(st, !mortal(this.game?.mode ?? meta.gameMode)),
        onGameMode: () => this.applyGameMode(),
        onWords: (m) => this.onWords(m),
        onHurt: () => this.hud.hurtFlash(),
        onMenu: (menu) => this.onMenu(menu),
        onWaypoints: () => { this.marks.set(this.game?.waypointsHere() ?? []); this.waypointMenu.changed(); },
        onDeath: (message, score) => this.onDeath(message, score),
        onRespawn: () => this.onRespawn(),
        onSleep: (sleeping) => this.onSleep(sleeping),
        onEditSign: (at) => this.onEditSign(at),
        onBook: (m) => this.onBook(m),
        onCommandBlock: (c) => this.onCommandBlock(c),
        onTravel: (to) => this.onTravel(to),
        onBosses: (bars) => this.hud.setBosses(bars),
        onTotem: () => this.hud.showTotem(),
      }, savedKeys, this.sound, link);
      this.game = game;
      this.inventoryScreen.mapPicture = (id) => game.maps.picture(id);
      game.maps.changed = () => { if (this.game === game) this.inventoryScreen.mapsChanged(); };
      this.dress();
      await game.load((text, p) => this.menus.loading(text, p));
      if (this.game !== game) return;
      this.menus.hide();
      this.ui.play(link ? 'ui.server.join' : 'ui.world.enter', 0.6);
      ready?.(game);
      if (link && !this.wardrobe.others) this.hud.toast("You see everyone in the default look: Others' Skins is off. Switch it on under Skins.", 7000);
      this.hud.invalidate();
      this.hud.setInventory(game.inventory, false);
      // (The chat of a server is opened by `enterServer`, with what was said before.)
      if (!link && !this.session && !this.mcc) { game.onSay = (line) => this.chat.addRich(line); this.chat.setVisible(true, true); this.touch.setChat(true); }
      if (link) game.setBorder(this.online.rules?.border);
      this.hud.setHardcore(this.oneLife(game));
      this.hud.setCombat(link ? this.online.combat : null);
      game.wingless = link ? this.online.wingless : 0;
      this.hud.setWingless(game.wingless);
      let told = 0;
      game.onWingless = (s) => { const now = performance.now(); if (now - told > 3000) { told = now; this.hud.toast(`No elytra in combat: ${Math.ceil(s)} s left.`); } };
      this.hud.setBosses(game.bosses.values());
      this.applyGameMode();
      this.hud.setVisible(true);
      this.input.releaseAll();
      this.kbm.enabled = true;
      const dead = game.state === 'dead';
      this.touch.enabled = this.touchMode && !dead;
      this.touch.setVisible(this.touchMode && !dead);
      this.touch.reset();
      if (dead) this.deathScreen.show('Player died', this.oneLife(game), game.score);
      else if (!this.touchMode) void this.kbm.lock();
      this.lastFrame = performance.now();
    } catch (e) {
      console.error(e);
      const g = this.game;
      this.game = null;
      if (g) await g.close().catch(() => undefined);
      if (link) { if (this.online.connected) { this.online.leave(); this.menus.message('Could Not Join', String(e instanceof Error ? e.message : e), 'Back to Servers', () => void this.onlineMenus.open()); } return; }
      this.menus.message('Failed to load world', String(e instanceof Error ? e.message : e), 'Back to title', () => this.menus.mainMenu());
    }
  }

  /** The game says something in the chat or over the world. */
  private onWords(m: Words): void {
    if (m.t === 'line') this.chat.addRich(m.text, m.tone);
    else if (m.t === 'suggestions') { this.chat.advise(m); this.commandEditor.advise(m); }
    else if (m.t === 'sidebar') this.titles.setSidebar(m.view);
    else this.titles.take(m, performance.now());
  }

  /** HUD and touch controls for the player's game mode (spectators see only the world). */
  private applyGameMode(): void {
    const g = this.game;
    if (!g) return;
    const labels: Record<GameMode, string> = { survival: '', creative: 'Creative Mode', adventure: 'Adventure Mode', spectator: 'Spectator Mode' };
    this.hud.setModeLabel(labels[g.mode]);
    this.hud.setSpectator(g.mode === 'spectator');
    if (g.mode !== 'spectator') this.spectators.hide();
    this.hud.setStats(g.stats, !mortal(g.mode));
    this.touch.setSpectator(g.mode === 'spectator', !this.mcc);
  }

  /** `again`: back from a screen of the menu. */
  pause(again = false): void {
    const g = this.game;
    if (!g || (g.state !== 'playing' && !again)) return;
    g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    if (g.link) {
      const { invites, friends } = this.online.social;
      this.menus.pauseOnline(g.link.info.server.name, invites.length + friends.filter((f) => f.status === 'asks').length, {
        ...(this.online.rules?.arena || this.mcc ? {} : { waypoints: () => this.waypointMenu.open(() => this.pause(true)) }), players: () => this.onlineMenus.players(), friends: () => this.onlineMenus.friends(), server: () => this.onlineMenus.thisServer(g.link!.info),
        ...(this.online.rules?.arena ? { kit: () => this.serverKit() } : {}),
        ...(this.mcc ? { mcc: { games: () => this.mccMenus.home(), stats: () => void this.mccMenus.stats(), ...(this.mcc.view && this.mcc.view.at !== 'lobby' ? { lobby: () => { this.mccSeen = null; void this.mcc?.ask({ do: 'leave' }).then((why) => { if (why) this.hud.toast(why); this.resume(); }); } } : {}) } } : {}),
        leave: () => {
          const go = () => { this.trip++; void this.quitToTitle(false).then(() => void this.onlineMenus.open()); }, c = this.online.combat;
          if (c && c.until > performance.now() && mortal(g.mode)) this.menus.combatWarning(c, this.online.rules?.mode === 'lifesteal', go, () => this.resume()); else go();
        },
      });
      return;
    }
    if (this.mcc) {
      const at = this.mcc.view?.at ?? 'lobby', back = () => this.pause(true);
      this.menus.pause(g.meta.name, {
        mcc: { first: 'Games...', second: 'Statistics...' }, what: at === 'match' ? 'Match' : at === 'watching' ? 'Match' : 'Minigames',
        restart: () => this.mccMenus.home(), setup: () => void this.mccMenus.stats(),
        leave: () => { if (at === 'lobby') void this.quitToTitle(false).then(() => this.mccMenus.home()); else { this.mccSeen = null; void this.mcc?.ask({ do: 'leave' }).then((why) => { if (why) { this.hud.toast(why); back(); } else this.resume(); }); } },
      });
      return;
    }
    const training = !!this.session?.drill;
    this.menus.pause(g.meta.name, this.session ? {
      restart: () => this.rematch(),
      setup: () => void this.quitToTitle(false).then(() => (training ? this.pvpMenus.trainScreen(this.pvpMenus.drill.kind) : this.pvpMenus.setupScreen())),
      ...(training ? { what: 'Training' } : {}),
      leave: () => void this.quitToTitle(),
    } : undefined);
    void g.save().catch((e) => { console.error('Save failed', e); this.hud.toast(`Could not save: ${storageTrouble(e)}`); });
  }

  /** The list of waypoints, at a key. (A fight has none.) */
  private openWaypoints(): void {
    const g = this.game;
    if (!g || this.session || this.mcc || (g.link && this.online.rules?.arena)) return;
    g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    this.waypointMenu.open(() => this.resume());
  }

  /** The kit of the arena server one is on: everyone lays it out for themselves, and its owner and administrators say what is in it. */
  private serverKit(): void {
    const g = this.game, setup = this.online.rules?.arena;
    if (!g?.link || !setup) return;
    const back = () => this.pause(true), kit = () => this.serverKit();
    this.pvpMenus.kitScreen({
      setup, done: back, live: true,
      change: this.online.role === 'member' ? undefined : () => this.pvpMenus.setupScreen({
        setup, back: kit,
        done: (arena) => {
          if (JSON.stringify(arena) === JSON.stringify(cleanSetup(setup))) { kit(); return; }
          // The arena starts anew with it, and everyone comes back by themselves.
          this.menus.loading('Changing the kit...', 0);
          this.online.ask('editServer', { id: g.link!.info.server.id, rules: { ...this.online.rules, arena } }, 40_000).catch((e) => {
            if (this.game === g) this.menus.message('Could Not Change the Kit', e instanceof Error ? e.message : String(e), 'Back', back);
          });
        },
      }),
    });
  }
  private layoutTimer = 0;
  /** The server gives the kit out: it hears how it is to be laid out, once the hand rests. */
  private tellLayout(): void {
    clearTimeout(this.layoutTimer);
    if (!this.game?.link || !this.online.rules?.arena) return;
    const link = this.game.link;
    this.layoutTimer = window.setTimeout(() => {
      if (this.game?.link !== link) return;
      this.online.ask('kit', { layout: this.pvpMenus.layout }).catch((e) => this.hud.toast(e instanceof Error ? e.message : String(e)));
    }, 250);
  }

  resume(): void {
    const g = this.game;
    if (!g) return;
    this.menus.hide();
    g.setState('playing');
    if (!this.touchMode) void this.kbm.lock();
    // (In some browsers Esc leaves full screen as well as the game.)
    this.enterFullscreen();
  }

  private onPointerLockLost(): void {
    if (this.game?.state === 'playing' && !this.touchMode && !this.deathScreen.visible) this.pause();
  }

  /** The words after the dragon and who made the game; a world of one's own waits meanwhile. */
  private showCredits(talk: boolean, back?: () => void): void {
    const g = this.game;
    if (talk && g) { this.closeInventory(); g.setState('paused'); this.kbm.unlock(); }
    this.sound.unlock();
    this.credits.show(g?.playerName ?? this.online.me?.username ?? 'Player', talk, () => {
      if (back) { back(); return; }
      g?.send({ t: 'creditsRead' });
      if (this.game === g && g) this.resume();
    });
  }

  /** Keep the hotbar there is, or bring a kept one back (vanilla CreativeModeInventoryScreen.handleHotbarLoadOrSave). */
  private hotbarKeys(row: number, load: boolean): void {
    const g = this.game;
    if (!g || g.mode !== 'creative') return;
    if (load) readHotbars()[row].forEach((stack, slot) => g.send({ t: 'creativeSetSlot', slot, stack }));
    else { saveHotbar(row, g.inventory.slots.slice(0, 9)); this.inventoryScreen.redrawPage(); }
    const with_ = (id: 'loadHotbar' | 'saveHotbar') => `${keyName(keyOf(this.settings.keys, id))} + ${row + 1}`;
    this.hud.toast(load ? `Hotbar ${row + 1} is back` : this.touchMode ? `Saved as hotbar ${row + 1}` : `Saved as hotbar ${row + 1} (${with_('loadHotbar')} brings it back)`);
  }

  openInventory(): void {
    const g = this.game;
    if (!g || g.state !== 'playing') return;
    // Spectators have no inventory to open: where they could go instead.
    if (g.spectating) { if (!this.mcc) { if (this.spectators.open) this.spectators.hide(); else this.spectators.show(); } return; }
    if (this.mcc && this.mcc.view?.at === 'lobby') { this.openMcc(() => this.mccMenus.home()); return; }
    // The server answers with the 2x2 crafting menu (synchronously in singleplayer).
    g.send({ t: 'openInventory' });
    this.showInventory();
  }

  private showInventory(): void {
    const g = this.game;
    if (!g) return;
    g.setState('inventory');
    this.kbm.unlock();
    this.touch.reset();
    this.inventoryScreen.mountLook = (id) => g.mobs.lookOf(id);
    this.inventoryScreen.open(g.mode, g.inventory, g.menu);
    this.ui.menuChanged(g.menu);
    this.ui.opened(g.menu);
  }

  /** The server opened, updated or closed a menu (crafting table, furnace, 2x2 grid). */
  private onMenu(menu: MenuSnapshot | null): void {
    const g = this.game;
    if (!g) return;
    if (!menu) {
      // Closed by the server (block broken, walked away).
      if (g.state === 'inventory' && !this.chat.open && !this.signEditor.open && !this.bookScreen.open && !this.commandEditor.open) { this.ui.closed(); this.inventoryScreen.close(); g.setState('playing'); if (!this.touchMode) void this.kbm.lock(); }
      return;
    }
    if (g.state === 'playing' && menu.kind !== 'inventory') this.showInventory();
    else { this.inventoryScreen.setMenu(menu); this.ui.menuChanged(menu); }
  }

  private onDeath(message: string, score: number): void {
    const g = this.game;
    if (!g) return;
    this.chat.close();
    this.signEditor.hide();
    this.bookScreen.hide();
    this.commandEditor.hide();
    if (g.state === 'inventory') this.inventoryScreen.close();
    if (g.state === 'paused') this.menus.hide();
    g.setState('dead');
    // Between rounds there is nothing to choose: the next one begins by itself.
    if (this.session || (g.link && this.online.rules?.mode === 'arena')) { this.touch.reset(); return; }
    // (The rule immediate_respawn: there is no screen for it.)
    if (g.told.immediate_respawn) { this.touch.reset(); g.respawn(); return; }
    this.kbm.unlock();
    this.touch.reset();
    this.touch.enabled = false;
    this.touch.setVisible(false);
    this.deathScreen.show(message, this.oneLife(g), score);
  }

  /** Is this a world of one life: a hardcore world, or a server in that mode? */
  private oneLife(g: Game): boolean { return !!g.meta.hardcore || (!!g.link && this.online.rules?.mode === 'hardcore'); }

  private onRespawn(): void {
    const g = this.game;
    if (!g) return;
    this.deathScreen.hide();
    g.setState('playing');
    this.touch.enabled = this.touchMode;
    this.touch.setVisible(this.touchMode);
    if (!this.touchMode) void this.kbm.lock();
  }

  /** Between two dimensions: a veil over the world until the other one is there. */
  private onTravel(to: DimensionType | null): void {
    const g = this.game;
    if (!g) return;
    if (to) {
      if (this.inventoryScreen.isOpen) this.closeInventory();
      this.input.releaseAll();
      this.touch.reset();
    }
    this.hud.setTravel(to ? (to.starless ? 'Entering the End...' : to.natural ? `Entering the ${to.name}...` : `Entering ${to.name}...`) : null, to?.starless ? 'end' : to && !to.natural ? 'nether' : 'overworld');
  }

  /** The server hands over the pen: the world goes on behind the board (vanilla SignEditScreen). */
  private onEditSign(at: { x: number; y: number; z: number; block: string; lines: string[] }): void {
    const g = this.game;
    if (!g || g.state !== 'playing') { g?.send({ t: 'signText', x: at.x, y: at.y, z: at.z, lines: at.lines }); return; }
    g.setState('inventory');
    this.kbm.unlock();
    this.touch.reset();
    this.signEditor.show(at, at.block, at.lines);
  }
  private signWritten(at: { x: number; y: number; z: number }, lines: string[]): void {
    const g = this.game;
    if (!g) return;
    g.send({ t: 'signText', x: at.x, y: at.y, z: at.z, lines });
    this.backToPlay();
  }
  private onBook(m: Extract<ServerMessage, { t: 'openBook' | 'editBook' | 'bookPage' | 'closeBook' }>): void {
    const g = this.game, b = this.bookScreen;
    if (!g) return;
    if (m.t === 'bookPage') { if (b.desk) b.turnTo(m.page); return; }
    if (m.t === 'closeBook') { if (b.desk) { b.hide(); this.backToPlay(); } return; }
    if (g.state !== 'playing') { if (m.t === 'openBook' && m.at) g.send({ t: 'lectern', do: 'close' }); return; }
    g.setState('inventory');
    this.kbm.unlock();
    this.touch.reset();
    if (m.t === 'editBook') b.write(m.slot, m.pages); else b.read(m.pages, m.at && { page: m.page ?? 0, take: !!m.take });
  }
  /** Something to write on is put away. */
  private backToPlay(): void {
    const g = this.game;
    if (g?.state !== 'inventory') return;
    g.setState('playing');
    if (!this.touchMode) void this.kbm.lock();
  }
  /** A command block shows what it is told to do. */
  private onCommandBlock(c: CommandCellView): void {
    const g = this.game;
    if (!g || g.state !== 'playing') return;
    g.setState('inventory');
    this.kbm.unlock();
    this.touch.reset();
    this.commandEditor.show(c);
  }

  /** Lying down shows the "Leave Bed" screen and frees the mouse; getting up returns to play. */
  private onSleep(sleeping: boolean): void {
    const g = this.game;
    if (!g) return;
    if (sleeping) {
      if (g.state === 'inventory') this.inventoryScreen.close();
      if (g.state === 'paused') this.menus.hide();
      g.setState('sleeping');
      this.kbm.unlock();
      this.touch.reset();
      this.touch.setVisible(false);
      this.sleepScreen.show();
      return;
    }
    this.sleepScreen.hide();
    if (g.state !== 'sleeping') return;
    g.setState('playing');
    this.touch.setVisible(this.touchMode);
    if (!this.touchMode) void this.kbm.lock();
  }

  closeInventory(): void {
    const g = this.game;
    if (!g || g.state !== 'inventory') return;
    this.ui.closed();
    this.inventoryScreen.close();
    g.setState('playing');
    g.send({ t: 'closeInventory' });
    if (!this.touchMode) void this.kbm.lock();
  }

  private creativeTake(s: ItemStack, button: 0 | 1, shift: boolean): void {
    const g = this.game;
    if (!g) return;
    const max = getItem(s.item)?.maxStack ?? 64;
    if (g.inventory.cursor) {
      g.send({ t: 'creativeSetCursor', stack: null });
    } else if (shift) {
      let slot = g.inventory.slots.findIndex((s, i) => i < 9 && !s);
      if (slot < 0) slot = g.inventory.selected;
      g.send({ t: 'creativeSetSlot', slot, stack: { ...s, count: max } });
    } else {
      g.send({ t: 'creativeSetCursor', stack: { ...s, count: button === 1 ? 1 : max } });
    }
  }

  async quitToTitle(showMenu = true): Promise<void> {
    const g = this.game;
    if (!g) return;
    this.menus.loading(g.link ? 'Leaving the server...' : this.session ? 'Leaving the arena...' : this.mcc ? 'Leaving the minigames...' : 'Saving world...', 1);
    this.chat.setTeam(null);
    this.chat.setVisible(false);
    this.touch.setChat(false);
    this.titles.clear();
    this.session = null;
    this.leaveMcc();
    this.ui.noFight();
    this.resultAt = 0;
    this.matchHud.setVisible(false);
    this.kbm.enabled = false;
    this.touch.enabled = false;
    this.kbm.unlock();
    this.inventoryScreen.close();
    this.deathScreen.hide();
    this.sleepScreen.hide();
    this.sleepScreen.setDarkness(0);
    this.signEditor.hide();
    this.bookScreen.hide();
    this.commandEditor.hide();
    this.hud.setVisible(false);
    this.touch.setVisible(false);
    let lost: unknown = null;
    try {
      await g.close();
    } catch (e) {
      console.error('Failed to save on exit', e);
      lost = e;
    }
    if (g.link) { this.online.leave(); this.ui.play('ui.server.leave', 0.6); }
    this.game = null;
    if (showMenu && lost) this.menus.message('World Not Saved', storageTrouble(lost), 'Back to Title', () => this.menus.mainMenu());
    else if (showMenu) this.menus.mainMenu();
  }

  /** Since when one sits in a boat (0: one does not). */
  private readonly pad: Gamepad;
  private boarded = 0;
  private sitsOn: number | null = null;
  private craft: 'boat' | 'submarine' | null = null;
  /** How a boat is steered, in the words of whatever one plays with. */
  private boatHelp(b: { type: CraftType; helm: boolean }): string {
    const k = (id: BindId) => keyName(keyOf(this.settings.keys, id)), hold = CRAFTS[b.type].hold > 0;
    if (this.touchMode) return b.helm ? `Arrows: drive and steer. ${b.type === 'submarine' ? '\u25B3 up, \u25BD down. ' : ''}\u2715: get out.${hold ? ' \u22EF: cargo.' : ''}` : `\u2715: get out.${hold ? ' \u22EF: cargo.' : ''}`;
    if (this.pad.active) {
      const n = (b: 'a' | 'b' | 'x' | 'y') => this.pad.name(b), out = `${n('b')}: get out.${hold ? ` ${n('y')}: cargo.` : ''}`;
      return b.helm ? `Left stick: drive and steer. ${b.type === 'submarine' ? `${n('a')}: up. ${n('x')}: down. ` : ''}${out}` : out;
    }
    const out = `${k('sneak')}: get out.${hold ? ` ${k('inventory')}: cargo.` : ''}`;
    if (!b.helm) return out;
    return `${k('forward')}/${k('back')}: ahead and astern. ${k('left')}/${k('right')}: steer. ${b.type === 'submarine' ? `${k('jump')}: up. ${k('flyDown')}: down. ` : ''}${out}`;
  }

  /** When something was last touched, and when the next picture is due, if there are to be fewer than the screen shows. */
  private touchedAt = performance.now();
  private nextAt = 0;
  /** Pictures a second at most; fewer once nobody has touched anything for a minute, and fewer still after ten (vanilla FramerateLimitTracker). */
  private most(now: number): number {
    const { maxFps, idleFps } = this.settings, away = idleFps && this.game?.state === 'playing' ? now - this.touchedAt : 0;
    return Math.min(maxFps, away > 600_000 ? 10 : away > 60_000 ? 30 : MOST_FPS);
  }
  private tooSoon(now: number): boolean {
    if (this.pad.active) this.touchedAt = now;
    const most = this.most(now), every = 1000 / most;
    if (most >= MOST_FPS) return false;
    if (now < this.nextAt - 1) return true;
    this.nextAt = now - this.nextAt > every ? now + every : this.nextAt + every;
    return false;
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    if (this.tooSoon(now)) return;
    const interval = now - this.lastFrame, dt = Math.min(0.25, interval / 1000);
    this.lastFrame = now;
    this.fpsFrames++;
    if (now - this.fpsTime >= 1000) {
      this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsTime));
      this.fpsFrames = 0;
      this.fpsTime = now;
    }
    const g = this.game, began = performance.now();
    this.pad.update(dt, { playing: g?.state === 'playing', craft: g ? this.craft : null });
    if (this.settings.dynamicResolution && this.most(now) > 60 && g?.state === 'playing' && !document.hidden) {
      if (this.pace.frame(interval, this.worked - this.renderer.drawn)) { this.renderer.setPaceScale(this.pace.scale); keepPace(this.pace.kept); }
      if (this.pace.capped && !this.toldCapped) { this.toldCapped = true; this.hud.toast('Your browser allows only 30 pictures a second. Turn off Low Power Mode, or plug in, for more.', 9000); }
    }
    this.music.setMood(!g ? 'menu' : g.state === 'loading' || g.state === 'closed' || g.travelling ? null : g.world.dimension.natural ? 'overworld' : !g.world.dimension.starless ? 'nether' : g.bosses.has('dragon') ? 'dragon' : 'end');
    this.music.record(g && g.state !== 'loading' && g.state !== 'closed' ? g.record() : null, !!g && g.state === 'paused' && !g.link);
    this.music.update(dt);
    if (!g || g.state === 'loading' || g.state === 'closed') return;
    this.subtitles.update(g.physics.x, g.physics.y + 1.6, g.physics.z, g.yaw);
    if (this.input.consume('screenshot')) this.snap = true;
    if (this.input.consume('debug')) this.showDebug = !this.showDebug;
    if (this.input.consume('perspective')) { this.settings.view = VIEWS[(VIEWS.indexOf(this.settings.view) + 1) % VIEWS.length]; this.onSettingsChanged(this.settings, 'view'); }
    if (this.input.consume('hideHud')) g.bare = this.hud.root.classList.toggle('bare');
    this.hud.root.classList.toggle('outside', g.outside);
    if (g.state === 'playing') {
      if (this.input.consume('pause')) this.pause();
      else if (this.input.consume('inventory')) this.openInventory();
      else if (this.input.consume('chat')) this.openChat();
      else if (this.input.consume('command')) this.openChat(undefined, '/');
      else if (this.input.consume('waypoints')) this.openWaypoints();
    } else if (this.signEditor.open) {
      if (this.input.consume('pause')) this.signEditor.finish();
      else if (g && Math.hypot(g.physics.x - this.signEditor.where!.x - 0.5, g.physics.z - this.signEditor.where!.z - 0.5) > 8) this.signEditor.finish();
    } else if (this.bookScreen.open) {
      if (this.input.consume('pause')) this.bookScreen.finish();
    } else if (this.commandEditor.open) {
      const at = this.commandEditor.where!;
      if (this.input.consume('pause') || Math.hypot(g.physics.x - at.x - 0.5, g.physics.z - at.z - 0.5) > 8) this.commandEditor.finish(false);
    } else if (this.chat.open) {
      if (this.input.consume('pause')) this.chat.close();
    } else if (g.state === 'inventory') {
      if (this.input.consume('inventory') || this.input.consume('pause')) this.closeInventory();
    } else if (g.state === 'paused') {
      if (this.input.consume('pause') && this.menus.visible && this.menus.screen !== 'pvp-result') this.resume();
      else if (this.input.consume('waypoints') && this.menus.screen === 'waypoints') this.resume();
    } else if (g.state === 'sleeping') {
      // Escape closes the in-bed screen, which gets you up (vanilla InBedChatScreen.onClose).
      if (this.input.consume('pause')) g.leaveBed();
    }
    if (this.mcc && g.state === 'playing' && g.spectating && this.mcc.view?.match) {
      const next = this.input.consume('attack') || this.input.consume('tap'), back = this.input.consume('use');
      if (next || back) void this.mcc.ask({ do: 'next', back });
    }
    this.spectators.frame();
    this.renderer.sight!.look.shown = g.state === 'playing' && this.hud.sighted && !this.chat.open && !this.signEditor.open && !this.bookScreen.open && !this.commandEditor.open;
    this.renderer.sight!.look.bar = this.hud.attackBar;
    g.frame(dt);
    if (this.snap) this.screenshot();
    if (g.state === 'playing' || (g.link && g.state !== 'dead')) this.clips.frame();
    if (this.input.consume('hunt') && g.state === 'playing' && this.mcc?.view?.match?.hunt) this.mccHud.onHunt();
    if (this.input.consume('clip')) void this.saveClip();
    if (this.session) {
      const v = this.session.view();
      this.matchHud.update(v, now);
      this.ui.fight(v.state.phase, v.state.ticks, v.state.winner ? v.state.winner === g.playerId : null);
      if (this.resultAt && now >= this.resultAt) this.showResult();
    }
    if (this.mcc) this.frameMcc(g, now);
    if (g.link) {
      if (this.online.match) this.showMatch(this.online.match, now); else this.ui.noFight();
      this.chat.showList(this.input.list && g.state === 'playing');
      this.hud.setLag(g.link.silence > 3 ? 'The server is not answering...' : null);
    }
    this.sleepScreen.setDarkness(g.sleepOverlay());
    this.hud.setPortal(g.portalView);
    this.hud.queasy(g.nausea * (1 - this.settings.distortion));
    this.marks.frame(this.renderer.camera, innerWidth, innerHeight, this.settings.waypoints !== 'off' && (g.state === 'playing' || g.state === 'inventory') && !g.travelling);
    this.hud.update(now);
    this.titles.frame(now);
    if (this.game) { this.hud.setEffects(this.game.effects.all, this.inventoryScreen.listsEffects); this.inventoryScreen.setEffects(this.game.effects.all); }
    this.hud.setMount(this.game?.mountHud() ?? null);
    const boat = g.craftHud();
    if (!boat) this.boarded = 0; else if (!this.boarded) this.boarded = now;
    this.hud.setCraft(boat && { ...boat, name: getItem(craftItem(boat.type))!.displayName }, boat && now - this.boarded < 12000 ? this.boatHelp(boat) : '');
    this.craft = boat ? (boat.type === 'submarine' && boat.helm ? 'submarine' : 'boat') : g.boating ? 'boat' : null;
    // vanilla mount.onboard, which every mount tells.
    const on = g.mount?.id ?? null;
    if (on !== this.sitsOn) { this.sitsOn = on; if (on !== null && !boat) this.hud.toast(this.touchMode ? 'Tap the middle of the arrows to get off' : `Press ${this.pad.active ? this.pad.name('b') : keyName(keyOf(this.settings.keys, 'sneak'))} to get off`, 3000); }
    this.touch.setCraft(this.craft);
    this.hud.setCooldowns(g.cooling());
    this.hud.setDrawn(g.interaction.usingHand, g.drawnLook());
    this.hud.setTouch(this.touchMode);
    if (this.touchMode) {
      // What the use button would hold up: a shield, a bow, something to eat or to throw; else whatever the other hand has.
      const hand = g.interaction.holdingHand(), inv = g.inventory, held = hand === 'main' ? inv.slots[inv.selected] : inv.offhand;
      this.touch.setUseItem(held && g.state === 'playing' ? itemIcon(held.item, loadedLook(held.loaded)) : null);
    }
    // Not in a match: there is nowhere to go back to.
    this.hud.setCoords(this.settings.showCoords && !g.told.reduced_debug_info && !this.showDebug && !isGround(g.world.dimension.id) ? g.physics : null);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.25;
      this.hud.setDebug(this.showDebug ? [...g.debugLines(this.fps), `Frame: every ${this.every.toFixed(1)} ms, the game's own work ${this.ownWork.toFixed(1)} ms  Picture ${this.renderer.picture}`, `Graphics card: ${this.renderer.card}`] : null);
      this.hud.setFps(this.settings.showFps && !this.showDebug ? `${this.fps} fps` : null);
    }
    this.hud.setClickToPlay(!this.touchMode && !this.pad.active && g.state === 'playing' && !this.kbm.locked);
    this.worked = performance.now() - began;
    this.every += (interval - this.every) * 0.05;
    this.ownWork += (this.worked - this.ownWork) * 0.05;
  }
}
