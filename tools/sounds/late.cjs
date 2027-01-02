// node tools/sounds/late.cjs <port of a vite preview> : a busy minute in a real browser: how many sounds had to wait for being unpacked, and how long (NODE_PATH must hold playwright)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', (e) => console.log('ERR', e.message)); p.setDefaultTimeout(25000);
  await p.addInitScript(() => localStorage.setItem('blockbound.settings', JSON.stringify({ renderDistance: 3, musicVolume: 0 })));
  await p.goto(`http://localhost:${process.argv[2]}/`); await p.click('[data-action=singleplayer]'); await p.click('[data-action=create]');
  await p.fill('#world-seed', 'late'); for (let i = 0; i < 2; i++) await p.click('[data-action=mode]'); await p.click('[data-action=worldType]');
  await p.click('[data-screen=create] [data-action=create]');
  await p.waitForFunction(() => window.__blockbound?.game?.state === 'playing' && window.__blockbound.sound.loaded);
  const out = await p.evaluate(async () => {
    const g = window.__blockbound.game, s = g.server, snd = window.__blockbound.sound, q = s.players.get('local'), rest = (ms) => new Promise((r) => setTimeout(r, ms));
    s.mobs.spawning = false; for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m); s.sim.time.day = 5000;
    const seen = [], clip = snd.clip.bind(snd); let asked = null;
    const play = snd.play.bind(snd); snd.play = (n, o) => { asked = n; const was = snd.stats.started; play(n, o); asked = null; };
    snd.clip = (of, v) => { const c = clip(of, v), t = performance.now(); if (asked) { const e = { n: asked, ms: 0 }; seen.push(e); if (c instanceof Promise) { e.ms = -1; c.then(() => { e.ms = performance.now() - t; }); } } return c; };
    const X = Math.floor(q.x), Y = Math.floor(q.y), Z = Math.floor(q.z), waves = [['cow', 'sheep', 'pig', 'chicken', 'horse', 'wolf'], ['zombie', 'skeleton', 'spider', 'creeper', 'enderman', 'witch'], ['lion', 'tiger', 'elephant', 'bear', 'hyena', 'gorilla'], ['cow', 'sheep', 'pig', 'chicken', 'horse', 'wolf'], ['blaze', 'piglin', 'hoglin', 'ghast', 'strider', 'magma_cube'], ['zombie', 'skeleton', 'spider', 'creeper', 'enderman', 'witch']];
    const floors = ['stone', 'oak_planks', 'sand', 'gravel', 'snow_block', 'netherrack'], id = window.__blockbound.registry.blockId, parts = [];
    for (let w = 0; w < waves.length; w++) {
      const from = seen.length;
      for (const m of [...s.mobs.mobs.values()]) s.mobs.remove(m);
      for (let x = -6; x < 7; x++) for (let z = -6; z < 7; z++) s.world.setBlock(X + x, Y - 1, Z + z, id('blockbound:' + floors[w]));
      const ms = waves[w].map((t, i) => { const m = s.mobs.spawn(t, X + Math.cos(i) * 5, Y, Z + Math.sin(i) * 5); m.noAi = true; return m; });
      await rest(1500);
      for (let k = 0; k < 24; k++) {
        const m = ms[k % ms.length];
        m.invulnerable = 0; m.health = m.maxHealth; s.mobs.hurt(m, 1, { cause: 'generic' });
        if (k % 3 === 0) s.mobs.event?.(ms[(k + 2) % ms.length], 'ambient');
        g.physics.vx = k % 4 < 2 ? 0.3 : -0.3;
        await rest(220);
      }
      for (const m of ms) { m.invulnerable = 0; s.mobs.hurt(m, 9999, { cause: 'generic' }); }
      await rest(700);
      parts.push(`${waves[w][0]}…: ${seen.slice(from).filter((e) => e.ms).length} of ${seen.length - from}`);
    }
    await rest(1000);
    const late = seen.filter((e) => e.ms !== 0);
    return { all: seen.length, waited: late.length, over50: late.filter((e) => e.ms > 50).length, worst: Math.round(Math.max(0, ...late.map((e) => e.ms))), mean: Math.round(late.reduce((n, e) => n + e.ms, 0) / (late.length || 1)), parts, some: late.slice(0, 25).map((e) => `${e.n} ${Math.round(e.ms)}`), usage: snd.usage, stats: snd.stats };
  });
  console.log(JSON.stringify(out, null, 1)); await b.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
