/// <reference lib="webworker" />
import { HealthScanner } from '../lib/import/health';

export type HealthRequest = { file: File };
export type HealthResponse =
  | { type: 'progress'; read: number; total: number }
  | { type: 'done'; data: ReturnType<HealthScanner['finish']>; counts: HealthScanner['counts'] }
  | { type: 'error'; message: string };

const post = (m: HealthResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<HealthRequest>) => {
  const { file } = e.data;
  try {
    const scanner = new HealthScanner();
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    let read = 0;
    let last = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      scanner.push(value);
      read += value.length;
      if (read - last > 4_000_000) {
        last = read;
        post({ type: 'progress', read: Math.min(read, file.size), total: file.size });
      }
    }
    post({ type: 'done', data: scanner.finish(), counts: scanner.counts });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
