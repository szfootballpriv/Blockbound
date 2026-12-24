import { afterAll, beforeAll, expect, it } from 'vitest';
import { refusal, testApp } from './app';
import { NetPlayer, until, wait } from './player';
import { plain } from '../../src/commands/rich';

let app: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => { app = await testApp(); });
afterAll(() => app.stop());

const people = (...names: string[]) => Promise.all(names.map((n) => NetPlayer.signUp(app.url, n)));
const told = (n: NetPlayer) => n.of('line').map((m) => plain(m.text));
/** Type a command, and wait for the line it is answered with. */
async function say(n: NetPlayer, text: string, answer: RegExp): Promise<string> {
  const from = told(n).length;
  n.now({ t: 'command', text });
  return until(() => told(n).slice(from).find((l) => answer.test(l)), 4000, `${text} to be answered with ${answer} (got ${JSON.stringify(told(n).slice(from))})`);
}
const NONE = /Unknown or incomplete command/;

it('owner, administrator and member may each do what is theirs, and what the owner says counts at once', async () => {
  const [boss, adm, kid] = await people('Boss_1', 'Admin_1', 'Kid_1');
  const s = await boss.ask('createServer', { name: 'Orders', visibility: 'public', flat: true, rules: { difficulty: 'peaceful' } });
  for (const n of [boss, adm, kid]) await n.join(s.id);
  await until(() => kid.sees(boss));

  // A member: only what everyone may.
  await say(kid, '/gamemode creative', NONE);
  await say(kid, '/time set noon', NONE);
  await say(kid, '/tp Kid_1 0 100 0', NONE);
  await say(kid, '/list', /There are 3 of a max of \d+ players online/);
  await say(kid, '/msg Admin_1 hello', /You whisper to Admin_1: hello/);
  await until(() => told(adm).includes('Kid_1 whispers to you: hello'));
  expect(told(boss).some((l) => l.includes('hello'))).toBe(false);
  expect(kid.mode).toBe('survival');

  // The owner makes one of them an operator; it is the role that the server's screens show.
  await say(boss, '/op Admin_1', /Made Admin_1 a server operator/);
  await until(() => adm.notice('role').some((r) => r.role === 'admin'));
  expect((await boss.ask('members', { id: s.id })).find((m: { username: string }) => m.username === 'Admin_1').role).toBe('admin');
  await say(adm, '/gamemode creative Kid_1', /Set Kid_1's game mode to Creative Mode/);
  await until(() => kid.mode === 'creative');
  await say(adm, '/gamemode survival Kid_1', /Survival/);
  await say(adm, '/give Kid_1 diamond 3', /Gave 3 \[Diamond\] to Kid_1/);
  await until(() => kid.count('blockbound:diamond') === 3);
  await until(() => told(boss).some((l) => /^\[Admin_1: Gave 3/.test(l))); // operators hear of it
  expect(told(kid).some((l) => l.startsWith('[Admin_1'))).toBe(false);
  await say(adm, '/op Kid_1', /Only the owner/);
  await say(adm, '/kick Boss_1', /Only the owner/);

  // One rule list: the commands' and the settings screen's.
  await say(adm, '/gamerule pvp false', /pvp/);
  await wait(200);
  expect((await boss.ask('server', { id: s.id })).rules.pvp).toBe(false);
  await say(adm, '/difficulty hard', /Hard/);
  await wait(200);
  expect((await boss.ask('server', { id: s.id })).rules.difficulty).toBe('hard');
  const rules = (await boss.ask('server', { id: s.id })).rules;
  await boss.ask('editServer', { id: s.id, rules: { ...rules, keepInventory: true } });
  await say(adm, '/gamerule keep_inventory', /true/);

  // The owner decides who may use a command, and nobody else.
  const now = { ...rules, keepInventory: true, commands: { give: 'owner', time: 'everyone' } };
  expect(await refusal(adm.ask('editServer', { id: s.id, rules: now }))).toBe('denied');
  await boss.ask('editServer', { id: s.id, rules: now });
  await say(adm, '/give @s dirt', NONE);
  await say(kid, '/time set 1000', /Set the time to 1000/);
  await say(boss, '/give @s dirt', /Gave 1 \[Dirt\]/);

  // Suggestions are the server's, by what one may.
  kid.now({ t: 'suggest', text: '/g', id: 7 });
  await wait(300);
  const words = (n: NetPlayer) => (n.of('suggestions').at(-1)?.list ?? []).map((x) => x[0]);
  expect(words(kid)).not.toContain('gamemode');
  adm.now({ t: 'suggest', text: '/g', id: 8 });
  await until(() => words(adm).includes('gamemode'));

  // Out, banned, back in.
  await say(adm, '/kick Kid_1 too loud', /Kicked Kid_1: too loud/);
  await until(() => kid.notice('left' as never).length || kid.notices.some((n) => JSON.stringify(n).includes('too loud')));
  await kid.join(s.id);
  await say(adm, '/ban Kid_1 enough', /Banned Kid_1: enough/);
  await wait(100);
  expect(await refusal(kid.join(s.id))).toBe('banned');
  await say(adm, '/banlist', /There are 1 ban/);
  await say(adm, '/pardon Kid_1', /Unbanned Kid_1/);
  await kid.join(s.id);

  // Blocked and muted people do not get through with /msg either.
  await adm.ask('block', { username: 'Kid_1' });
  await say(kid, '/msg Admin_1 psst', /cannot be reached/);
  await boss.ask('silence', { id: s.id, username: 'Kid_1', minutes: 5 });
  await say(kid, '/msg Boss_1 psst', /muted/);
  expect([...told(adm), ...told(boss)].some((l) => l.includes('psst'))).toBe(false);

  await say(boss, '/deop Admin_1', /no longer a server operator/);
  await say(adm, '/gamemode creative', NONE);
}, 60_000);

it('command blocks: operators in Creative set them up, everyone sees what they do, and the owner can have them off', async () => {
  const [boss, kid] = await people('Boss_3', 'Kid_3');
  const s = await boss.ask('createServer', { name: 'Blocks', visibility: 'public', flat: true, rules: { mode: 'creative', difficulty: 'peaceful' } });
  await boss.join(s.id); await kid.join(s.id);
  await until(() => kid.sees(boss));
  const x = Math.floor(boss.p.x) + 1, y = Math.floor(boss.p.y), z = Math.floor(boss.p.z), room = app.room(s.id), cell = () => room.server.blockEntities.commandAt(x, y, z)!;
  await say(boss, `/setblock ${x} ${y} ${z} repeating_command_block`, /Changed the block/);
  await until(() => kid.world.getBlock(x, y, z) === room.server.world.getBlock(x, y, z));
  boss.now({ t: 'placeBlock', x, y, z, face: 2 });
  const shown = await until(() => boss.of('commandBlock').at(-1));
  expect(shown).toMatchObject({ x, y, z, command: '', mode: 'repeating' });
  boss.now({ t: 'setCommand', x, y, z, command: `setblock ${x} ${y + 2} ${z} gold_block`, track: true, mode: 'repeating', conditional: false, auto: true, wait: 0 });
  await until(() => kid.world.getBlock(x, y + 2, z) !== 0);
  // Someone who is no operator: neither looks into it, nor changes it, nor takes it away.
  kid.now({ t: 'placeBlock', x, y, z, face: 2 });
  kid.now({ t: 'setCommand', x, y, z, command: 'kill @a', track: true });
  kid.now({ t: 'breakBlock', x, y, z });
  await wait(300);
  expect(kid.of('commandBlock').length).toBe(0);
  expect(cell().command).toContain('gold_block');
  await until(() => kid.world.getBlock(x, y, z) === room.server.world.getBlock(x, y, z));
  // Off: nothing runs, and not even the owner opens one; on again, it goes on.
  const { rules } = await boss.ask('server', { id: s.id });
  await boss.ask('editServer', { id: s.id, rules: { ...rules, commandBlocks: false } });
  await say(boss, `/setblock ${x} ${y + 2} ${z} air`, /Changed the block/);
  await wait(400);
  expect(room.server.world.getBlock(x, y + 2, z)).toBe(0);
  boss.now({ t: 'placeBlock', x, y, z, face: 2 });
  await wait(200);
  expect(boss.of('commandBlock').length).toBe(1);
  await boss.ask('editServer', { id: s.id, rules: { ...rules, commandBlocks: true } });
  await until(() => kid.world.getBlock(x, y + 2, z) !== 0);
  // And after the server was off.
  await boss.leave(); await kid.leave();
  await boss.ask('stopServer', { id: s.id }); await boss.ask('startServer', { id: s.id });
  await boss.join(s.id);
  await say(boss, `/setblock ${x} ${y + 2} ${z} air`, /Changed the block/);
  await until(() => boss.world.getBlock(x, y + 2, z) !== 0, 5000, 'it to go on after a restart');
}, 60_000);

it('commands work on what everyone sees, across dimensions, and rules, scores and tags are there after a restart of the server', async () => {
  const [boss, two] = await people('Boss_2', 'Mate_2');
  const s = await boss.ask('createServer', { name: 'Kept', visibility: 'public', flat: true, rules: { difficulty: 'peaceful' } });
  await boss.join(s.id); await two.join(s.id);
  await until(() => two.sees(boss));
  const x = Math.floor(boss.p.x), z = Math.floor(boss.p.z), y = Math.floor(boss.p.y);
  await say(boss, `/fill ${x + 2} ${y} ${z} ${x + 5} ${y + 2} ${z} gold_block`, /Successfully filled 12/);
  await until(() => [2, 3, 4, 5].every((d) => two.world.getBlock(x + d, y + 1, z) === boss.world.getBlock(x + 2, y, z) && two.world.getBlock(x + d, y + 1, z) !== 0));
  await say(boss, '/summon cow ~ ~ ~3', /Summoned new Cow/);
  await until(() => [...two.mobs.values()].some((m) => m.type === 'cow'));
  await say(boss, '/title @a title "Hello"', /Showing new title/);
  await until(() => two.of('title').length);
  await say(boss, '/gamerule advance_time false', /advance_time/);
  await say(boss, '/scoreboard objectives add kills dummy', /kills/);
  await say(boss, '/scoreboard players set Mate_2 kills 7', /7/);
  await say(boss, '/tag Mate_2 add red', /red/);
  await say(boss, '/tp Mate_2 ~20 ~ ~', /Teleported Mate_2/);
  await until(() => Math.abs(two.p.x - boss.p.x - 20) < 1.5, 5000, 'the other one to arrive');
  await say(boss, '/execute in the_nether run tp Mate_2 0 90 0', /Teleported Mate_2/);
  await until(() => two.world.dimension.id.endsWith('the_nether') && !two.away, 15_000, 'the Nether');
  await say(boss, '/execute in overworld run tp Mate_2 @s', /Teleported Mate_2/);
  await until(() => two.world.dimension.id.endsWith('overworld') && !two.away, 15_000, 'the way back');
  await boss.leave(); await two.leave();
  await boss.ask('stopServer', { id: s.id });
  await boss.ask('startServer', { id: s.id });
  await boss.join(s.id); await two.join(s.id);
  await say(boss, '/gamerule advance_time', /false/);
  await say(boss, '/scoreboard players get Mate_2 kills', /has 7/);
  await say(boss, '/tag Mate_2 list', /red/);
}, 60_000);
