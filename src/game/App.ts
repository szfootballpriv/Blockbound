import type { ItemStack } from '../inventory/Inventory';
import { Renderer } from '../engine/Renderer';
import { WorkerPool } from '../world/WorkerPool';
import { WorldStorage, newWorldId, SAVE_VERSION, type WorldMeta } from '../save/WorldStorage';
import { InputState } from '../input/InputState';
import { KeyboardMouse } from '../input/KeyboardMouse';
import { TouchControls } from '../input/TouchControls';
import { Hud } from '../ui/Hud';
import { InventoryScreen } from '../ui/InventoryScreen';
import { DeathScreen } from '../ui/DeathScreen';
import { SleepScreen } from '../ui/SleepScreen';
import { NameTagScreen } from '../ui/NameTagScreen';
import { Menus } from '../ui/Menus';
import { Game } from './Game';
import { SoundEngine } from '../audio/SoundEngine';
import { isTouchDevice, loadSettings, saveSettings, type Settings } from './settings';
import { seedFromString } from '../world/gen/random';
import { PvpSession, arenaMeta } from '../pvp/PvpSession';
import { ARENA_NAMES } from '../pvp/arena';
import type { KitLayout, MatchSetup } from '../pvp/kit';
import type { MatchState } from '../pvp/match';
import { MatchHud } from '../ui/MatchHud';
import { PvpMenus } from '../ui/PvpMenus';
import { CURRENT_GENERATOR } from '../world/gen/TerrainGenerator';
import { getItem } from '../inventory/items';
import { itemIcon } from '../ui/icons';
import { canFullscreen, isFullscreen, setFullscreen } from '../ui/fullscreen';
import type { Difficulty, GameMode, MenuSnapshot } from './protocol';
import { blockIdByName, BLOCKS, getBlock } from '../world/blocks';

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
  readonly nameScreen: NameTagScreen;
  readonly menus: Menus;
  readonly pvpMenus: PvpMenus;
  readonly matchHud: MatchHud;
  /** The match being played, when the open world is an arena. */
  session: PvpSession | null = null;
  /** When the finished match's result comes up. */
  private resultAt = 0;
  /** One sound engine for the whole page: menus and every world share it. */
  readonly sound = new SoundEngine();
  game: Game | null = null;
  /** Block registry lookups (used by debugging tools and browser tests). */
  readonly registry = {
    blockId: blockIdByName,
    blockName: (id: number) => getBlock(id).name,
    blockCount: () => BLOCKS.length,
    opaque: (id: number) => getBlock(id).opaque,
  };
  private showDebug = false;
  private lastFrame = performance.now();
  private fpsFrames = 0;
  private fpsTime = performance.now();
  fps = 0;
  private hudTimer = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, readonly storage: WorldStorage) {
    this.renderer = new Renderer(canvas);
    this.renderer.setRenderScale(this.settings.renderScale);
    this.pool = new WorkerPool();
    this.kbm = new KeyboardMouse(canvas, this.input, () => this.settings, () => this.onPointerLockLost());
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
      click: (slot, button, shift) => this.game?.send({ t: 'inventoryClick', slot, button, shift }),
      creativeTake: (item, button, shift) => this.creativeTake(item, button, shift),
      creativeTrash: () => this.game?.send({ t: 'creativeSetCursor', stack: null }),
      button: (index) => this.game?.send({ t: 'menuButton', index }),
      close: () => this.closeInventory(),
    });
    this.inventoryScreen.uniforms = this.renderer.uniforms;
    this.nameScreen = new NameTagScreen(uiRoot, { done: (name) => this.nameTagDone(name) });
    this.menus = new Menus(uiRoot, {
      singleplayer: () => void this.menus.worldList(),
      pvp: () => this.pvpMenus.setupScreen(),
      options: (back) => this.menus.options(back, !!this.game),
      playWorld: (meta) => { this.enterFullscreen(); void this.startWorld(meta); },
      createWorld: (name, seed, mode, difficulty, hardcore) => { this.enterFullscreen(); void this.createWorld(name, seed, mode, difficulty, hardcore); },
      difficulty: () => (this.game && !this.session ? { value: this.game.difficulty, locked: this.game.difficultyLocked, hardcore: !!this.game.meta.hardcore } : null),
      setDifficulty: (d) => this.game?.send({ t: 'setDifficulty', difficulty: d }),
      deleteWorld: (meta) => this.storage.deleteWorld(meta.id),
      listWorlds: () => this.storage.listWorlds(),
      resume: () => this.resume(),
      saveAndQuit: () => void this.quitToTitle(),
      settingsChanged: (s, key) => this.onSettingsChanged(s, key),
      playSound: (name) => { this.sound.unlock(); this.sound.play(name); },
    }, () => this.settings);
    this.matchHud = new MatchHud(uiRoot);
    this.pvpMenus = new PvpMenus(this.menus, {
      fight: (setup, layout) => { this.enterFullscreen(); void this.startMatch(setup, layout); },
      click: () => this.sound.play('click', { volume: 0.25 }),
    });
    this.sound.setVolume(this.settings.volume);
    // Vanilla's button click (SimpleSoundInstance.forUI: volume 0.25).
    uiRoot.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest?.<HTMLButtonElement>('button.btn');
      if (b && !b.disabled && !b.dataset.sound) this.sound.play('click', { volume: 0.25 });
    }, true);
    if (!storage.persistent) this.menus.saveNotice = 'This browser blocks saving here: worlds last until the page is closed.';

    window.addEventListener('keydown', (e) => {
      // Without it the browser's own F11 does what it always does.
      if (e.code !== 'F11' || !canFullscreen()) return;
      e.preventDefault();
      if (!e.repeat) this.toggleFullscreen();
    });
    window.addEventListener('resize', () => { this.renderer.resize(); this.applyUiScale(); });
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
    requestAnimationFrame((t) => this.loop(t));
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
  }

  private onSettingsChanged(s: Settings, key: keyof Settings): void {
    saveSettings(s);
    if (key === 'renderScale') this.renderer.setRenderScale(s.renderScale);
    if (key === 'guiScale') this.applyUiScale();
    if (key === 'fullscreen') void setFullscreen(s.fullscreen);
    if (key === 'volume') this.sound.setVolume(s.volume);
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

  private async createWorld(name: string, seedInput: string, mode: GameMode, difficulty: Difficulty = 'normal', hardcore = false): Promise<void> {
    const seed = seedFromString(seedInput);
    const now = Date.now();
    const meta: WorldMeta = {
      id: newWorldId(), name, seedText: seedInput.trim() || String(seed), seed, gameMode: mode,
      dimension: 'blockbound:overworld', created: now, lastPlayed: now, playTime: 0, spawn: null, version: SAVE_VERSION, generator: CURRENT_GENERATOR,
      // Hardcore (vanilla): survival, Hard and locked.
      difficulty: hardcore ? 'hard' : difficulty, ...(hardcore ? { hardcore: true, difficultyLocked: true } : {}),
    };
    await this.storage.saveWorld(meta);
    await this.startWorld(meta);
  }

  /** A match against the bot, in an arena of its own: nothing of it is saved and no world is touched. */
  async startMatch(setup: MatchSetup, layout: KitLayout): Promise<void> {
    await this.startWorld(arenaMeta(setup), (game) => {
      this.session = new PvpSession(game, setup, layout);
      this.session.onChange = (s) => this.onMatch(s);
      this.matchHud.setVisible(true);
      this.session.start();
    });
  }

  private onMatch(s: MatchState): void {
    const g = this.game;
    // The bags are packed anew for each round.
    if (s.phase === 'countdown' && g?.state === 'inventory') this.closeInventory();
    this.resultAt = s.phase === 'done' ? performance.now() + 2200 : 0;
  }

  private showResult(): void {
    const g = this.game, m = this.session;
    if (!g || !m) return;
    this.resultAt = 0;
    if (g.state === 'inventory') this.closeInventory();
    // A beaten player goes on lying there; a winner's world stops.
    if (g.state !== 'dead') g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    this.touch.enabled = false;
    this.touch.setVisible(false);
    this.matchHud.setVisible(false);
    const t = m.match.tally;
    this.pvpMenus.resultScreen(m.view(), { you: t[g.playerId], bot: t[m.bot.player.id] }, ARENA_NAMES[m.setup.arena], {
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

  /** `ready` runs once a world is loaded, before the player gets hold of it. */
  async startWorld(meta: WorldMeta, ready?: (game: Game) => void): Promise<void> {
    if (this.game) await this.quitToTitle(false);
    this.menus.loading('Loading world...', 0);
    try {
      // (An arena is made for one match and never stored.)
      const storage = ready ? null : this.storage;
      const savedKeys = await storage?.listChunkKeys(meta.id) ?? new Set<string>();
      const game = new Game(meta, this.renderer, this.pool, storage, () => this.settings, this.input, {
        onInventory: (snap) => {
          this.hud.setInventory(snap, true);
          this.inventoryScreen.update(snap);
        },
        onFlyingChanged: (f) => this.touch.setFlying(f),
        onAttackStrength: (f, ready) => this.hud.setAttackStrength(f, ready),
        toast: (m) => this.hud.toast(m),
        onStats: (st) => this.hud.setStats(st, (this.game?.mode ?? meta.gameMode) !== 'survival'),
        onGameMode: () => this.applyGameMode(),
        onHurt: () => this.hud.hurtFlash(),
        onMenu: (menu) => this.onMenu(menu),
        onDeath: (message, score) => this.onDeath(message, score),
        onRespawn: () => this.onRespawn(),
        onSleep: (sleeping) => this.onSleep(sleeping),
      }, savedKeys, this.sound);
      this.game = game;
      game.onNameTag = () => this.openNameTag();
      await game.load((text, p) => this.menus.loading(text, p));
      if (this.game !== game) return;
      this.menus.hide();
      ready?.(game);
      this.hud.invalidate();
      this.hud.setInventory(game.inventory, false);
      this.hud.setHardcore(!!meta.hardcore);
      this.applyGameMode();
      this.hud.setVisible(true);
      this.input.releaseAll();
      this.kbm.enabled = true;
      const dead = game.state === 'dead';
      this.touch.enabled = this.touchMode && !dead;
      this.touch.setVisible(this.touchMode && !dead);
      this.touch.reset();
      if (dead) this.deathScreen.show('Player died', !!meta.hardcore, game.score);
      else if (!this.touchMode) void this.kbm.lock();
      this.lastFrame = performance.now();
    } catch (e) {
      console.error(e);
      const g = this.game;
      this.game = null;
      if (g) await g.close().catch(() => undefined);
      this.menus.message('Failed to load world', String(e instanceof Error ? e.message : e), 'Back to title', () => this.menus.mainMenu());
    }
  }

  /** HUD and touch controls for the player's game mode (spectators see only the world). */
  private applyGameMode(): void {
    const g = this.game;
    if (!g) return;
    const labels: Record<GameMode, string> = { survival: '', creative: 'Creative Mode', spectator: 'Spectator Mode' };
    this.hud.setModeLabel(labels[g.mode]);
    this.hud.setSpectator(g.mode === 'spectator');
    this.hud.setStats(g.stats, g.mode !== 'survival');
    this.touch.setSpectator(g.mode === 'spectator');
  }

  pause(): void {
    const g = this.game;
    if (!g || g.state !== 'playing') return;
    g.setState('paused');
    this.kbm.unlock();
    this.touch.reset();
    this.menus.pause(g.meta.name, this.session ? {
      restart: () => this.rematch(),
      setup: () => void this.quitToTitle(false).then(() => this.pvpMenus.setupScreen()),
      leave: () => void this.quitToTitle(),
    } : undefined);
    void g.save().catch((e) => console.error('Save failed', e));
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

  openInventory(): void {
    const g = this.game;
    // Spectators have no inventory to open.
    if (!g || g.state !== 'playing' || g.spectating) return;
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
  }

  /** The server opened, updated or closed a menu (crafting table, furnace, 2x2 grid). */
  private onMenu(menu: MenuSnapshot | null): void {
    const g = this.game;
    if (!g) return;
    if (!menu) {
      // Closed by the server (block broken, walked away).
      if (g.state === 'inventory') { this.inventoryScreen.close(); g.setState('playing'); if (!this.touchMode) void this.kbm.lock(); }
      return;
    }
    if (g.state === 'playing' && menu.kind !== 'inventory') this.showInventory();
    else this.inventoryScreen.setMenu(menu);
  }

  private onDeath(message: string, score: number): void {
    const g = this.game;
    if (!g) return;
    if (g.state === 'inventory') this.inventoryScreen.close();
    g.setState('dead');
    // Between rounds there is nothing to choose: the next one begins by itself.
    if (this.session) { this.touch.reset(); return; }
    this.kbm.unlock();
    this.touch.reset();
    this.touch.enabled = false;
    this.touch.setVisible(false);
    this.deathScreen.show(message, !!g.meta.hardcore, score);
  }

  private onRespawn(): void {
    const g = this.game;
    if (!g) return;
    this.deathScreen.hide();
    g.setState('playing');
    this.touch.enabled = this.touchMode;
    this.touch.setVisible(this.touchMode);
    if (!this.touchMode) void this.kbm.lock();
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
    g.send({ t: 'closeInventory' });
    this.inventoryScreen.close();
    g.setState('playing');
    if (!this.touchMode) void this.kbm.lock();
  }

  /** The held name tags want a name (vanilla: at an anvil). */
  private openNameTag(): void {
    const g = this.game;
    if (!g || g.state !== 'playing') return;
    g.setState('naming');
    this.kbm.unlock();
    this.touch.reset();
    this.nameScreen.open(g.inventory.slots[g.inventory.selected]?.name ?? '');
  }

  private nameTagDone(name: string | null): void {
    const g = this.game;
    if (!g || g.state !== 'naming') return;
    if (name !== null) g.send({ t: 'nameTag', name });
    this.nameScreen.hide();
    g.setState('playing');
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
    this.menus.loading(this.session ? 'Leaving the arena...' : 'Saving world...', 1);
    this.session = null;
    this.resultAt = 0;
    this.matchHud.setVisible(false);
    this.kbm.enabled = false;
    this.touch.enabled = false;
    this.kbm.unlock();
    this.inventoryScreen.close();
    this.deathScreen.hide();
    this.sleepScreen.hide();
    this.sleepScreen.setDarkness(0);
    this.hud.setVisible(false);
    this.touch.setVisible(false);
    try {
      await g.close();
    } catch (e) {
      console.error('Failed to save on exit', e);
    }
    this.game = null;
    if (showMenu) this.menus.mainMenu();
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.fpsFrames++;
    if (now - this.fpsTime >= 1000) {
      this.fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsTime));
      this.fpsFrames = 0;
      this.fpsTime = now;
    }
    const g = this.game;
    if (!g || g.state === 'loading' || g.state === 'closed') return;
    if (this.input.consume('debug')) this.showDebug = !this.showDebug;
    if (g.state === 'playing') {
      if (this.input.consume('pause')) this.pause();
      else if (this.input.consume('inventory')) this.openInventory();
    } else if (g.state === 'inventory') {
      if (this.input.consume('inventory') || this.input.consume('pause')) this.closeInventory();
    } else if (g.state === 'naming') {
      if (this.input.consume('pause')) this.nameTagDone(null);
    } else if (g.state === 'paused') {
      if (this.input.consume('pause') && this.menus.visible && this.menus.screen !== 'pvp-result') this.resume();
    } else if (g.state === 'sleeping') {
      // Escape closes the in-bed screen, which gets you up (vanilla InBedChatScreen.onClose).
      if (this.input.consume('pause')) g.leaveBed();
    }
    g.frame(dt);
    if (this.session) {
      this.matchHud.update(this.session.view(), now);
      if (this.resultAt && now >= this.resultAt) this.showResult();
    }
    this.sleepScreen.setDarkness(g.sleepOverlay());
    this.hud.update(now);
    this.hud.setMount(this.game?.mountHud() ?? null);
    this.hud.setCooldowns(g.cooling());
    this.hud.setDrawn(g.interaction.usingHand, g.drawnLook());
    this.hud.setTouch(this.touchMode);
    if (this.touchMode) {
      // What the use button would hold up: a shield, a bow, something to eat; else whatever the other hand has.
      const hand = g.interaction.holdingHand(), inv = g.inventory, held = hand === 'main' ? inv.slots[inv.selected] : inv.offhand;
      this.touch.setUseItem(held && g.state === 'playing' ? itemIcon(held.item, held.loaded ? 'crossbow_arrow' : null) : null);
    }
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.25;
      this.hud.setDebug(this.showDebug ? g.debugLines(this.fps) : null);
      this.hud.setFps(this.settings.showFps && !this.showDebug ? `${this.fps} fps` : null);
    }
    this.hud.setClickToPlay(!this.touchMode && g.state === 'playing' && !this.kbm.locked);
  }
}
