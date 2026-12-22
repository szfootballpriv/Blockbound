import { parentPort } from 'node:worker_threads';
import { runTask, type ChunkTask } from './chunkTasks';

parentPort!.on('message', ({ id, task }: { id: number; task: ChunkTask }) => {
  try {
    parentPort!.postMessage({ id, result: runTask(task) });
  } catch (e) {
    parentPort!.postMessage({ id, error: String((e as Error).stack ?? e) });
  }
});
