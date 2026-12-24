import { test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pages } from '../../server/web';
// @ts-expect-error plain JavaScript
import { nameServer } from '../../cloudflare/site.mjs';
import { WebPlayer, onlineApp, type OnlineApp } from './online';

/**
 * The page at one address (as on Cloudflare Pages) and the server at another
 * (as behind a tunnel), and friends writing to each other.
 */
test.describe.configure({ mode: 'serial' });
const expect = test.expect.configure({ timeout: 10_000 });
let app: OnlineApp, site: Server, dir: string, web: string, a: WebPlayer, m: WebPlayer;
test.beforeAll(async () => {
  app = await onlineApp();
  dir = mkdtempSync(join(tmpdir(), 'bb-site-'));
  cpSync('dist', dir, { recursive: true, filter: (f) => !f.endsWith('.map') });
  nameServer(join(dir, 'index.html'), app.web);
  const serve = pages(dir);
  site = createServer((q, r) => void serve(q, r));
  await new Promise<void>((go) => site.listen(0, '127.0.0.1', go));
  web = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
test.afterAll(async () => { await a?.close(); await m?.close(); site?.close(); await app?.stop(); if (dir) rmSync(dir, { recursive: true, force: true }); });
const badge = (p: WebPlayer) => p.page.locator('[data-tab=friends] .net-badge');
const talk = (p: WebPlayer) => p.page.getByTestId('talk');
const write = async (p: WebPlayer, text: string) => { await p.page.fill('[data-screen=net-talk] input[name=text]', text); await p.press('[data-action=send]'); };

test('the page finds its server at another address', async () => {
  [a, m] = await Promise.all([WebPlayer.open(web, 'Ines'), WebPlayer.open(web, 'Jon', true)]);
  await a.signUp(); await m.signUp();
  await a.ask('friend', { username: 'Jon' }); await m.ask('accept', { username: 'Ines' });
});

test('a server of one\'s own: made, played on, changed, stopped, started and deleted, all on the screen', async () => {
  const name = a.page.getByTestId('server-name'), into = async (action: string) => { await a.press(`[data-screen=net-server] [data-action=${action}]`); };
  await a.press('[data-action=create]');
  await a.page.fill('input[name=name]', 'Sky');
  await a.choose('[data-rule=mode]', 'Mode: Creative');
  await a.press('[data-screen=net-create] [data-action=create]');
  await expect(name).toHaveText('Sky');
  await into('join');
  await a.playing();
  await a.page.keyboard.press('Escape');
  await a.press('[data-action=leave]');
  await a.press('[data-tab=mine]');
  await a.page.locator('[data-server]', { hasText: 'Sky' }).click();
  await a.press('[data-action=details]');
  await into('edit');
  await a.page.fill('input[name=name]', 'Sky Two');
  await a.press('[data-pick=visibility]');
  await a.press('[data-action=save]');
  await expect(name).toHaveText('Sky Two');
  await expect(a.page.locator('.net-table')).toContainText('Public');
  await into('edit');
  await a.press('[data-action=stop]');
  await a.press('[data-action=yes]');
  await expect(a.page.locator('.net-table')).toContainText('Stopped');
  await into('start');
  await expect(a.page.locator('.net-table')).toContainText('Asleep');
  await into('edit');
  await a.press('[data-action=delete]');
  await a.press('[data-action=yes]');
  await a.press('[data-tab=mine]');
  await expect(a.page.getByTestId('my-servers')).toContainText('no servers yet');
});

test('friends write to each other; what comes while one is away waits', async () => {
  await a.press('[data-tab=friends]');
  await a.press('[data-action=talk]');
  await expect(talk(a)).toContainText('Nothing yet');
  // Jon is on another tab: a number shows, and a line on the screen.
  await write(a, 'Shall we build <i>tonight</i>?');
  await expect(talk(a)).toContainText('Shall we build <i>tonight</i>?');
  await expect(badge(m)).toHaveText('1');
  await expect(m.page.locator('.toast')).toContainText('Ines: Shall we build');
  await m.press('[data-tab=friends]');
  await expect(m.page.locator('[data-action=talk] .net-badge')).toHaveText('1');
  await m.press('[data-action=talk]');
  await expect(talk(m)).toContainText('Shall we build <i>tonight</i>?');
  // Both look at it: lines come in by themselves.
  await write(m, 'Yes!');
  await expect(talk(a)).toContainText('Yes!');
  await write(a, 'A castle, with a very long moat all the way round it, two bridges, a garden and a tower you can see from the sea.');
  await expect(talk(m)).toContainText('A castle');
  await a.shot('talk-desktop'); await m.shot('talk-phone');
  await m.press('[data-screen=net-talk] [data-action=back]');
  await expect(badge(m)).toBeHidden();
  // Away.
  await m.page.goto(`${web}/favicon.svg`);
  await expect(a.page.locator('[data-screen=net-talk] .lamp')).not.toHaveClass(/on/);
  await write(a, 'Bring torches');
  await m.page.goto(web);
  await m.press('[data-screen=main] [data-action=multiplayer]');
  await expect(badge(m)).toHaveText('1');
  await m.press('[data-tab=friends]');
  await m.shot('talk-friends-phone');
  await m.press('[data-action=talk]');
  await expect(talk(m)).toContainText('Bring torches');
});

test('nothing went wrong in either page', () => { expect(a.errors).toEqual([]); expect(m.errors).toEqual([]); });
