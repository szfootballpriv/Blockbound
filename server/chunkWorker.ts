import { parentPort } from 'node:worker_threads';
import { runTask, type ChunkTask } from './chunkTasks';

parentPort!.on('message', (m: { id: number; task: ChunkTask } | 'stop') => {
  if (m === 'stop') { parentPort!.close(); return; }
  const { id, task } = m;
  try {
    parentPort!.postMessage({ id, result: runTask(task) });
  } catch (e) {
    parentPort!.postMessage({ id, error: String((e as Error).stack ?? e) });
  }
});
