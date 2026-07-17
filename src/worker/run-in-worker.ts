import { computeMetrics } from '../core';
import type { CoreOptions, StlMetrics } from '../types';

/**
 * The compute core is hermetic (references nothing outside itself), so we can
 * serialize it and run it inside a worker with no separate asset and no bundler
 * configuration on the consumer's side.
 */
const CORE_SOURCE = `var computeMetrics = ${computeMetrics.toString()};`;

const BROWSER_WORKER_SOURCE = `${CORE_SOURCE}
self.onmessage = function (e) {
  try {
    var m = computeMetrics(e.data.buffer, e.data.options);
    self.postMessage({ ok: true, metrics: m });
  } catch (err) {
    self.postMessage({ ok: false, error: (err && err.message) || String(err) });
  }
};`;

const NODE_WORKER_SOURCE = `const { parentPort } = require('node:worker_threads');
${CORE_SOURCE}
parentPort.on('message', function (data) {
  try {
    var m = computeMetrics(data.buffer, data.options);
    parentPort.postMessage({ ok: true, metrics: m });
  } catch (err) {
    parentPort.postMessage({ ok: false, error: (err && err.message) || String(err) });
  }
});`;

interface WorkerReply {
  ok: boolean;
  metrics?: StlMetrics;
  error?: string;
}

/** True when a browser-style `Worker` + Blob URL is available. */
function hasBrowserWorker(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  );
}

/** True when we appear to be in Node (has `worker_threads`, no browser Worker). */
function hasNodeWorker(): boolean {
  return (
    !hasBrowserWorker() &&
    typeof process !== 'undefined' &&
    process.versions != null &&
    process.versions.node != null
  );
}

/** Whether {@link runInWorker} can offload work in the current environment. */
export function isWorkerAvailable(): boolean {
  return hasBrowserWorker() || hasNodeWorker();
}

function runInBrowserWorker(buffer: ArrayBuffer, options: CoreOptions): Promise<StlMetrics> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([BROWSER_WORKER_SOURCE], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      cleanup();
      const reply = e.data;
      if (reply.ok && reply.metrics) resolve(reply.metrics);
      else reject(new Error(reply.error || 'STL worker failed'));
    };
    worker.onerror = (e: ErrorEvent) => {
      cleanup();
      reject(new Error(e.message || 'STL worker error'));
    };
    worker.postMessage({ buffer, options }, [buffer]);
  });
}

async function runInNodeWorker(buffer: ArrayBuffer, options: CoreOptions): Promise<StlMetrics> {
  const specifier = 'node:worker_threads';
  const { Worker } = (await import(
    /* @vite-ignore */ specifier
  )) as typeof import('node:worker_threads');
  return new Promise((resolve, reject) => {
    const worker = new Worker(NODE_WORKER_SOURCE, { eval: true });
    const cleanup = () => void worker.terminate();
    worker.once('message', (reply: WorkerReply) => {
      cleanup();
      if (reply.ok && reply.metrics) resolve(reply.metrics);
      else reject(new Error(reply.error || 'STL worker failed'));
    });
    worker.once('error', (err: Error) => {
      cleanup();
      reject(err);
    });
    worker.postMessage({ buffer, options }, [buffer]);
  });
}

/**
 * Compute metrics on a worker thread. The `buffer` is transferred (zero-copy) and
 * is detached in the calling context afterwards. Rejects if no worker is available;
 * callers may fall back to inline {@link computeMetrics}.
 */
export function runInWorker(buffer: ArrayBuffer, options: CoreOptions): Promise<StlMetrics> {
  if (hasBrowserWorker()) return runInBrowserWorker(buffer, options);
  if (hasNodeWorker()) return runInNodeWorker(buffer, options);
  return Promise.reject(new Error('No worker implementation available in this environment'));
}
