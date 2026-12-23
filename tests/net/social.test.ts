import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../server/db';
import { clean, decent } from '../../server/filter';
import type { SocialState } from '../../src/net/wire';
import { refusal, testApp } from './app';
import { NetPlayer, until, wait } from './player';

let app: Awaited<ReturnType<typeof testApp>>, a: NetPlayer, b: NetPlayer, c: NetPlayer;
beforeAll(async () => { app = await testApp(); [a, b, c] = await Promise.all(['Alma', 'Bert', 'Cleo'].map((n) => NetPlayer.signUp(app.url, n))); });
afterAll(() => app.stop());
const state = (n: NetPlayer) => n.ask<SocialState>('friends');
const chats = (n: NetPlayer) => n.notice('chat').map((x) => `${x.scope}:${x.from}:${x.text}`);

describe('friends', () => {
  it('ask, accept, see each other come and go, part', async () => {
    await a.ask('friend', { username: 'bert' });
    expect((await until(() => b.notice('social').at(-1)?.state.friends[0]))).toMatchObject({ username: 'Alma', status: 'asks', online: false });
    expect(await refusal(a.ask('friend', { username: 'Bert' }))).toBe('bad');
    expect(await refusal(c.ask('accept', { username: 'Alma' }))).toBe('missing');
    await b.ask('accept', { username: 'Alma' });
    await until(() => a.notice('social').at(-1)?.state.friends[0]?.status === 'friend');
    expect((await state(a)).friends[0]).toMatchObject({ username: 'Bert', online: true });
    const s = await b.ask('createServer', { name: 'Berts place', visibility: 'public', rules: { difficulty: 'peaceful' } });
    await b.join(s.id, { view: 2 });
    await until(() => a.notice('social').at(-1)?.state.friends[0]?.server?.name === 'Berts place');
    await a.join(s.id, { view: 2 }); // joining a friend's server
    await a.leave();
    // Whoever hides where they are is not seen.
    await b.ask('profile', { privacy: { presence: 'nobody' } });
    await until(() => a.notice('social').at(-1)?.state.friends[0]?.online === false);
    expect((await state(a)).friends[0].server).toBeUndefined();
    await b.ask('profile', { privacy: { presence: 'friends' } });
    const again = await b.again(app.url);
    b.stop(); b = again;
    await until(() => a.notice('social').at(-1)?.state.friends[0]?.online === true);
    b.close();
    await until(() => a.notice('social').at(-1)?.state.friends[0]?.online === false);
    const f = (await state(a)).friends[0]; // an offline friend is still one
    expect(f.status).toBe('friend');
    expect(f.lastPlayed).toBeGreaterThan(0);
    b = await b.again(app.url);
    await a.ask('unfriend', { username: 'Bert' });
    expect((await state(b)).friends).toEqual([]);
    await a.ask('friend', { username: 'Bert' });
    await b.ask('friend', { username: 'Alma' }); // asking back is saying yes
    expect((await state(a)).friends[0].status).toBe('friend');
  }, 20_000);

  it('invitations: accepted, declined, and only from those one lets', async () => {
    const s = await a.ask('createServer', { name: 'Alma alone', rules: { difficulty: 'peaceful' } });
    expect(await refusal(a.ask('invite', { id: s.id, username: 'Cleo' }))).toBe('denied');
    await a.ask('invite', { id: s.id, username: 'Bert' });
    const i = await until(() => b.notice('invite').at(-1)?.invite);
    expect(i).toMatchObject({ from: 'Alma', kind: 'server', server: { name: 'Alma alone' } });
    expect(await refusal(c.ask('answer', { invite: i.id, yes: true }))).toBe('missing'); // someone else's
    await b.ask('answer', { invite: i.id, yes: false });
    expect(await refusal(b.join(s.id))).toBe('denied');
    await until(() => a.notice('system').some((n) => n.text.includes('declined')));
    await a.ask('invite', { id: s.id, username: 'Bert' });
    const j = await until(() => b.notice('invite').at(-1)!.invite.id !== i.id && b.notice('invite').at(-1)!.invite);
    expect(await b.ask('answer', { invite: j.id, yes: true })).toEqual({ server: s.id });
    await b.join(s.id, { view: 2 });
    await b.leave();
  }, 15_000);

  it('blocking: no messages, no invitations, no friend requests, and nobody is told', async () => {
    await c.ask('profile', { privacy: { messages: 'everyone' } });
    await a.ask('chat', { scope: 'private', to: 'Cleo', text: 'hello Cleo' });
    await until(() => chats(c).includes('private:Alma:hello Cleo'));
    await c.ask('block', { username: 'Alma' });
    expect(await refusal(a.ask('chat', { scope: 'private', to: 'Cleo', text: 'are you there' }))).toBe('denied');
    expect(await refusal(a.ask('friend', { username: 'Cleo' }))).toBe(null); // looks like any unanswered one
    expect((await state(c)).friends).toEqual([]);
    expect((await state(c)).blocked).toEqual(['Alma']);
    await c.ask('unblock', { username: 'Alma' });
    await a.ask('chat', { scope: 'private', to: 'Cleo', text: 'back again' });
    await until(() => chats(c).includes('private:Alma:back again'));
  });

  it('messages between friends wait for the one who is away, and are nobody else\'s to read', async () => {
    type Line = { mine: boolean; text: string };
    const talk = async (n: NetPlayer, username: string) => (await n.ask<Line[]>('talk', { username })).map((l) => `${l.mine ? '>' : '<'} ${l.text}`);
    const e = await NetPlayer.signUp(app.url, 'Emil'), f = await NetPlayer.signUp(app.url, 'Fritz');
    expect(await refusal(e.ask('talk', { username: 'Fritz' }))).toBe('denied'); // not friends
    await e.ask('friend', { username: 'Fritz' }); await f.ask('accept', { username: 'Emil' });
    f.close();
    await until(async () => (await state(e)).friends[0].online === false);
    await e.ask('chat', { scope: 'private', to: 'Fritz', text: 'are you there?' });
    await e.ask('chat', { scope: 'private', to: 'Fritz', text: 'oh shit, no' });
    const g = await f.again(app.url);
    expect((await state(g)).unread).toEqual({ Emil: 2 });
    expect(await talk(g, 'Emil')).toEqual(['< are you there?', '< oh ****, no']);
    expect((await state(g)).unread).toEqual({});
    await g.ask('chat', { scope: 'private', to: 'Emil', text: 'now I am' });
    await until(() => chats(e).includes('private:Fritz:now I am'));
    await until(() => e.notice('social').at(-1)?.state.unread?.Fritz === 1);
    expect(await talk(e, 'Fritz')).toEqual(['> are you there?', '> oh ****, no', '< now I am']);
    expect(await refusal(c.ask('talk', { username: 'Fritz' }))).toBe('denied');
    // Blocked: nothing more arrives, and what was written is out of reach.
    await g.ask('block', { username: 'Emil' });
    expect(await refusal(e.ask('chat', { scope: 'private', to: 'Fritz', text: 'hey' }))).toBe('denied');
    expect(await refusal(e.ask('talk', { username: 'Fritz' }))).toBe('denied');
    // A deleted account takes its messages with it.
    await e.ask('deleteAccount', { password: 'Emil-secret-1' });
    expect((await (app.hub as unknown as { db: Db }).db.all('SELECT id FROM messages')).length).toBe(0);
    g.close();
  }, 15_000);

  it('parties: made, joined, talked in, led, left', async () => {
    await a.ask('partyInvite', { username: 'Bert' });
    const i = await until(() => b.notice('invite').at(-1)?.invite.kind === 'party' && b.notice('invite').at(-1)!.invite);
    await b.ask('answer', { invite: i.id, yes: true });
    await a.ask('partyInvite', { username: 'Cleo' });
    const j = await until(() => c.notice('invite').at(-1)?.invite);
    expect((await state(a)).party).toMatchObject({ leader: 'Alma', invited: ['Cleo'], members: [{ username: 'Alma', online: true }, { username: 'Bert', online: true }] });
    await c.ask('answer', { invite: j.id, yes: true });
    await b.ask('chat', { scope: 'party', text: 'where to?' });
    await until(() => chats(a).includes('party:Bert:where to?') && chats(c).includes('party:Bert:where to?'));
    expect(await refusal(b.ask('partyRemove', { username: 'Cleo' }))).toBe('denied');
    await a.ask('partyRemove', { username: 'Cleo' });
    expect((await state(c)).party).toBe(null);
    expect(await refusal(c.ask('chat', { scope: 'party', text: 'hey' }))).toBe('bad');
    const d = await NetPlayer.signUp(app.url, 'Dora');
    await d.ask('profile', { privacy: { messages: 'everyone' } });
    await a.ask('partyInvite', { username: 'Dora' });
    await d.ask('answer', { invite: (await until(() => d.notice('invite')[0])).invite.id, yes: true });
    await a.ask('partyLeave');
    expect((await state(b)).party).toMatchObject({ leader: 'Bert' });
    d.close(); // gone: a party of one is none
    await until(() => b.notice('social').at(-1)?.state.party === null);
  }, 15_000);
});

describe('chat', () => {
  it('goes to everyone on the server and to nobody else; joining and leaving are told', async () => {
    const s = await a.ask('createServer', { name: 'Chatterbox', visibility: 'public', rules: { difficulty: 'peaceful' } });
    await a.join(s.id, { view: 2 }); await b.join(s.id, { view: 2 });
    await until(() => a.notice('system').some((n) => n.text === 'Bert joined the game'));
    const before = c.notice('chat').length;
    await a.ask('chat', { text: '  hello <b>all</b> \u202e ' });
    await until(() => chats(b).includes('server:Alma:hello <b>all</b>'));
    expect(b.notice('chat').at(-1)!.role).toBe('owner');
    await wait(100);
    expect(c.notice('chat').length).toBe(before);
    expect(await refusal(c.ask('chat', { text: 'let me in' }))).toBe('bad');
    // Foul words are starred out, except for whoever turned that off.
    await b.ask('profile', { filter: false });
    await a.ask('chat', { text: 'oh shit' });
    await until(() => chats(b).includes('server:Alma:oh shit') && chats(a).includes('server:Alma:oh ****'));
    // Muted by an administrator.
    await a.ask('silence', { id: s.id, username: 'Bert', minutes: 10 });
    expect(await refusal(b.ask('chat', { text: 'why?' }))).toBe('denied');
    await a.ask('silence', { id: s.id, username: 'Bert', minutes: 0 });
    // Muted by one player for themselves.
    await a.ask('block', { username: 'Bert' });
    await b.ask('chat', { text: 'can you hear me' });
    await until(() => chats(b).includes('server:Bert:can you hear me'));
    await wait(100);
    expect(chats(a)).not.toContain('server:Bert:can you hear me');
    await a.ask('unblock', { username: 'Bert' });
    // A report reaches whoever runs the server, with what was said.
    await a.ask('report', { username: 'Bert', reason: 'spoiling the story' });
    const r = await a.ask('reports', { id: s.id });
    expect(r[0]).toMatchObject({ by: 'Alma', about: 'Bert', reason: 'spoiling the story' });
    await a.ask('reportDone', { id: s.id, report: r[0].id });
    expect(await a.ask('reports', { id: s.id })).toEqual([]);
    await b.leave();
    await until(() => a.notice('system').some((n) => n.text === 'Bert left the game'));
    const out: (string | null)[] = [];
    for (let i = 0; i < 9; i++) out.push(await refusal(a.ask('chat', { text: `line ${i}` })));
    expect(out).toContain('slow');
    await a.leave();
  }, 20_000);

  it('the filter knows foul from innocent', () => {
    expect(clean('oh shit, what an ass! (crap)')).toBe('oh ****, what an ***! (crap)'.replace('(crap)', '*****)'));
    for (const w of ['fuck', 'FUCKING', 'sh1t', 'f.u.c.k', 'f u c k', 'fuuuuck', 'b!tch', 'ass', 'a$$hole']) expect(clean(`you ${w} there`), w).toMatch(/\*/);
    for (const w of ['class', 'pass the grass', 'Scunthorpe', 'assassin', 'cocktail', 'peacock', 'therapist', 'spices', 'shitake', 'button', 'title', 'analysis', 'document', 'a b c d', 'I am at x: 10 y: 20']) expect(clean(w), w).toBe(w);
    for (const n of ['Grass_Master', 'Classic', 'Assassin99', 'Dickens', 'Hancock']) expect(decent(n), n).toBe(true);
    for (const n of ['FuckYou', 'xXshitXx', 'big_ass', 'NiceTits']) expect(decent(n), n).toBe(false);
  });
});
