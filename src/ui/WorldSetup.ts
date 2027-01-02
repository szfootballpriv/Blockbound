import { BIOMES, biomeById } from '../world/biomes';
import { BLOCKS } from '../world/blocks';
import { GAME_RULES, RULE_NAMES, type RuleName } from '../game/gamerules';
import { FLAT_PRESETS, OWN_LAYERS, WORLD_KINDS, landNumber, readLayers, variantOf, writeLayers, type WorldKind } from '../world/gen/variants';
import { esc } from './Menus';

/** What may be chosen of a new world besides its name, seed, mode and difficulty. */
export interface WorldChoice {
  /** Kind and structures, as landNumber puts them, without the version of the generator. */
  land: number;
  /** The layers of a superflat world of one's own. */
  layers?: string;
  bonusChest: boolean;
  rules: Partial<Record<RuleName, boolean | number>>;
}
export const KIND_NAMES: Record<WorldKind, string> = { default: 'Default', flat: 'Superflat', large: 'Large Biomes', amplified: 'AMPLIFIED', single: 'Single Biome', debug: 'Debug Mode' };
/** The biomes an Overworld can be made of. */
const LANDS = BIOMES.filter((b) => !['nether', 'end', 'cave'].includes(b.category) && b.name !== 'blockbound:the_void').sort((a, b) => a.displayName.localeCompare(b.displayName));
const GROUPS: Record<string, string> = { player: 'Player', mobs: 'Mobs', spawning: 'Spawning', drops: 'Drops', updates: 'World Updates', chat: 'Chat', misc: 'Miscellaneous' };

/**
 * The more particular choices for a new world: its kind, superflat presets and
 * layers, the one biome, structures, the bonus chest and the game rules
 * (vanilla CreateWorldScreen's World and More tabs). `form` is hidden while
 * one of the lists is open, so nothing typed there is lost.
 */
export class WorldSetup {
  private kind: WorldKind = 'default';
  private preset = 1;
  private own = '';
  private biome = BIOMES.find((b) => b.name === 'blockbound:plains')!.id;
  private structures = true;
  private bonus = false;
  readonly rules: WorldChoice['rules'] = {};
  private readonly page = document.createElement('div');

  constructor(private readonly root: HTMLElement, private readonly form: HTMLElement, private readonly more: { bonus: boolean; rules: boolean; debug: boolean }) {
    this.page.className = 'setup-page hidden';
    root.append(this.page);
    this.on('worldType', (e) => {
      const all = WORLD_KINDS.filter((k) => k !== 'debug' || (this.more.debug && ((e as MouseEvent).altKey || this.kind === 'debug')));
      this.kind = all[(all.indexOf(this.kind) + 1) % all.length];
      this.draw();
    });
    this.on('customize', () => (this.kind === 'flat' ? this.presets() : this.biomes()));
    this.on('structures', () => { this.structures = !this.structures; this.draw(); });
    this.on('bonusChest', () => { this.bonus = !this.bonus; this.draw(); });
    this.on('gameRules', () => this.ruleList());
    this.draw();
  }
  /** The buttons, for the form. */
  static buttons(more: { bonus: boolean; rules: boolean }): string {
    return `<div class="btn-row"><button class="btn half" data-action="worldType"></button><button class="btn half" data-action="structures"></button></div>
      <button class="btn hidden" data-action="customize"></button>
      ${more.bonus || more.rules ? `<div class="btn-row">${more.bonus ? '<button class="btn half" data-action="bonusChest"></button>' : ''}${more.rules ? '<button class="btn half" data-action="gameRules">Game Rules...</button>' : ''}</div>` : ''}`;
  }
  get choice(): WorldChoice {
    const flat = this.kind === 'flat', plain = flat && this.preset === 1 && !this.structures;
    return {
      // (A plain superflat world without villages is the one there always was.)
      land: landNumber(0, this.kind, flat ? (plain ? 0 : this.preset) : this.kind === 'single' ? this.biome : 0, !this.structures && !plain),
      ...(flat && this.preset === OWN_LAYERS ? { layers: this.own } : {}), bonusChest: this.bonus, rules: this.rules,
    };
  }
  /** The choices a world was made with. */
  copy(w: { generator?: number; explored?: string; commands?: { rules?: Record<string, boolean | number> } }): void {
    const v = variantOf(w.generator);
    this.kind = v.kind;
    this.structures = !v.bare && !(v.kind === 'flat' && !v.which);
    if (v.kind === 'flat') { this.preset = v.which || 1; if (v.which === OWN_LAYERS) this.own = w.explored ?? ''; }
    if (v.kind === 'single') this.biome = v.which;
    Object.assign(this.rules, w.commands?.rules);
    this.draw();
  }
  private on(action: string, fn: (e: Event) => void): void { this.form.querySelector(`[data-action=${action}]`)?.addEventListener('click', fn); }
  private draw(): void {
    const put = (action: string, text: string) => { const b = this.form.querySelector(`[data-action=${action}]`); if (b) b.textContent = text; };
    put('worldType', `World Type: ${KIND_NAMES[this.kind]}`);
    put('structures', `Structures: ${this.structures ? 'ON' : 'OFF'}`);
    put('bonusChest', `Bonus Chest: ${this.bonus ? 'ON' : 'OFF'}`);
    put('customize', `Customize: ${this.kind === 'flat' ? (this.preset === OWN_LAYERS ? 'My Own Layers' : FLAT_PRESETS[this.preset - 1].name) : biomeById(this.biome).displayName}`);
    this.form.querySelector('[data-action=customize]')?.classList.toggle('hidden', this.kind !== 'flat' && this.kind !== 'single');
  }
  private open(html: string): void { this.page.innerHTML = html; this.form.classList.add('hidden'); this.page.classList.remove('hidden'); this.root.scrollTop = 0; this.page.querySelector('[data-action=done]')!.addEventListener('click', () => this.close()); }
  private close(): void { this.page.classList.add('hidden'); this.form.classList.remove('hidden'); this.draw(); }

  private biomes(): void {
    this.open(`<h2>Select a biome</h2><div class="world-list" data-list>${LANDS.map((b) => `<div class="world-entry${b.id === this.biome ? ' selected' : ''}" role="button" tabindex="0" data-biome="${b.id}"><div class="name">${esc(b.displayName)}</div></div>`).join('')}</div><button class="btn" data-action="done">Done</button>`);
    for (const e of this.page.querySelectorAll<HTMLElement>('[data-biome]')) e.addEventListener('click', () => { this.page.querySelector('.selected')?.classList.remove('selected'); e.classList.add('selected'); this.biome = Number(e.dataset.biome); });
    this.page.querySelector('.selected')?.scrollIntoView({ block: 'center' });
  }

  private presets(): void {
    const about = (n: number) => FLAT_PRESETS[n - 1].layers.slice().reverse().map(([id, k]) => `${k > 1 ? `${k} ` : ''}${BLOCKS[id].displayName}`).join(', ') || 'Nothing but a platform of stone';
    this.open(`<h2>Superflat Customization</h2>
      <div class="world-list" data-list>${FLAT_PRESETS.map((f, i) => `<div class="world-entry" role="button" tabindex="0" data-preset="${i + 1}"><div class="name">${esc(f.name)}</div><div class="meta">${esc(about(i + 1))}</div></div>`).join('')}</div>
      <div class="field"><label for="flat-layers">Or layers of your own, from the lowest up; then the biome</label><input id="flat-layers" type="text" maxlength="600" autocomplete="off" spellcheck="false"><div class="hint" data-said></div></div>
      <button class="btn" data-action="done">Done</button>`);
    const input = this.page.querySelector('input')!, said = this.page.querySelector<HTMLElement>('[data-said]')!;
    const mark = () => { for (const e of this.page.querySelectorAll<HTMLElement>('[data-preset]')) e.classList.toggle('selected', Number(e.dataset.preset) === this.preset); };
    const now = () => { mark(); input.value = this.preset === OWN_LAYERS ? this.own : writeLayers(FLAT_PRESETS[this.preset - 1]).replaceAll('minecraft:', ''); said.textContent = ''; };
    for (const e of this.page.querySelectorAll<HTMLElement>('[data-preset]')) e.addEventListener('click', () => { this.preset = Number(e.dataset.preset); now(); });
    input.addEventListener('keydown', (e) => e.stopPropagation());
    input.addEventListener('input', () => {
      const plan = readLayers(input.value);
      said.textContent = plan ? `${plan.layers.reduce((n, [, k]) => n + k, 0)} layers, ${biomeById(plan.biome).displayName}` : 'That cannot be read, for example: bedrock,2*dirt,grass_block;plains';
      if (plan) { this.own = input.value.trim(); this.preset = OWN_LAYERS; mark(); }
    });
    now();
  }

  private ruleList(): void {
    const row = (n: RuleName) => {
      const d = GAME_RULES[n], v = this.rules[n] ?? d.is;
      return `<div class="rule-row"><span class="grow">${esc(d.tell)}<small>${n}</small></span>${typeof d.is === 'boolean' ? `<button class="btn tiny" data-rule="${n}">${v ? 'ON' : 'OFF'}</button>` : `<input type="number" data-rule="${n}" value="${v}" min="${(d as { min: number }).min}" max="${(d as { max: number }).max}" aria-label="${esc(d.tell)}">`}</div>`;
    };
    this.open(`<h2>Game Rules</h2><div class="world-list" data-list>${Object.entries(GROUPS).map(([g, name]) => `<h3>${name}</h3>${RULE_NAMES.filter((n) => GAME_RULES[n].group === g).map(row).join('')}`).join('')}</div>
      <div class="btn-row"><button class="btn half" data-action="reset">Reset to Defaults</button><button class="btn half" data-action="done">Done</button></div>`);
    const set = (n: RuleName, v: boolean | number) => { if (v === GAME_RULES[n].is) delete this.rules[n]; else this.rules[n] = v; };
    for (const b of this.page.querySelectorAll<HTMLButtonElement>('button[data-rule]')) b.addEventListener('click', () => { const n = b.dataset.rule as RuleName, v = !(this.rules[n] ?? GAME_RULES[n].is); set(n, v); b.textContent = v ? 'ON' : 'OFF'; });
    for (const i of this.page.querySelectorAll<HTMLInputElement>('input[data-rule]')) {
      i.addEventListener('keydown', (e) => e.stopPropagation());
      i.addEventListener('change', () => { const n = i.dataset.rule as RuleName, d = GAME_RULES[n] as { is: number; min: number; max: number }, v = Math.max(d.min, Math.min(d.max, Math.round(Number(i.value)))); set(n, Number.isFinite(v) ? v : d.is); i.value = String(this.rules[n] ?? d.is); });
    }
    this.page.querySelector('[data-action=reset]')!.addEventListener('click', () => { for (const k of RULE_NAMES) delete this.rules[k]; this.ruleList(); });
  }
}
