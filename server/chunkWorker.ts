import { parentPort, workerData } from 'node:worker_threads';
import { breath } from '../src/world/gen/breath';
import { runTask, type ChunkTask } from './chunkTasks';

/** Work so long at a time, then leave the processor to the game for as long as it asks for (server/strain.ts). */
const BITE_MS = 3;
const pace = workerData as Int32Array;
let from = performance.now();
const rest = (): void => {
  const ms = Atomics.load(pace, 0);
  if (ms > 0 && performance.now() - from >= BITE_MS) Atomics.wait(pace, 1, 0, ms); else if (ms > 0) return;
  from = performance.now();
};

parentPort!.on('message', (m: { id: number; task: ChunkTask } | 'stop') => {
  if (m === 'stop') { parentPort!.close(); return; }
  const { id, task } = m;
  try {
    // (Saving and packing wait for nothing: somebody waits for them.)
    breath.take = task.op === 'generate' ? rest : null;
    from = performance.now();
    parentPort!.postMessage({ id, result: runTask(task) });
  } catch (e) {
    parentPort!.postMessage({ id, error: String((e as Error).stack ?? e) });
  }
});
