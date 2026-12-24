import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WorkerPool } from '../../src/world/WorkerPool';

/** Workers that answer when told to, and say how long they had stood idle. */
class Fake {
  static all: Fake[] = [];
  jobs: { id: number; type: string }[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: unknown = null;
  constructor() { Fake.all.push(this); }
  postMessage(m: { id: number; type: string }): void { this.jobs.push(m); }
  terminate(): void {}
  answer(idle: number): void { this.onmessage!({ data: { id: this.jobs.shift()!.id, ok: true, result: {}, idle } }); }
}
beforeEach(() => { Fake.all = []; vi.stubGlobal('Worker', Fake); });
afterEach(() => vi.unstubAllGlobals());

const ask = (pool: WorkerPool, n: number) => { for (let i = 0; i < n; i++) void pool.generate('overworld', i, 0, () => i, () => false); };
/** One picture on a slow screen: all that was given is done by then, and comes in at once. */
const picture = (idle: number) => { const w = Fake.all[0], n = w.jobs.length; for (let i = 0; i < n; i++) w.answer(i === 0 ? idle : 0); return n; };

test('a worker that stands idle while work waits is given more ahead', () => {
  const pool = new WorkerPool(1);
  ask(pool, 200);
  const done: number[] = [];
  for (let i = 0; i < 16; i++) done.push(picture(300));
  expect(done[0]).toBe(2);
  expect(done.at(-1)).toBe(12);
});

test('one that is kept busy, or had nothing to do, is not', () => {
  const pool = new WorkerPool(1);
  ask(pool, 60);
  for (let i = 0; i < 10; i++) expect(picture(1)).toBe(2);
  const calm = new WorkerPool(1), w = Fake.all[1];
  for (let i = 0; i < 10; i++) { ask(calm, 1); w.answer(5000); }
  ask(calm, 20);
  expect(w.jobs.length).toBe(2);
});

test('work is shared out evenly', () => {
  const pool = new WorkerPool(3);
  ask(pool, 4);
  expect(Fake.all.map((w) => w.jobs.length)).toEqual([2, 1, 1]);
});
