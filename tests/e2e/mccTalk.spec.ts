import { expect as slowExpect, test, type Page } from '@playwright/test';
import { collectErrors } from './helpers';

/** Talking to one's side in a minigame, bots included: what is written goes to them, they answer one at a time and do it, the buttons for the usual orders, and a bot that asks for something is answered with one touch. On a computer and on a phone. */
const expect = slowExpect.configure({ timeout: 20_000 });
const phase = (page: Page, p: string, timeout = 60_000) => page.waitForFunction((x) => document.querySelector<HTMLElement>('.mcc-hud')?.dataset.phase === x, p, { timeout });
const act = <T>(page: Page, f: string): Promise<T> => page.evaluate(`(() => { const B = window.__blockbound, m = B.mcc.hub.matches[0], g = B.game, me = m.seat(g.playerId), p = g.server.players.get(g.playerId), mates = B.mcc.hub.botsOf(m).filter((b) => m.seat(b.player.id).team === me.team); ${f} })()`) as Promise<T>;

test('talking to one\'s team, bots too', async ({ page, isMobile }) => {
  test.setTimeout(175_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s)), view = page.viewportSize()!;
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 3 })); });
  await page.goto('/');
  await press('[data-action=minigames]');
  // In the lobby there is no side to talk to.
  await press('[data-game=battle_box]');
  const pick = async (key: string, text: string) => { for (let i = 0; i < 16 && (await page.textContent(`[data-key=${key}] b`)) !== text; i++) await press(`[data-key=${key}]`); await expect(page.locator(`[data-key=${key}] b`)).toHaveText(text); };
  await pick('map', 'Crossfire');
  await press('[data-action=play]');
  await phase(page, 'count');
  const log = page.getByTestId('chat-log'), lines = () => page.locator('[data-testid=chat-log] .line.team').allTextContents();
  const open = async () => { if (isMobile) await page.tap('[data-btn=chat]'); else await page.keyboard.press('KeyT'); await expect(page.getByTestId('chat-quick')).toBeVisible(); };

  // Before the round: an order typed in, and one of them answers.
  await open();
  await expect(page.locator('.chat-bar [data-scope]')).toHaveText('Team');
  await expect(page.locator('.chat-bar input')).toHaveAttribute('placeholder', /Talk to your team/);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('talk-open.png') });
  // All of it can be seen and touched, and nothing lies over anything else.
  const boxes = await Promise.all((await page.locator('.chat-quick .btn, .chat-bar').all()).map((e) => e.boundingBox()));
  expect(boxes.length).toBeGreaterThan(8);
  for (const r of boxes) { expect(r!.x).toBeGreaterThanOrEqual(-0.5); expect(r!.y).toBeGreaterThanOrEqual(-0.5); expect(r!.x + r!.width).toBeLessThanOrEqual(view.width + 0.5); expect(r!.y + r!.height).toBeLessThanOrEqual(view.height + 0.5); }
  for (let i = 0; i < boxes.length; i++) for (let k = 0; k < i; k++) { const a = boxes[i]!, b = boxes[k]!; expect(Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1, `${i} over ${k}`).toBe(false); }
  await page.fill('.chat-bar input', 'hp?');
  if (isMobile) await page.tap('.chat-bar [data-send]'); else await page.keyboard.press('Enter');
  await expect(log).toContainText(/\[Team\] <[^>]+> hp\?/);
  await expect(log).toContainText(/\[Team\] <[^>]+> I have 10 hearts, \w+ 10, \w+ 10\./);
  await page.waitForTimeout(1500);
  expect((await lines()).filter((l) => /hearts/.test(l)).length).toBe(1);

  // In the round: a button, and they come along.
  await phase(page, 'play');
  await open();
  await press('[data-say="Follow me"]');
  await expect(page.locator('.chat-bar')).toBeHidden();
  await expect(page.getByTestId('chat-quick')).toBeHidden();
  await expect(log).toContainText(/> Follow me/);
  await expect.poll(() => act<number>(page, 'return mates.filter((b) => m.standing.get(m.seat(b.player.id))?.do === "follow" || !m.seat(b.player.id).up).length;')).toBe(3);
  await expect.poll(() => act<number>(page, 'return mates.filter((b) => m.seat(b.player.id).up && Math.hypot(b.player.x - p.x, b.player.z - p.z) < 6).length;')).toBeGreaterThanOrEqual(1);
  await page.screenshot({ path: test.info().outputPath('talk-follow.png') });

  // Somebody asks for something: it stands out, and Yes and No come first among the buttons.
  await act(page, 'const t = B.mcc.hub.talkOf(m, me.team), b = mates[0]; window.__said = ""; t.queue = []; t.wish = { kind: "side", by: t.bots()[0], to: me, until: m.tick + 400, yes: () => { window.__said = "yes"; return "Good, stay close."; }, no: () => "Okay."}; m.toSide(me.team, m.seat(b.player.id), "Come with me, we go left!", true);');
  await expect(page.locator('.line.team.asks').last()).toContainText('we go left!');
  await open();
  await expect(page.locator('.chat-quick .btn').first()).toHaveText('Yes');
  await page.waitForTimeout(200);
  await page.screenshot({ path: test.info().outputPath('talk-asked.png') });
  // (What was asked can be read above or below the buttons, not under them.)
  const line = (await page.locator('.line.team.asks').last().boundingBox())!, rows = (await page.getByTestId('chat-quick').boundingBox())!;
  expect(Math.min(line.y + line.height, rows.y + rows.height) - Math.max(line.y, rows.y)).toBeLessThanOrEqual(1);
  await press('[data-say="Yes"]');
  await expect.poll(() => page.evaluate(() => (window as any).__said)).toBe('yes');
  await expect(log).toContainText('Good, stay close.');
  await open();
  await expect(page.locator('.chat-quick .btn').first()).not.toHaveText('Yes');
  if (isMobile) { await page.fill('.chat-bar input', 'gg'); await page.tap('.chat-bar [data-send]'); } else await page.keyboard.press('Escape');
  await expect(page.locator('.chat-bar')).toBeHidden();

  // Over, and back in the lobby there is nobody to talk to: no chat there.
  await act(page, 'B.mcc.ask({ do: "leave" });');
  await expect(page.locator('.chat')).toBeHidden();
  expect(errors).toEqual([]);
});

test('talking to one\'s mate in Bot PvP', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page), press = (s: string) => (isMobile ? page.tap(s) : page.click(s));
  await page.addInitScript(() => { if (!localStorage.getItem('blockbound.settings')) localStorage.setItem('blockbound.settings', JSON.stringify({ renderScale: 0.5, renderDistance: 3 })); });
  await page.goto('/');
  await press('[data-action=pvp]');
  await page.waitForSelector('[data-screen=pvp-setup]');
  const teams = page.locator('[data-key=teams] .val');
  for (let i = 0; i < 12 && !/^2v2/.test((await teams.textContent()) ?? ''); i++) await press('[data-key=teams]');
  await expect(teams).toHaveText(/^2v2/);
  await press('[data-action=fight]');
  await page.waitForFunction(() => window.__blockbound?.session?.match.state.phase === 'fight', undefined, { timeout: 60_000 });
  // (The others stand still: this is about the talking.)
  await page.evaluate(() => { for (const b of window.__blockbound!.session!.foes) b.tick = () => undefined; });
  const log = page.getByTestId('chat-log');
  if (isMobile) await page.tap('[data-btn=chat]'); else await page.keyboard.press('KeyT');
  await expect(page.getByTestId('chat-quick')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('talk-pvp.png') });
  await press('[data-say="Follow me"]');
  await expect(page.getByTestId('chat-quick')).toBeHidden();
  await expect(log).toContainText(/\[Team\] <[^>]+> Follow me/);
  await expect(log).toContainText(/\[Team\] <Teammate> /);
  await expect.poll(() => page.evaluate(() => { const B = window.__blockbound!, p = B.game!.physics, m = B.session!.mates[0].player; return Math.hypot(m.x - p.x, m.z - p.z); })).toBeLessThan(5);
  // One's own match over while the chat is open: the results come, and nothing of the chat is left.
  if (isMobile) await page.tap('[data-btn=chat]'); else await page.keyboard.press('KeyT');
  await expect(page.locator('.chat-bar')).toBeVisible();
  await page.evaluate(() => { const s = window.__blockbound!.session!; s.match.state.score[s.match.sides[0][0]] = s.setup.rounds - 1; for (const f of s.foes) window.__blockbound!.game!.server.damage(f.player, 1000, 'generic'); });
  await page.waitForSelector('[data-screen=pvp-result]');
  await expect(page.locator('.chat-bar')).toBeHidden();
  expect(errors).toEqual([]);
});
