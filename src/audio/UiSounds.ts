import type { SoundEngine } from './SoundEngine';
import type { SoundName } from './names';
import { MENU_SLOT_BASE, SLOT_OUTSIDE, type MenuSnapshot } from '../game/protocol';
import { bundleClick } from '../inventory/bundles';
import { ARMOR_SLOT_BASE, OFFHAND_SLOT, type InventorySnapshot } from '../inventory/Inventory';

/** Where each kind of menu puts what it makes, and what taking it sounds like (others are heard from their block). */
const RESULT: Partial<Record<MenuSnapshot['kind'], [slot: number, sound: SoundName | null]>> = {
  inventory: [0, 'ui.craft'], crafting: [0, 'ui.craft'], stonecutter: [1, 'ui.stonecutter.take_result'], grindstone: [2, null], anvil: [2, null], merchant: [2, null], smithing: [3, null], loom: [3, null], furnace: [2, 'ui.item.pick'],
};
/** The menus whose block is heard opening and closing by itself. */
const LIDS = /^(Large )?Chest$|^Barrel$|^Ender Chest$/;
type Phase = 'countdown' | 'fight' | 'over' | 'done';

const count = (s: InventorySnapshot | null): number => (s ? s.slots.reduce((n, i) => n + (i?.count ?? 0), 0) + (s.offhand?.count ?? 0) + (s.armor ?? []).reduce((n, i) => n + (i?.count ?? 0), 0) : 0);

/** What is heard of screens, bags and matches: none of it has a place in the world. */
export class UiSounds {
  private asked: { slot: number; shift: boolean; cursor: string; held: number; total: number; made: SoundName | null } | null = null;
  private bag: InventorySnapshot | null = null;
  private menu: MenuSnapshot | null = null;
  private match: { phase: Phase; second: number } | null = null;
  private hotbarAt = 0;

  constructor(private sound: SoundEngine) {}

  click(): void { this.sound.play('ui.button.click', { volume: 0.5 }); }
  play(name: SoundName, volume = 1, pitch = 1): void { this.sound.play(name, { volume, pitch }); }

  /** The number on the hotbar changed. (A wheel may turn fast: not more than every 40 ms.) */
  hotbar(): void {
    const now = performance.now();
    if (now - this.hotbarAt < 40) return;
    this.hotbarAt = now;
    this.play('ui.hotbar.select', 0.35);
  }

  opened(menu: MenuSnapshot | null): void { if (!this.lidded(menu)) this.play('ui.screen.open', 0.5); }
  closed(): void { if (!this.lidded(this.menu)) this.play('ui.screen.close', 0.5); this.menu = null; this.asked = null; }
  private lidded(m: MenuSnapshot | null): boolean { return m?.kind === 'chest' && (!!m.picky || LIDS.test(m.title ?? 'Chest')); }

  /** A slot was clicked; what came of it is heard with the next word of the server. */
  clicked(slot: number, shift: boolean, button: 0 | 1 = 0): void {
    // What a bundle takes in or gives out is known at once.
    const own = this.bag, in_ = slot === SLOT_OUTSIDE || shift || !own ? undefined : slot >= MENU_SLOT_BASE ? this.menu?.slots[slot - MENU_SLOT_BASE] : slot === OFFHAND_SLOT ? own.offhand : slot >= ARMOR_SLOT_BASE ? own.armor?.[slot - ARMOR_SLOT_BASE] : own.slots[slot];
    const b = in_ === undefined ? null : bundleClick(own!.cursor, in_, button), near = () => 0.8 + Math.random() * 0.4;
    if (b) { this.asked = null; if (b.sound) this.play(`item.bundle.${b.sound}`, b.sound === 'insert_fail' ? 1 : 0.8, b.sound === 'insert_fail' ? 1 : near()); return; }
    const c = this.bag?.cursor ?? null, kind = this.menu?.kind, r = kind && RESULT[kind];
    this.asked = { slot, shift, cursor: c?.item ?? '', held: c?.count ?? 0, total: count(this.bag), made: r && slot === MENU_SLOT_BASE + r[0] ? r[1] : null };
  }

  inventory(now: InventorySnapshot): void {
    const a = this.asked;
    this.bag = now;
    if (!a) return;
    const c = now.cursor, item = c?.item ?? '', held = c?.count ?? 0, total = count(now);
    if (item === a.cursor && held === a.held && total === a.total) return; // nothing yet
    this.asked = null;
    if (a.slot === SLOT_OUTSIDE) { this.play('ui.item.drop', 0.6); return; }
    if (a.made && (held > a.held || total > a.total)) { this.play(a.made, 0.7, 0.95 + Math.random() * 0.1); return; }
    if (a.shift) this.play('ui.item.move', 0.5, 0.95 + Math.random() * 0.1);
    else if (held > a.held || (item !== a.cursor && item)) this.play('ui.item.pick', 0.5, 0.95 + Math.random() * 0.1);
    else this.play('ui.item.place', 0.5, 0.95 + Math.random() * 0.1);
  }

  menuChanged(m: MenuSnapshot | null): void {
    const was = this.menu;
    this.menu = m;
    if (!m || !was || m.id !== was.id) return;
    if (m.kind === 'furnace' && (m.slots[2]?.count ?? 0) > (was.slots[2]?.count ?? 0)) this.play('ui.smelted', 0.5);
    if (m.kind === 'loom' && m.picked !== was.picked && (m.picked ?? -1) >= 0) this.play('ui.loom.select_pattern', 0.6);
    if (m.kind === 'stonecutter' && m.picked !== was.picked && (m.picked ?? -1) >= 0) this.play('ui.item.move', 0.6);
  }

  /** How a match stands, once a frame: the last three seconds of the countdown, the start, and how rounds and matches end. */
  fight(phase: Phase, ticks: number | null, won: boolean | null): void {
    const was = this.match, second = phase === 'countdown' && ticks !== null ? Math.ceil(ticks / 20) : 0;
    this.match = { phase, second };
    if (!was) return;
    if (phase === 'countdown') { if (second !== was.second && second > 0 && second <= 3) this.play('match.countdown', 0.7); return; }
    if (phase === was.phase) return;
    if (phase === 'fight') this.play('match.start', 0.8);
    else if (phase === 'over') this.play(won === false ? 'match.round_lost' : 'match.round_won', 0.7);
    else if (phase === 'done') this.play(won === false ? 'match.defeat' : 'match.victory', 0.9);
  }
  noFight(): void { this.match = null; }
}
