// Asks Giac, which answers later than the synchronous evaluation of a row. A
// request with no answer yet is sent off; the answer, when it comes, is kept
// and announced (subscribeToGiac), so the rows are evaluated again and find it.

import { giacError, type GiacRequest } from './engine';

/** Runs a request in Giac; the promise holds the answer, failures written as GIAC_ERROR. */
export type GiacBackend = { run(request: GiacRequest): Promise<string> };

// Answers kept, by request. Typing asks about every equation on the way to
// the finished one, so only the latest are kept.
const MAX_ANSWERS = 1000;
const answers = new Map<string, string>();
const asked = new Set<string>();

let version = 0;
const listeners = new Set<() => void>();

/** Calls `listener` whenever an answer arrives; returns the unsubscribe. */
export function subscribeToGiac(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes with every answer that arrives. */
export function giacVersion(): number {
  return version;
}

/** Giac's answer to `request` if it has come; else null, having asked for it. */
export function askGiac(request: GiacRequest): string | null {
  const key = `${request.angle} ${request.command}`;
  const answer = answers.get(key);
  if (answer !== undefined) return answer;
  const giac = backend();
  // On the server, with no worker, the request waits until the page runs.
  if (giac && !asked.has(key)) {
    asked.add(key);
    giac.run(request).then((output) => {
      asked.delete(key);
      answers.set(key, output);
      if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value!);
      version++;
      listeners.forEach((listener) => listener());
    });
  }
  return null;
}

let warmedUp = false;

/**
 * Starts loading Giac before it is needed: called when the user types solve,
 * so the download overlaps the typing of the equation. Once is enough.
 */
export function warmUpGiac() {
  if (warmedUp) return;
  const giac = backend();
  if (!giac) return;
  warmedUp = true;
  // Any request loads Giac; this one is quick and nothing waits on its answer.
  giac.run({ angle: 'rad', command: '0' });
}

// Where Giac runs: a worker, made the first time it is asked something, or
// what a test gave (setGiacBackend).
let current: GiacBackend | null = null;

function backend(): GiacBackend | null {
  if (!current && typeof Worker !== 'undefined') current = new WorkerBackend();
  return current;
}

/** Runs Giac in `next`, forgetting every answer: for tests, which run Giac in Node. */
export function setGiacBackend(next: GiacBackend) {
  current = next;
  answers.clear();
  asked.clear();
  warmedUp = false;
}

// Past Giac's own timeout (engine.ts), a request that still hasn't answered is
// stuck: the worker is ended and a new one started.
const STUCK_MS = 20_000;

type Job = { request: GiacRequest; done: (output: string) => void };

/**
 * Giac in a Web Worker, one request at a time. The newest goes first: it is
 * the equation as last typed, the one the user is looking at.
 */
class WorkerBackend implements GiacBackend {
  private worker: Worker | null = null;
  private waiting: Job[] = [];
  private running: Job | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  run(request: GiacRequest): Promise<string> {
    return new Promise((done) => {
      this.waiting.push({ request, done });
      this.next();
    });
  }

  private next() {
    if (this.running) return;
    const job = this.waiting.pop();
    if (!job) return;
    this.running = job;
    if (!this.worker) {
      this.worker = new Worker(new URL('./giac.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<string>) => this.finish(data);
      this.worker.onerror = (event) => this.restart(event.message || 'The solver failed to start.');
    }
    this.timer = setTimeout(() => this.restart('The solver took too long.'), STUCK_MS);
    this.worker.postMessage(job.request);
  }

  private finish(output: string) {
    clearTimeout(this.timer);
    this.running?.done(output);
    this.running = null;
    this.next();
  }

  // The worker is stuck or broken: end it; the next request starts another.
  private restart(reason: string) {
    this.worker?.terminate();
    this.worker = null;
    this.finish(giacError(reason));
  }
}
