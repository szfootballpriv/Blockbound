import { liveLook } from '../engine/liveLooks';
import { loadedLook, type Hand, type InventorySnapshot, type ItemStack } from '../inventory/Inventory';
import { isSpent } from '../player/glide';
import { getItem } from '../inventory/items';
import type { BossBar, StatsSnapshot } from '../game/protocol';
import { COMBAT_SECONDS, WINGS_SECONDS } from '../net/wire';
import { framesSheet, itemIcon, pumpkinView, scopeView, stackHtml } from './icons';
import { nameHtml, nameOf } from './itemText';
import { EffectsHud } from './effectsView';
import type { ActiveEffect } from '../game/activeEffects';
import { absorptionIcon, armorIcon, bubbleIcon, foodIcon, heartIcon, mountHeartIcon, xpBarIcon } from './hudIcons';

const LONG_PRESS_MS = 450;

/**
 * In-game heads-up display: crosshair, hotbar, health, food and air,
 * item name, damage and fire overlays, debug, toasts.
 */
export class Hud {
  readonly root: HTMLDivElement;
  private slots: HTMLDivElement[] = [];
  /** The other hand's slot, left of the hotbar: hidden while empty (vanilla), always there on touch screens, where tapping it swaps hands. */
  private offhand: HTMLDivElement;
  private itemName: HTMLDivElement;
  private modeLabel: HTMLDivElement;
  private debug: HTMLDivElement;
  private fps: HTMLDivElement;
  private coords: HTMLDivElement;
  private place = '';
  private lag: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private underwater: HTMLDivElement;
  private portalView: HTMLDivElement;
  private clickToPlay: HTMLDivElement;
  private nameTimer = 0;
  private toastTimer = 0;
  private lastSnap = '';
  private survival: HTMLDivElement;
  private hearts: HTMLImageElement[] = [];
  private food: HTMLImageElement[] = [];
  private bubbles: HTMLImageElement[] = [];
  private armorIcons: HTMLImageElement[] = [];
  /** Armor points worn (vanilla Player.getArmorValue), drawn above the hearts when above 0. */
  private armor = 0;
  private fire: HTMLDivElement;
  private frost!: HTMLElement;
  private sick = 0;
  /** Nausea as a green veil, as far as the view is not to be bent by it (vanilla renderConfusionOverlay). */
  queasy(v: number): void {
    v = Math.round(v * 100) / 100;
    if (v === this.sick) return;
    this.sick = v;
    this.root.querySelector<HTMLElement>('.queasy-overlay')!.style.opacity = String(v);
  }
  private mask: HTMLDivElement;
  private hurtEl: HTMLDivElement;
  private stats: StatsSnapshot | null = null;
  private creative = false;
  /** Hardcore world: hearts get the hardcore look (vanilla Gui.renderHearts with isHardcore). */
  private hardcore = false;
  /** Health shown as white "lost" hearts while they blink after damage. */
  private shownHealth = 20;
  private blinkUntil = 0;
  private hudTick = 0;
  private lastTickAt = 0;
  private holdTimer: number | null = null;

  private scope: HTMLElement;
  /** What is seen through a spyglass: a round hole in the dark, that opens from half its size (vanilla Gui.renderSpyglassOverlay). */
  setScope(on: boolean): void {
    if (this.scope.classList.contains('on') === on) return;
    const hole = this.scope.firstElementChild as HTMLElement;
    if (!hole.style.backgroundImage) hole.style.backgroundImage = `url(${scopeView()})`;
    this.scope.classList.toggle('on', on);
  }

  constructor(parent: HTMLElement, private onSelect: (slot: number) => void, private onDrop: (slot: number) => void = () => undefined, private onSwap: () => void = () => undefined) {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <div class="underwater hidden"></div>
      <div class="portal-view hidden"></div>
      <div class="travel hidden"><span></span></div>
      <div class="hurt-flash"></div>
      <div class="pumpkin-view hidden" data-testid="pumpkin-view"></div>
      <div class="scope-view" data-testid="scope-view"><i></i></div>
      <div class="frost-overlay" data-testid="frost"></div>
      <div class="queasy-overlay" data-testid="queasy"></div>
      <div class="fire-overlay hidden"><i></i><i></i><i></i></div>
      <div class="debug hidden"></div>
      <div class="fps hidden"></div>
      <div class="coords hidden" data-testid="coords"></div>
      <div class="worn hidden" data-testid="armor-durability"></div>
      <div class="bosses"></div>
      <div class="combat hidden" data-testid="combat-timer" role="timer"><img alt="" src="${itemIcon('blockbound:iron_sword')}"><div><span>In combat</span><b></b></div><i></i></div>
      <div class="combat wings hidden" data-testid="wings-timer" role="timer"><img alt="" src="${itemIcon('blockbound:elytra')}"><div><span>No elytra</span><b></b></div><i></i></div>
      <div class="craft-gauge hidden" data-testid="craft-gauge"><b></b><span></span><em></em></div>
      <div class="net-lag hidden" role="status"></div>
      <div class="mode-label"></div>
      <div class="item-name" style="opacity:0"></div>
      <div class="survival-bars hidden" data-testid="survival-bars">
        <div class="bar hearts" data-testid="hearts"></div>
        <div class="bar absorption hidden" data-testid="absorption"></div>
        <div class="bar food" data-testid="food"></div>
        <div class="bar air" data-testid="air"></div>
        <div class="bar armor hidden" data-testid="armor"></div>
      </div>
      <div class="xp-bar" data-testid="xp-bar"><i></i></div>
      <div class="xp-level hidden" data-testid="xp-level"></div>
      <div class="mount-hearts hidden" data-testid="mount-hearts"></div>
      <div class="jump-bar hidden" data-testid="jump-bar"><i></i></div>
      <div class="hotbar" data-testid="hotbar"></div>
      <div class="hotbar offhand hidden" data-testid="offhand"><div class="slot"></div></div>
      <div class="toast" style="opacity:0"></div>
      <div class="click-to-play hidden mc-text">Click to play</div>`;
    parent.appendChild(this.root);
    this.root.appendChild(this.effects.root);
    this.root.style.setProperty('--xp', `url(${xpBarIcon(false)})`);
    this.root.style.setProperty('--xp-fill', `url(${xpBarIcon(true)})`);
    // The crosshair turns the colours behind it round, so it is painted with the world (engine/Sight.ts); here is only what it shows.
    this.sight.className = 'sight';
    this.sight.innerHTML = '<div class="crosshair"></div><div class="attack-indicator hidden" data-testid="attack-indicator"><i></i><b></b></div>';
    this.beside.className = 'attack-beside hidden';
    this.beside.innerHTML = '<i></i>';
    this.root.append(this.beside);
    parent.before(this.sight);
    const hotbar = this.root.querySelector<HTMLDivElement>('.hotbar')!;
    for (let i = 0; i < 9; i++) {
      const s = document.createElement('div');
      s.className = 'slot';
      s.dataset.slot = String(i);
      const select = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.onSelect(i); };
      s.addEventListener('mousedown', select);
      // Touch: tap selects, a long press throws the whole stack (like Bedrock on phones).
      s.addEventListener('touchstart', (e) => {
        select(e);
        if (this.holdTimer !== null) clearTimeout(this.holdTimer);
        this.holdTimer = window.setTimeout(() => { this.holdTimer = null; this.onDrop(i); }, LONG_PRESS_MS);
      }, { passive: false });
      const cancel = () => { if (this.holdTimer !== null) { clearTimeout(this.holdTimer); this.holdTimer = null; } };
      s.addEventListener('touchend', cancel);
      s.addEventListener('touchcancel', cancel);
      hotbar.appendChild(s);
      this.slots.push(s);
    }
    this.offhand = this.root.querySelector('.offhand')!;
    // Pressing it trades what the two hands hold (the F key).
    const swap = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.onSwap(); };
    this.offhand.addEventListener('mousedown', swap);
    this.offhand.addEventListener('touchstart', swap, { passive: false });
    this.itemName = this.root.querySelector('.item-name')!;
    this.modeLabel = this.root.querySelector('.mode-label')!;
    this.debug = this.root.querySelector('.debug')!;
    this.fps = this.root.querySelector('.fps')!;
    this.coords = this.root.querySelector('.coords')!;
    this.lag = this.root.querySelector('.net-lag')!;
    this.toastEl = this.root.querySelector('.toast')!;
    this.underwater = this.root.querySelector('.underwater')!;
    this.portalView = this.root.querySelector('.portal-view')!;
    this.clickToPlay = this.root.querySelector('.click-to-play')!;
    this.survival = this.root.querySelector('.survival-bars')!;
    this.fire = this.root.querySelector('.fire-overlay')!;
    this.frost = this.root.querySelector('.frost-overlay')!;
    this.mask = this.root.querySelector('.pumpkin-view')!;
    this.scope = this.root.querySelector('.scope-view')!;
    this.hurtEl = this.root.querySelector('.hurt-flash')!;
    const make = (sel: string, list: HTMLImageElement[]) => {
      const bar = this.root.querySelector(sel)!;
      for (let i = 0; i < 10; i++) {
        const img = document.createElement('img');
        img.alt = '';
        bar.appendChild(img);
        list.push(img);
      }
    };
    this.layHearts(10, 0);
    make('.food', this.food);
    make('.air', this.bubbles);
    make('.armor', this.armorIcons);
  }

  /**
   * The attack-strength bar under the crosshair (vanilla Gui.renderCrosshair
   * with the indicator set to "Crosshair"): a little sword on its side, shown
   * while recharging and filled floor(f * 17) of 16 pixels; whole, with a plus
   * under it, when a full-strength hit is `ready` on someone in reach.
   */
  setAttackStrength(f: number, ready = false): void {
    const fill = f < 1 ? Math.min(16, Math.floor(f * 17)) : ready ? 17 : -1;
    if (fill === this.barFill) return;
    this.barFill = fill;
    this.showStrength();
  }
  private readonly beside = document.createElement('div');
  private where: 'off' | 'crosshair' | 'hotbar' = 'crosshair';
  /** Where the strength of the next hit is shown (vanilla Attack Indicator), and on which side the other hand is. */
  setHands(where: 'off' | 'crosshair' | 'hotbar', lefty: boolean): void { this.where = where; this.root.classList.toggle('lefty', lefty); this.showStrength(); }
  private showStrength(): void {
    const all = this.barFill, fill = this.where === 'crosshair' ? all : -1;
    // vanilla hotbar_attack_indicator: a sword that fills from below, 18 pixels high.
    this.beside.classList.toggle('hidden', this.where !== 'hotbar' || all < 0 || all === 17);
    (this.beside.firstElementChild as HTMLElement).style.height = `calc(${Math.round(Math.max(0, Math.min(16, all)) / 16 * 18)} * var(--px))`;
    const el = this.sight.querySelector<HTMLDivElement>('.attack-indicator')!;
    el.classList.toggle('hidden', fill < 0);
    el.classList.toggle('ready', fill === 17);
    (el.firstElementChild as HTMLElement).style.width = `calc(${Math.max(0, Math.min(16, fill))} * var(--px))`;
  }
  /** What the attack bar shows (see SightLook). */
  get attackBar(): number { return this.barFill; }
  /** Is there a crosshair at all: not without a HUD, nor for spectators. */
  get sighted(): boolean { const c = this.root.classList; return !c.contains('hidden') && !c.contains('spectator') && !c.contains('staged') && !c.contains('outside') && !c.contains('bare'); }
  private barFill = -1;
  private readonly sight = document.createElement('div');

  /**
   * While riding: the mount's health where the food was (vanilla
   * renderVehicleHealth, rows of ten from the right) and, on one that can be
   * steered, the strength a jump has charged to (0-1; vanilla JumpableVehicleBar).
   */
  setMount(m: { health: number; maxHealth: number; jump: number | null; resting?: boolean } | null): void {
    const key = m ? `${Math.ceil(m.health)}/${Math.floor(m.maxHealth + 0.5)}` : '';
    if (key !== this.mountKey) {
      this.mountKey = key;
      const bar = this.root.querySelector<HTMLDivElement>('.mount-hearts')!;
      bar.classList.toggle('hidden', !m);
      this.root.classList.toggle('riding', !!m);
      if (m) {
        const n = Math.min(30, Math.floor((m.maxHealth + 0.5) / 2)), hp = Math.ceil(m.health);
        bar.innerHTML = Array.from({ length: n }, (_, i) => `<img alt="" src="${mountHeartIcon(hp >= i * 2 + 2 ? 'full' : hp === i * 2 + 1 ? 'half' : 'empty')}">`).join('');
        this.root.style.setProperty('--mount-rows', String(Math.ceil(n / 10)));
      }
    }
    const jump = this.root.querySelector<HTMLDivElement>('.jump-bar')!;
    jump.classList.toggle('hidden', m?.jump == null);
    jump.classList.toggle('resting', !!m?.resting); // a camel catching its breath (vanilla jump_bar_cooldown)
    this.root.classList.toggle('jump-ready', m?.jump != null);
    if (m?.jump != null) (jump.firstElementChild as HTMLElement).style.width = `calc(${Math.min(182, Math.floor(m.jump * 183))} * var(--px))`;
  }
  private mountKey = '';

  /** The instruments of a boat, and how it is steered while that is still news. */
  setCraft(c: { name: string; speed: number; heading: number; depth: number | null; below: number | null } | null, hint: string): void {
    const el = this.root.querySelector<HTMLDivElement>('.craft-gauge')!;
    let text = '';
    if (c) {
      const to = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'][((Math.round(c.heading / (Math.PI / 4)) % 8) + 8) % 8];
      text = `${c.speed.toFixed(1)} blocks/s   ${to}`;
      if (c.depth !== null) text += `   Depth ${c.depth.toFixed(1)}   Below ${c.below! >= 64 ? '64+' : c.below!.toFixed(1)}`;
    }
    const key = `${c?.name}|${text}|${hint}`;
    if (key === this.craftKey) return;
    this.craftKey = key;
    el.classList.toggle('hidden', !c);
    if (!c) return;
    el.children[0].textContent = c.name; el.children[1].textContent = text; el.children[2].textContent = hint;
  }
  private craftKey = '';

  /** New stats from the server. Hearts blink and show lost health in white after damage. */
  setStats(stats: StatsSnapshot, creative: boolean): void {
    const prev = this.stats;
    this.creative = creative;
    if (prev && stats.health < prev.health && !stats.dead) {
      this.blinkUntil = performance.now() + 1000;
      this.shownHealth = Math.max(this.shownHealth, prev.health);
    } else if (prev && stats.health > prev.health) {
      this.blinkUntil = Math.max(this.blinkUntil, performance.now() + 500);
    }
    if (performance.now() > this.blinkUntil) this.shownHealth = stats.health;
    this.stats = stats;
    this.survival.classList.toggle('hidden', creative);
    this.setXp(stats.level, stats.xp);
    this.root.classList.toggle('survival-on', !creative);
    this.fire.classList.toggle('hidden', !stats.onFire || stats.dead);
    this.frost.style.opacity = String(stats.dead ? 0 : stats.cold ?? 0);
    this.renderBars(true);
  }

  /** The green bar and the level over it (vanilla ExperienceBar): filled floor(xp * 183) of 182 pixels. */
  private setXp(level: number, xp: number): void {
    const key = `${level}:${Math.floor(xp * 183)}`;
    if (key === this.xpKey) return;
    const before = this.xpKey === '' ? level : parseInt(this.xpKey);
    this.xpKey = key;
    (this.root.querySelector('.xp-bar i') as HTMLElement).style.width = `calc(${Math.min(182, Math.floor(xp * 183))} * var(--px))`;
    const n = this.root.querySelector<HTMLElement>('.xp-level')!;
    n.textContent = String(level);
    n.classList.toggle('hidden', level <= 0);
    if (level > before) { n.classList.remove('up'); void n.offsetWidth; n.classList.add('up'); }
  }
  private xpKey = '';

  readonly effects = new EffectsHud();
  /** Status effects in the corner (`listed`: the inventory shows them already). */
  setEffects(list: readonly ActiveEffect[], listed: boolean): void {
    this.effects.update(listed ? [] : list);
    this.root.style.setProperty('--effect-rows', String(this.effects.rows));
  }

  /** A red flash at the screen edges when taking damage. */
  hurtFlash(): void {
    this.hurtEl.classList.remove('on');
    void this.hurtEl.offsetWidth; // restart the animation
    this.hurtEl.classList.add('on');
  }

  /** Per frame: animate the bars at 20 Hz (low-health jiggle, hunger shake, blinking). */
  update(now: number): void {
    if (this.combat || this.wingless) this.drawCombat(now);
    if (!this.stats || this.creative) return;
    if (now - this.lastTickAt < 50) return;
    this.lastTickAt = now;
    this.hudTick++;
    this.renderBars(false);
  }

  private renderBars(force: boolean): void {
    const st = this.stats;
    if (!st) return;
    const now = performance.now();
    const blinking = now < this.blinkUntil;
    if (!blinking) this.shownHealth = st.health;
    // Outline flashes white every few ticks while blinking (vanilla healthBlinkTime).
    const flashOutline = blinking && Math.floor((this.blinkUntil - now) / 150) % 2 === 1;
    const hp = Math.ceil(st.health);
    const lost = Math.ceil(this.shownHealth);
    const low = hp <= 4;
    const tint = st.effects.includes('poison') ? 'poison' : st.effects.includes('wither') ? 'wither' : null;
    const hungry = st.effects.includes('hunger');
    // Health Boost adds hearts, ten to a row; absorption's follow on from the last (vanilla Gui.renderHearts).
    const n = Math.ceil(Math.max(st.maxHealth, st.health) / 2), soak = Math.ceil(st.absorption ?? 0), gold = Math.ceil(soak / 2);
    this.layHearts(n, gold);
    // Regeneration sends a ripple along them.
    const ripple = st.effects.includes('regeneration') ? this.hudTick % Math.ceil(st.maxHealth + 5) : -1;
    for (let i = 0; i < n; i++) {
      const v = i * 2;
      let kind: Parameters<typeof heartIcon>[0] = 'empty';
      if (hp >= v + 2) kind = 'full';
      else if (hp === v + 1) kind = 'half';
      else if (blinking && lost >= v + 2) kind = 'flash';
      else if (blinking && lost === v + 1) kind = 'flashHalf';
      const img = this.hearts[i];
      const src = heartIcon(kind, flashOutline, tint, this.hardcore);
      if (img.getAttribute('src') !== src) img.src = src;
      // Low health: hearts jiggle up and down at random each tick.
      const dy = (low && !st.dead ? Math.floor(Math.random() * 2) : 0) + (i === ripple ? 2 : 0);
      img.style.transform = dy ? `translateY(calc(${-dy} * var(--px)))` : '';
    }
    // Absorption: yellow hearts, only as many as there are.
    const soakBar = this.root.querySelector<HTMLDivElement>('.absorption')!;
    if (soakBar.dataset.points !== String(soak) || soakBar.dataset.from !== String(n)) {
      soakBar.dataset.from = String(n);
      soakBar.dataset.points = String(soak);
      soakBar.classList.toggle('hidden', soak <= 0);
      soakBar.innerHTML = Array.from({ length: gold }, (_, i) => `<img alt="" style="--c:${(n + i) % 10};--r:${Math.floor((n + i) / 10)}" src="${absorptionIcon(soak >= i * 2 + 2 ? 'full' : 'half', this.hardcore)}">`).join('');
    }
    // Food fills from the right; with no saturation left the shanks shiver.
    const shake = st.saturation <= 0 && this.hudTick % (st.food * 3 + 1) === 0;
    for (let i = 0; i < 10; i++) {
      const v = i * 2;
      const kind = st.food >= v + 2 ? 'full' : st.food === v + 1 ? 'half' : 'empty';
      const img = this.food[i];
      const src = foodIcon(kind, hungry);
      if (img.getAttribute('src') !== src) img.src = src;
      const dy = shake ? Math.floor(Math.random() * 3) - 1 : 0;
      img.style.transform = dy ? `translateY(calc(${dy} * var(--px)))` : '';
    }
    // Air: shown only while it is not full; the last bubble pops before vanishing.
    const showAir = st.air < st.maxAir;
    const full = Math.ceil(((st.air - 2) * 10) / st.maxAir);
    const pop = Math.ceil((st.air * 10) / st.maxAir) - full;
    for (let i = 0; i < 10; i++) {
      const img = this.bubbles[i];
      const vis = showAir && i < full + pop;
      img.style.visibility = vis ? 'visible' : 'hidden';
      if (vis) {
        const src = bubbleIcon(i >= full);
        if (img.getAttribute('src') !== src) img.src = src;
      }
    }
    void force;
  }

  /** As many hearts as there are to show, in rows that close up the more there are (vanilla). */
  private layHearts(n: number, gold: number): void {
    const rows = Math.ceil((n + gold) / 10);
    if (this.hearts.length !== n) {
      const bar = this.root.querySelector('.hearts')!;
      while (this.hearts.length > n) this.hearts.pop()!.remove();
      while (this.hearts.length < n) {
        const img = document.createElement('img'), i = this.hearts.length;
        img.alt = '';
        img.style.setProperty('--c', String(i % 10)); img.style.setProperty('--r', String(Math.floor(i / 10)));
        bar.appendChild(img);
        this.hearts.push(img);
      }
    }
    if (rows === this.heartRows) return;
    this.heartRows = rows;
    this.survival.style.setProperty('--heart-rows', String(rows));
    this.survival.style.setProperty('--heart-step', String(Math.max(10 - (rows - 2), 3)));
  }
  private heartRows = 1;

  /** Armor bar: one chestplate per two points, half for an odd point (vanilla Gui.renderArmor). */
  private setArmor(points: number): void {
    if (points === this.armor && this.armorIcons[0].getAttribute('src')) return;
    this.armor = points;
    const bar = this.armorIcons[0].parentElement!;
    bar.classList.toggle('hidden', points <= 0);
    bar.dataset.points = String(points);
    for (let i = 0; i < 10; i++) {
      const v = i * 2 + 1;
      const src = armorIcon(v < points ? 'full' : v === points ? 'half' : 'empty');
      if (this.armorIcons[i].getAttribute('src') !== src) this.armorIcons[i].src = src;
    }
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
  }

  setHardcore(on: boolean): void {
    if (this.hardcore === on) return;
    this.hardcore = on;
    this.renderBars(true);
  }

  /**
   * Spectators see no hotbar, crosshair or bars (vanilla Gui hides them in
   * spectator mode), only the world.
   */
  setSpectator(on: boolean): void {
    this.root.classList.toggle('spectator', on);
  }

  setModeLabel(text: string): void {
    this.modeLabel.textContent = text;
  }

  /** The totem that saved one's life, large across the view for two seconds (vanilla displayItemActivation). */
  showTotem(): void {
    this.root.querySelector('.totem')?.remove();
    const img = document.createElement('img');
    img.className = 'totem'; img.alt = ''; img.dataset.testid = 'totem';
    img.src = itemIcon('blockbound:totem_of_undying');
    img.addEventListener('animationend', () => img.remove());
    this.root.appendChild(img);
  }

  /** The bar over a fight: who it is, and how much of them is left (vanilla BossHealthOverlay). */
  setBosses(bars: Iterable<BossBar>): void {
    const root = this.root.querySelector<HTMLElement>('.bosses')!, list = [...bars];
    // (One element is always there, hidden while nobody needs it.)
    while (root.childElementCount < Math.max(1, list.length)) {
      const el = document.createElement('div');
      el.className = 'boss hidden'; el.dataset.testid = 'boss-bar'; el.setAttribute('role', 'meter');
      el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100');
      el.innerHTML = '<span></span><i><b></b></i>';
      root.appendChild(el);
    }
    [...root.children].forEach((el, i) => {
      const bar = list[i];
      el.classList.toggle('hidden', !bar);
      if (!bar) return;
      el.classList.toggle('purple', bar.colour === 'purple');
      el.querySelector('span')!.textContent = bar.name;
      el.querySelector<HTMLElement>('b')!.style.width = `${Math.max(0, Math.min(1, bar.health)) * 100}%`;
      el.setAttribute('aria-valuenow', String(Math.round(bar.health * 100)));
      el.setAttribute('aria-label', bar.name);
    });
  }

  /** In a fight with a player: how long one may not leave yet (null: over). */
  setCombat(c: { until: number; foe: string } | null): void { this.combat = c; this.drawCombat(performance.now()); }
  private combat: { until: number; foe: string } | null = null;
  private combatOn = true;
  /** How long the wings stay shut after a fight (0: not at all). */
  setWingless(until: number): void { this.wingless = until; this.drawCombat(performance.now()); }
  private wingless = 0;
  private drawCombat(now: number): void {
    this.drawTimer('.combat:not(.wings)', this.combat ? (this.combat.until - now) / 1000 : 0, COMBAT_SECONDS);
    // (Only for who has wings to miss.)
    this.drawTimer('.combat.wings', this.armorWorn[1]?.item === 'blockbound:elytra' ? (this.wingless - now) / 1000 : 0, COMBAT_SECONDS + WINGS_SECONDS);
  }
  private drawTimer(which: string, left: number, most: number): void {
    const el = this.root.querySelector<HTMLElement>(which)!, on = this.combatOn && left > 0;
    if (el.classList.contains('hidden') === on) el.classList.toggle('hidden', !on);
    if (!on) return;
    const text = `${Math.ceil(left)}s`, b = el.querySelector('b')!;
    if (b.textContent !== text) b.textContent = text;
    el.querySelector<HTMLElement>('i')!.style.transform = `scaleX(${Math.max(0, Math.min(1, left / most))})`;
  }

  /** Low flames, times under the effects, and the armor on the left: as the player wants them. */
  setHelpers(o: { lowFire: boolean; effectTimes: boolean; armor: boolean; combat: boolean }): void {
    this.combatOn = o.combat;
    this.drawCombat(performance.now());
    this.fire.classList.toggle('low', o.lowFire);
    this.effects.timed = o.effectTimes;
    this.root.classList.toggle('effects-timed', o.effectTimes);
    this.wornOn = o.armor;
    this.drawWorn();
  }
  private wornOn = true;
  private wornKey = '';
  private armorWorn: readonly (ItemStack | null)[] = [];
  /** Each piece worn, and how many more hits it takes. */
  private drawWorn(): void {
    const el = this.root.querySelector<HTMLElement>('.worn')!, list = this.wornOn ? this.armorWorn.filter((s): s is ItemStack => !!s) : [];
    const key = JSON.stringify(list.map((s) => [s.item, s.damage ?? 0, s.ench ? 1 : 0, s.trim ?? 0]));
    if (key === this.wornKey) return;
    this.wornKey = key;
    el.classList.toggle('hidden', !list.length);
    el.innerHTML = list.map((s) => {
      const max = getItem(s.item)?.maxDamage ?? 0, left = Math.max(0, max - (s.damage ?? 0));
      return `<div data-worn="${s.item}"><span class="pic">${stackHtml({ ...s, damage: 0 })}</span>${max ? `<b style="color:hsl(${Math.round(left / max * 120)},90%,65%)">${left}</b>` : ''}</div>`;
    }).join('');
  }

  setInventory(snap: InventorySnapshot, showName: boolean): void {
    this.armorWorn = snap.armor ?? [];
    this.drawWorn();
    const masked = snap.armor?.[0]?.item === 'blockbound:carved_pumpkin';
    if (masked && !this.mask.style.backgroundImage) this.mask.style.backgroundImage = `url(${pumpkinView()})`;
    this.mask.classList.toggle('hidden', !masked);
    this.setArmor((snap.armor ?? []).reduce((n, s) => n + (s ? getItem(s.item)?.armor?.defense ?? 0 : 0), 0));
    const sig = JSON.stringify([snap.slots.slice(0, 9), snap.selected, snap.offhand ?? null]);
    if (sig === this.lastSnap) return;
    const prevSelected = this.lastSnap ? JSON.parse(this.lastSnap)[1] : -1;
    this.lastSnap = sig;
    this.drawn = '';
    for (let i = 0; i < 9; i++) {
      const s = snap.slots[i];
      const el = this.slots[i];
      el.classList.toggle('selected', i === snap.selected);
      el.innerHTML = stackHtml(s);
      el.title = s ? nameOf(s) : '';
    }
    const off = snap.offhand ?? null, slot = this.offhand.firstElementChild as HTMLElement;
    this.offhand.classList.toggle('hidden', !off);
    slot.innerHTML = stackHtml(off);
    this.offhand.title = off ? nameOf(off) : 'Offhand';
    this.shadeSlots(this.cooling);
    if (showName && prevSelected !== snap.selected) {
      const s = snap.slots[snap.selected];
      this.showName(s ? nameHtml(s) : '');
    }
  }

  /** The slot of a bow or crossbow being drawn shows how far it is (vanilla: the slot draws the same model as the hand). */
  setDrawn(hand: Hand, look: string | null): void {
    const key = look ? `${hand}:${look}` : '';
    if (key === this.drawn) return;
    this.drawn = key;
    if (this.lastSnap === '') return;
    const [slots, selected, off] = JSON.parse(this.lastSnap) as [(ItemStack | null)[], number, ItemStack | null];
    for (const [h, el, s] of [['main', this.slots[selected], slots[selected]], ['off', this.offhand.firstElementChild, off]] as const) {
      const img = el?.querySelector('img');
      if (img && s) img.src = itemIcon(s.item, look && h === hand ? look : isSpent(s) ? 'elytra_broken' : s.loaded ? loadedLook(s.loaded) : s.map?.kind ? (s.map.kind === 'treasure' ? 'treasure_map' : 'explorer_map') : liveLook(s.item, s.lodestone));
    }
  }
  private drawn = '';

  /** Items cooling down, with how much is left (1-0): their slots are shaded from the bottom up (vanilla renderItemCooldown). */
  setCooldowns(left: ReadonlyMap<string, number>): void {
    if (!left.size && !this.cooling.size) return;
    this.cooling = new Map(left);
    this.shadeSlots(left);
  }
  private cooling: ReadonlyMap<string, number> = new Map();

  private shadeSlots(left: ReadonlyMap<string, number>): void {
    for (const el of [...this.slots, this.offhand.firstElementChild as HTMLElement]) {
      const id = el.querySelector('img')?.dataset.item, part = id ? left.get(id) ?? 0 : 0;
      let shade = el.querySelector<HTMLElement>('.cooling');
      if (part <= 0) { shade?.remove(); continue; }
      if (!shade) { shade = document.createElement('i'); shade.className = 'cooling'; el.appendChild(shade); }
      shade.style.height = `calc(${Math.ceil(part * 16)} * var(--px))`; // vanilla renderItemCooldown: over the item's 16 pixels, in whole ones
    }
  }

  /** Touch screens keep the offhand's slot in view, since tapping it is how hands are swapped. */
  setTouch(on: boolean): void { this.root.classList.toggle('touch', on); }

  /** The name of what is in hand, as HTML. */
  showName(name: string): void {
    this.itemName.innerHTML = name;
    this.itemName.style.opacity = name ? '1' : '0';
    clearTimeout(this.nameTimer);
    this.nameTimer = window.setTimeout(() => { this.itemName.style.opacity = '0'; }, 1800);
  }

  /** Notices stay so many times as long (vanilla notificationDisplayTime). */
  toastTime = 1;
  toast(msg: string, ms = 1500): void {
    this.toastEl.textContent = msg;
    this.toastEl.style.opacity = '1';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toastEl.style.opacity = '0'; }, ms * this.toastTime);
  }

  setDebug(lines: string[] | null): void {
    this.debug.classList.toggle('hidden', !lines);
    if (lines) this.debug.innerHTML = lines.map((l) => `<span>${l}</span>`).join('\n');
  }

  setFps(text: string | null): void {
    this.fps.classList.toggle('hidden', text === null);
    if (text !== null) this.fps.textContent = text;
  }

  /** Which block the player is in, or nothing. */
  setCoords(at: { x: number; y: number; z: number } | null): void {
    const text = at ? `X: ${Math.floor(at.x)}  Y: ${Math.floor(at.y)}  Z: ${Math.floor(at.z)}` : '';
    if (text === this.place) return;
    this.place = this.coords.textContent = text;
    this.coords.classList.toggle('hidden', !text);
  }

  /** Trouble with the line to the server. */
  setLag(text: string | null): void {
    this.lag.classList.toggle('hidden', text === null);
    if (text !== null) this.lag.textContent = text;
  }

  /** Between dimensions: a veil with a word on it, until the other one is there; null takes it away. */
  setTravel(text: string | null, look = ''): void {
    const el = this.root.querySelector<HTMLDivElement>('.travel')!;
    el.classList.toggle('hidden', text === null);
    if (text === null) return;
    this.usePortalSheet();
    el.dataset.look = look;
    el.firstElementChild!.textContent = text;
  }

  /** Standing in a portal: its light over the whole view, the more the longer (vanilla Gui.renderPortalOverlay). */
  setPortal(strength: number): void {
    if (strength === this.portalStrength) return;
    this.portalStrength = strength;
    this.usePortalSheet();
    this.portalView.classList.toggle('hidden', strength <= 0);
    this.portalView.style.opacity = String(strength < 1 ? strength ** 4 * 0.8 + 0.2 : 1);
  }
  private portalStrength = 0;
  private sheetMade = false;
  private usePortalSheet(): void {
    if (this.sheetMade) return;
    this.sheetMade = true;
    this.root.style.setProperty('--portal-sheet', `url(${framesSheet('nether_portal', 32)})`);
  }

  setUnderwater(v: boolean): void {
    this.underwater.classList.toggle('hidden', !v);
  }

  setClickToPlay(v: boolean): void {
    this.clickToPlay.classList.toggle('hidden', !v);
  }

  invalidate(): void {
    this.lastSnap = '';
  }
}
