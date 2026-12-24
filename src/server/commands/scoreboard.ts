import { cleanRich, type Rich } from '../../commands/rich';
import type { ServerPlayer } from '../GameServer';

/** What makes a score go up by itself (vanilla ObjectiveCriteria), or nothing: `dummy`. */
export const CRITERIA = ['dummy', 'trigger', 'deathCount', 'playerKillCount', 'totalKillCount', 'health', 'food', 'air', 'armor', 'xp', 'level'] as const;
export type Criterion = (typeof CRITERIA)[number];
/** Those that only show how things are: nobody can set them. */
const SHOWN: Partial<Record<Criterion, (p: ServerPlayer) => number>> = {
  health: (p) => Math.ceil(p.stats.health + p.stats.absorption), food: (p) => p.stats.food, air: (p) => p.stats.air, armor: (p) => p.inventory.armorValue().defense, xp: (p) => p.stats.xp.total, level: (p) => p.stats.xp.level,
};
export interface Objective { name: string; criterion: Criterion; title: Rich }
export interface SavedScores { objectives: { name: string; criterion: string; title: Rich; scores: [string, number][] }[]; open?: [string, string][]; sidebar?: string }
export interface Sidebar { title: Rich; rows: [string, number][] }
/** Rows of the list at the side (vanilla shows fifteen). */
const ROWS = 15;

/** Objectives and what everyone has in them (vanilla Scoreboard). */
export class Scoreboard {
  private readonly objectives = new Map<string, Objective>();
  private readonly points = new Map<string, Map<string, number>>();
  /** Who may use `/trigger` on what, once. */
  private readonly open = new Set<string>();
  sidebar: string | null = null;
  /** Goes up with every change. */
  version = 0;

  constructor(saved?: SavedScores) {
    for (const o of Array.isArray(saved?.objectives) ? saved.objectives : []) {
      if (typeof o?.name !== 'string' || !o.name || !(CRITERIA as readonly string[]).includes(o.criterion)) continue;
      this.objectives.set(o.name, { name: o.name, criterion: o.criterion as Criterion, title: cleanRich(o.title, 256) });
      this.points.set(o.name, new Map((Array.isArray(o.scores) ? o.scores : []).filter((s) => Array.isArray(s) && typeof s[0] === 'string' && Number.isInteger(s[1]))));
    }
    for (const [o, n] of Array.isArray(saved?.open) ? saved.open : []) if (this.objectives.has(o)) this.open.add(`${o}|${n}`);
    if (saved?.sidebar && this.objectives.has(saved.sidebar)) this.sidebar = saved.sidebar;
  }
  save(): SavedScores | undefined {
    if (!this.objectives.size) return undefined;
    return {
      objectives: [...this.objectives.values()].map((o) => ({ ...o, scores: [...this.points.get(o.name)!] })),
      ...(this.open.size ? { open: [...this.open].map((k) => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)] as [string, string]; }) } : {}), ...(this.sidebar ? { sidebar: this.sidebar } : {}),
    };
  }

  list(): Objective[] { return [...this.objectives.values()]; }
  objective(name: string): Objective | undefined { return this.objectives.get(name); }
  add(name: string, criterion: Criterion, title: Rich): Objective | null {
    if (this.objectives.has(name)) return null;
    const o = { name, criterion, title };
    this.objectives.set(name, o); this.points.set(name, new Map());
    this.version++;
    return o;
  }
  remove(name: string): void {
    this.objectives.delete(name); this.points.delete(name);
    for (const k of this.open) if (k.startsWith(`${name}|`)) this.open.delete(k);
    if (this.sidebar === name) this.sidebar = null;
    this.version++;
  }
  retitle(name: string, title: Rich): void { this.objectives.get(name)!.title = title; this.version++; }
  readOnly(name: string): boolean { return !!SHOWN[this.objectives.get(name)!.criterion]; }

  get(holder: string, objective: string): number | undefined { return this.points.get(objective)?.get(holder); }
  set(holder: string, objective: string, value: number): void {
    const m = this.points.get(objective), v = value | 0;
    if (!m || m.get(holder) === v) return;
    m.set(holder, v);
    this.version++;
  }
  reset(holder: string, objective?: string): void {
    for (const [o, m] of this.points) if (!objective || o === objective) { if (m.delete(holder)) this.version++; this.open.delete(`${o}|${holder}`); }
  }
  /** Everyone who has any score. */
  names(): string[] { const out = new Set<string>(); for (const m of this.points.values()) for (const k of m.keys()) out.add(k); return [...out]; }
  of(holder: string): [Objective, number][] { return [...this.points].flatMap(([o, m]) => (m.has(holder) ? [[this.objectives.get(o)!, m.get(holder)!] as [Objective, number]] : [])); }

  enable(holder: string, objective: string): boolean { const k = `${objective}|${holder}`; if (this.open.has(k)) return false; this.open.add(k); if (this.get(holder, objective) === undefined) this.set(holder, objective, 0); return true; }
  enabled(holder: string, objective: string): boolean { return this.open.has(`${objective}|${holder}`); }
  use(holder: string, objective: string): boolean { return this.open.delete(`${objective}|${holder}`); }

  show(objective: string | null): void { this.sidebar = objective; this.version++; }
  /** The list at the side: the most first. */
  view(): Sidebar | null {
    const o = this.sidebar ? this.objectives.get(this.sidebar) : undefined;
    if (!o) return null;
    const rows = [...this.points.get(o.name)!].filter(([n]) => !n.startsWith('#')).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, ROWS);
    return rows.length ? { title: o.title, rows } : null;
  }

  /** One more of something that is counted. */
  count(p: ServerPlayer, what: 'deathCount' | 'playerKillCount' | 'totalKillCount'): void {
    for (const o of this.objectives.values()) if (o.criterion === what) this.set(p.name, o.name, (this.get(p.name, o.name) ?? 0) + 1);
  }
  /** Scores that show how someone is. */
  tick(players: Iterable<ServerPlayer>): void {
    const shown = [...this.objectives.values()].filter((o) => SHOWN[o.criterion]);
    if (shown.length) for (const p of players) for (const o of shown) this.set(p.name, o.name, SHOWN[o.criterion]!(p));
  }
}
