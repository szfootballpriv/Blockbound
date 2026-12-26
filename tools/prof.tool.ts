import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { test } from 'vitest';
import { OverworldGenerator } from '../src/world/gen/OverworldGenerator';
/** Where the time of making chunks goes. V, AT=cx,cz, N, OUT. */
test('prof', () => {
  const g = new OverworldGenerator(2026, Number(process.env.V ?? 6)), [cx, cz] = (process.env.AT ?? '0,0').split(',').map(Number), n = Number(process.env.N ?? 12), s = new Session();
  for (let i = 0; i < 36; i++) g.generate(500 + i % 6, i);
  s.connect(); s.post('Profiler.enable'); s.post('Profiler.setSamplingInterval', { interval: 300 }); s.post('Profiler.start');
  const t0 = performance.now(); for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) g.generate(cx + x, cz + z); const ms = (performance.now() - t0) / n / n;
  s.post('Profiler.stop', (_e, r) => {
    const own = new Map<string, number>(), name = new Map(r.profile.nodes.map((k) => [k.id, `${k.callFrame.functionName}@${k.callFrame.url.split('/').pop()}`]));
    r.profile.samples!.forEach((k, i) => own.set(name.get(k)!, (own.get(name.get(k)!) ?? 0) + r.profile.timeDeltas![i]));
    writeFileSync(process.env.OUT ?? 'prof.txt', `${ms.toFixed(1)} ms a chunk\n` + [...own].sort((a, b) => b[1] - a[1]).slice(0, 22).map(([k, v]) => `${(v / 1000 / n / n).toFixed(2)} ${k}`).join('\n'));
  });
}, 300_000);
