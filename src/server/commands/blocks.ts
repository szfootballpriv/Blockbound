import type { Rich } from '../../commands/rich';
import { RS_STATE, rsBlock, type RsOf } from '../../world/blocks';
import { COMMAND, DX, DY, DZ, wayOf } from '../../world/signals';
import type { GameServer, ServerPlayer } from '../GameServer';
import type { Mob } from '../mobs/Mob';
import { Being } from './beings';
import { MOST_LETTERS, MOST_WAIT, type CommandCell } from './cell';
import type { Source } from './source';

type State = RsOf<'command'>;
/** What a player sets on the screen of one. */
export interface Orders { command: string; track: boolean; mode?: State['mode']; conditional?: boolean; auto?: boolean; wait?: number }
/** Which way one looks that points each way (north, east, south, west; up and down count as east). */
const LOOK = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2, up: -Math.PI / 2, down: -Math.PI / 2 } as const;

/**
 * Command blocks (vanilla CommandBlock, CommandBlockEntity, BaseCommandBlock):
 * an impulse one runs once each time a signal arrives; a repeating one runs
 * every tick it is kept active; a chain one runs when the one that points
 * into it has run. None runs twice in a tick, which is also what stops a
 * chain that bites its own tail. On top of that each may be told to wait.
 */
export class CommandBlocks {
  constructor(private s: GameServer) {
    s.redstone.parts[COMMAND] = {
      tell: (x, y, z) => this.power(x, y, z),
      placed: (x, y, z, id) => {
        // (One in a chain needs no signal, unless it is told to; vanilla CommandBlock.automatic.)
        if ((RS_STATE[id] as State).mode === 'chain') this.at(x, y, z)!.auto = true;
        this.power(x, y, z);
      },
      tick: (x, y, z, id) => this.due(x, y, z, RS_STATE[id] as State),
    };
  }
  private at(x: number, y: number, z: number): CommandCell | null { return this.s.blockEntities.commandAt(x, y, z); }
  private get now(): number { return this.s.sim.time.game; }

  /** Is there a signal here, now? (vanilla setPoweredAndUpdate) */
  private power(x: number, y: number, z: number): void {
    const c = this.at(x, y, z)!, on = this.s.redstone.powered(x, y, z);
    if (on === c.powered) return;
    c.powered = on;
    this.s.blockEntities.markDirty(c);
    const st = RS_STATE[this.s.world.getBlock(x, y, z)] as State;
    if (on && !c.auto && st.mode !== 'chain') this.start(c, st);
  }
  /** It is to run, as soon as its wait is over. */
  private start(c: CommandCell, st: State): void {
    this.condition(c, st);
    const { redstone, world } = this.s, id = world.getBlock(c.x, c.y, c.z);
    if (!redstone.waits(c.x, c.y, c.z, id)) redstone.schedule(c.x, c.y, c.z, id, Math.max(1, st.mode === 'impulse' ? c.wait : 0));
  }
  /** Something about it has changed: one that is always active, or repeats while it has a signal, begins (vanilla setAutomatic, onModeSwitch). */
  woken(x: number, y: number, z: number): void {
    const c = this.at(x, y, z), st = RS_STATE[this.s.world.getBlock(x, y, z)] as State;
    if (c && st.mode !== 'chain' && (c.auto || (c.powered && st.mode === 'repeating'))) this.start(c, st);
    if (c) this.s.blockEntities.markDirty(c);
  }

  /** Did the one behind a conditional one succeed? */
  private condition(c: CommandCell, st: State): boolean {
    if (!st.conditional) return c.met = true;
    const d = wayOf(st.facing), behind = this.at(c.x - DX[d], c.y - DY[d], c.z - DZ[d]);
    return c.met = !!behind && behind.wins > 0;
  }

  /** The tick it asked for is here. */
  private due(x: number, y: number, z: number, st: State): void {
    const c = this.at(x, y, z)!, met = c.met;
    if (st.mode === 'chain') { if (c.auto || c.powered) this.link(c, st); this.told(c); this.chain(x, y, z, st); return; }
    if (st.mode === 'repeating') {
      this.condition(c, st);
      if (!c.powered && !c.auto && c.wait > 1) return; // (it lost its signal while it waited)
      if (c.powered || c.auto) this.s.redstone.schedule(x, y, z, this.s.world.getBlock(x, y, z), Math.max(1, c.wait));
    }
    if (met) { this.run(c, st); this.chain(x, y, z, st); } else if (st.conditional) c.wins = 0;
    this.told(c);
  }
  /** What a comparator reads from it may be another number. */
  private told(c: CommandCell): void { if (!c.removed) { this.s.redstone.outputChanged(c.x, c.y, c.z); this.s.blockEntities.markDirty(c); } }
  /** One of a chain has its turn; false: it has run in this tick already, and there the chain ends. */
  private link(c: CommandCell, st: State): boolean {
    if (this.condition(c, st)) { if (!this.run(c, st)) return false; } else if (st.conditional) c.wins = 0;
    return true;
  }
  /** On to those it points into (vanilla executeChain). */
  private chain(x: number, y: number, z: number, st: State): void {
    const { world, redstone } = this.s, passed = new Set<CommandCell>();
    let d = wayOf(st.facing);
    for (let left = this.s.gamerules.get('max_command_sequence_length'); left > 0; left--) {
      x += DX[d]; y += DY[d]; z += DZ[d];
      const id = world.getBlockOr(x, y, z, 0), next = RS_STATE[id], c = next?.kind === 'command' && next.mode === 'chain' ? this.at(x, y, z) : null;
      // (A ring of those that have nothing to do would go round for good.)
      if (!c || passed.has(c)) return;
      passed.add(c);
      const s = next as State;
      if (c.auto || c.powered) {
        // One that waits goes on with the chain when its time has come.
        if (c.wait > 0) { if (!redstone.waits(x, y, z, id)) redstone.schedule(x, y, z, id, c.wait); return; }
        if (!this.link(c, s)) return;
        this.told(c);
      }
      d = wayOf(s.facing);
    }
  }

  private run(c: CommandCell, st: State): boolean {
    const { commands } = this.s;
    return this.perform(c, () => commands.at(this.s, null, c.name ?? '@', c.x + 0.5, c.y + 0.5, c.z + 0.5, { yaw: LOOK[st.facing], block: `${c.x},${c.y},${c.z}` }));
  }
  /** Do what a command block, or a cart with one, is told to; false when it has done so in this very tick (vanilla BaseCommandBlock.performCommand). */
  private perform(c: CommandCell, from: () => Source): boolean {
    const { commands, gamerules } = this.s;
    if (c.last === this.now) return false;
    c.last = this.now;
    c.wins = 0;
    if (!c.command.trim() || !commands.blocks || !gamerules.get('command_blocks_work')) return true;
    c.out = null;
    let open = true;
    const note = (text: Rich): void => { if (open && c.track) c.out = [{ s: `[${clock()}] ` }, ...text].slice(0, 100); };
    commands.run({ ...from(), out: note, back: [(ok) => { if (ok) c.wins++; }] }, c.command);
    open = false;
    return true;
  }
  /** A cart with one goes over an activator rail that has a signal (vanilla MinecartCommandBlock). */
  cart(m: Mob): void {
    const c = m.cart!.cell!;
    this.perform(c, () => this.s.commands.at(this.s, new Being(this.s, m), c.name ?? m.displayName, m.x, m.y, m.z, { yaw: m.yaw, block: `cart ${m.id}` }));
    m.cart!.out = c.wins;
  }

  // --- Players ----------------------------------------------------------------------
  /** Only operators in Creative Mode have anything to do with them (vanilla canUseGameMasterBlocks). */
  allowed(p: ServerPlayer, say = true): boolean {
    const no = !this.s.commands.blocks || !this.s.gamerules.get('command_blocks_work') ? 'Command blocks are not enabled here' : p.gameMode !== 'creative' || p.rank < 2 ? 'Must be an opped player in creative mode' : null;
    if (no && say) p.send({ t: 'message', text: no });
    return !no;
  }
  /** Someone has clicked one: here is what it is told to do. */
  show(p: ServerPlayer, x: number, y: number, z: number): boolean {
    if (!this.allowed(p, p.rank >= 2 || p.gameMode === 'creative')) return false;
    const c = this.at(x, y, z)!, st = RS_STATE[this.s.world.getBlock(x, y, z)] as State;
    p.send({ t: 'commandBlock', x, y, z, command: c.command, track: c.track, ...(c.out && c.track ? { out: c.out } : {}), ...(c.name ? { name: c.name } : {}), mode: st.mode, conditional: st.conditional, auto: c.auto, wait: c.wait });
    return true;
  }
  showCart(p: ServerPlayer, m: Mob): boolean {
    if (!this.allowed(p, p.rank >= 2 || p.gameMode === 'creative')) return false;
    const c = m.cart!.cell!;
    p.send({ t: 'commandBlock', cart: m.id, x: Math.floor(m.x), y: Math.floor(m.y), z: Math.floor(m.z), command: c.command, track: c.track, ...(c.out && c.track ? { out: c.out } : {}), ...(c.name ? { name: c.name } : {}) });
    return true;
  }
  /** What someone has set on its screen. */
  set(p: ServerPlayer, c: CommandCell, o: Orders): void {
    c.command = o.command.replace(/[\n\r]/g, '').slice(0, MOST_LETTERS);
    c.wins = 0;
    c.track = o.track;
    if (!o.track) c.out = null;
    const { world, blockEntities } = this.s, id = world.getBlock(c.x, c.y, c.z), st = RS_STATE[id];
    if (blockEntities.cells.get(`${c.x},${c.y},${c.z}`) === c && st?.kind === 'command') {
      c.wait = Math.max(0, Math.min(MOST_WAIT, o.wait ?? 0));
      const to = rsBlock({ ...st, mode: o.mode ?? st.mode, conditional: o.conditional ?? st.conditional }), was = c.auto;
      if (to !== id) world.setBlock(c.x, c.y, c.z, to);
      c.auto = o.auto ?? false;
      if ((c.auto && !was) || st.mode !== (o.mode ?? st.mode)) this.woken(c.x, c.y, c.z);
      this.told(c);
    }
    if (c.command) p.send({ t: 'line', text: [{ s: `Command set: ${c.command}` }] });
  }
}
/** The time of day on the server's clock, as before the lines of a console. */
const clock = (): string => new Date().toTimeString().slice(0, 8);
