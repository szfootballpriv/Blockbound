import { expect as slowExpect, test } from '@playwright/test';
import type { ServerInfo } from '../../src/net/wire';
import { onlineApp, PASSWORD, WebPlayer, type OnlineApp } from './online';

/** The screens around playing: profile, server list, party, blocking, reports, worlds, account. */
test.describe.configure({ mode: 'serial' });
const expect = slowExpect.configure({ timeout: 6000 });
let app: OnlineApp, a: WebPlayer, b: WebPlayer;
const tell = (p: WebPlayer) => p.page.locator('.net-error');

test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await onlineApp();
  [a, b] = await Promise.all([WebPlayer.open(app.web, 'Ivy'), WebPlayer.open(app.web, 'Otto')]);
  await Promise.all([a.signUp(), b.signUp()]);
});
test.afterAll(async () => { await Promise.all([a?.close(), b?.close()]); await app?.stop(); });

test('profile: gamer tag, words about oneself, clothes and privacy are kept, and shown to others', async () => {
  await a.press('[data-tab=profile]');
  await a.page.fill('input[name=tag]', 'Ivy the Builder');
  await a.page.fill('input[name=bio]', 'I like roofs');
  await a.press('[data-colour=purple]'); await a.press('[data-colour=blond]'); await a.press('[data-colour=dark]');
  await a.press('[data-pick=profile]'); await a.press('[data-pick=profile]'); // Friends, Nobody, Everyone
  await expect(a.page.locator('[data-pick=profile]')).toContainText('Everyone');
  await a.press('[data-action=save]');
  await expect(tell(a)).toContainText('Saved');
  await a.shot('profile-saved');
  await a.page.reload();
  await a.press('[data-action=multiplayer]');
  await a.press('[data-tab=profile]');
  await expect(a.page.locator('input[name=tag]')).toHaveValue('Ivy the Builder');
  await expect(a.page.locator('[data-colour=purple]')).toHaveClass(/chosen/);
  const seen = await b.ask('player', { username: 'ivy' });
  expect(seen).toMatchObject({ tag: 'Ivy the Builder', bio: 'I like roofs', outfit: { shirt: 'purple', hair: 'blond', skin: 'dark' } });
  expect(seen.stats).toBeTruthy();
  expect(JSON.stringify(seen)).not.toMatch(/password|recovery|token|privacy/i);
});

test('the server list: search, mode, order and an honest empty result', async () => {
  const make = (p: WebPlayer, name: string, mode: string) => p.ask<ServerInfo>('createServer', { name, visibility: 'public', rules: { mode, difficulty: 'normal' }, seed: name });
  await make(a, 'Zebra Plains', 'survival'); await make(a, 'Apple Yard', 'creative'); await make(b, 'Moon Ring', 'arena');
  await b.press('[data-tab=servers]');
  const names = b.page.locator('[data-testid=server-list] .name');
  await expect(names).toHaveCount(3);
  await b.press('[data-action=sort]'); await b.press('[data-action=sort]');
  await expect(b.page.locator('[data-action=sort]')).toHaveText('Sort: Name');
  await expect(names).toHaveText(['Apple Yard', 'Moon Ring', 'Zebra Plains']);
  await b.choose('[data-action=mode]', 'Mode: Creative');
  await expect(names).toHaveText(['Apple Yard']);
  await b.choose('[data-action=mode]', 'Mode: All');
  await b.page.fill('input[name=query]', 'zeb');
  await expect(names).toHaveText(['Zebra Plains']);
  await b.page.fill('input[name=query]', 'nothing like it');
  await expect(b.page.getByTestId('server-list')).toContainText('No public server matches that');
  for (const e of await b.page.locator('[data-testid=server-list] em').allTextContents()) expect(e).toBe('0/8');
});

test('a party: invited, joined, seen by both, left', async () => {
  await a.ask('friend', { username: 'Otto' });
  await b.ask('accept', { username: 'Ivy' });
  await a.press('[data-tab=friends]');
  await b.press('[data-tab=friends]');
  await a.press('[data-action=party]');
  await expect(tell(a)).toContainText('invited to your party');
  await expect(b.page.getByTestId('friends')).toContainText('invites you to a party');
  await b.press('[data-action=yes]');
  await expect(a.page.getByTestId('friends')).toContainText('Leader');
  await expect(b.page.getByTestId('friends')).toContainText('Leave Party');
  await a.shot('party');
  await b.press('[data-action=part]');
  await expect(b.page.getByTestId('friends')).not.toContainText('Leave Party');
});

test('blocking ends the friendship and asks no more; it can be undone', async () => {
  await b.press('[data-action=player][data-who=Ivy]');
  await b.press('[data-action=block]');
  await expect(b.page.locator('[data-action=block]')).toHaveText('Unblock');
  await b.shot('card');
  await b.press('[data-action=back]');
  await expect(b.page.getByTestId('friends')).toContainText('Blocked');
  await expect(a.page.getByTestId('friends')).toContainText('No friends yet');
  await b.press('[data-action=unblock]');
  await expect(b.page.getByTestId('friends')).not.toContainText('Blocked');
});

test('a report reaches whoever runs the server, who can put it away', async () => {
  const s = (await a.ask<ServerInfo[]>('myServers'))[0];
  await b.joinByCode(s.id);
  await b.playing();
  await a.ask('join', { id: s.id, view: 3 }).catch(() => undefined);
  await a.page.reload();
  await a.press('[data-action=multiplayer]');
  await a.joinByCode(s.id);
  await a.playing();
  await b.page.evaluate(() => window.__blockbound!.pause());
  await b.press('[data-action=players]');
  await b.press('[data-action=player][data-who=Ivy]');
  await b.press('[data-action=report]');
  await b.page.fill('input[name=typed]', 'took my roof');
  await b.press('[data-action=yes]');
  await expect(tell(b)).toContainText('The report has been sent');
  await a.page.evaluate(() => window.__blockbound!.pause());
  await a.press('[data-action=server]');
  await a.press('[data-action=people]');
  await expect(a.page.getByTestId('members')).toContainText('took my roof');
  await a.shot('reports');
  await a.press('[data-action=done]');
  await expect(a.page.getByTestId('members')).not.toContainText('took my roof');
  await a.press('[data-screen=net-people] [data-action=back]');
  // Stopped by its owner: whoever plays there is told, and it cannot be joined.
  await a.press('[data-action=edit]');
  await a.shot('settings');
  await a.press('[data-action=stop]');
  // (The answer comes late: by then the owner has read the message and gone on, and stays where they are.)
  await a.page.evaluate(() => {
    const o = window.__blockbound!.online as unknown as { ask(op: string, ...more: unknown[]): Promise<unknown> }, ask = o.ask.bind(o);
    o.ask = async (op, ...more) => { const r = await ask(op, ...more); if (op === 'stopServer') await new Promise((go) => setTimeout(go, 4000)); return r; };
  });
  await a.press('[data-action=yes]');
  await expect(b.page.locator('[data-screen=message]')).toContainText(/stopped/i);
  for (const p of [a, b]) { await p.press('[data-screen=message] [data-action=ok]'); await p.page.waitForSelector('[data-screen=net-lobby]'); }
  await a.page.waitForTimeout(4500);
  await expect(a.page.locator('[data-screen=net-lobby]')).toBeVisible();
  expect(await b.ask('join', { id: s.id, view: 3 }).catch((e) => String(e))).toMatch(/not running|stopped/i);
});

test('worlds outlive their server; password and account are changed only with the password', async () => {
  await a.press('[data-tab=mine]');
  await a.page.locator('[data-server]', { hasText: 'Apple Yard' }).click();
  await a.press('[data-foot] [data-action=details]');
  await a.press('[data-action=edit]');
  await a.press('[data-action=delete]');
  await a.press('[data-action=yes]');
  await a.page.waitForSelector('[data-screen=net-lobby]');
  await a.press('[data-action=worlds]');
  await expect(a.page.locator('[data-screen=net-worlds]')).toContainText('free');
  await a.shot('worlds');
  await a.press('[data-action=back]');
  await a.press('[data-tab=profile]');
  await a.press('[data-action=password]');
  await a.page.fill('input[name=old]', 'wrong wrong');
  await a.page.fill('input[name=password]', 'another good one');
  await a.press('[data-action=go]');
  await expect(tell(a)).not.toHaveText('');
  await a.page.fill('input[name=old]', PASSWORD);
  await a.press('[data-action=go]');
  await expect(tell(a)).toContainText('password is changed');
  await a.press('[data-action=logout]');
  await a.press('[data-action=multiplayer]');
  await a.page.fill('input[name=password]', 'another good one');
  await a.page.keyboard.press('Enter');
  await a.page.waitForSelector('[data-screen=net-lobby]');
  await a.press('[data-tab=profile]');
  await a.press('[data-action=delete]');
  await a.page.fill('input[name=typed]', 'another good one');
  await a.press('[data-action=yes]');
  await a.page.waitForSelector('[data-screen=main]');
  expect(await b.ask('player', { username: 'Ivy' }).catch((e) => String(e))).toMatch(/nobody|no player|not found|no one/i);
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]);
});
