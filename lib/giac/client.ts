// Asks Giac, which answers later than the synchronous evaluation of a row. A
// request with no answer yet is sent off; the answer, when it comes, is kept
// and announced (subscribeToGiac), so the rows are evaluated again and find it.

import type { GiacAnswer, GiacFault, GiacReply, GiacRequest } from './engine';

/** Why Giac gave no answer (GiacFault), as an error a backend's run rejects with. */
export class GiacError extends Error {
  constructor(
    readonly fault: GiacFault,
    message: string
  ) {
    super(message);
  }
}

/**
 * Runs a request in Giac. The promise holds Giac's answer; or null if a newer
 * request took the request's place before it ran; or rejects with a
 * GiacError if Giac gave no answer.
 */
export type GiacBackend = { run(request: GiacRequest): Promise<string | null> };

// Giac's answers, by request: the same request always gets the same answer,
// and so does one that crashed Giac. Typing asks about every equation on the
// way to the finished one, so only the latest are kept.
const MAX_ANSWERS = 1000;
const answers = new Map<string, GiacAnswer>();
// Requests Giac didn't load or got stuck on, which are asked again after a
// while: a dropped connection is no answer.
const RETRY_AFTER_MS = 5_000;
const failures = new Map<string, { answer: GiacAnswer; at: number }>();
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

/** Giac's answer to `request`, or why it gave none, if that has come; else null, having asked for it. */
export function askGiac(request: GiacRequest): GiacAnswer | null {
  const key = `${request.angle} ${request.command}`;
  const answer = answers.get(key);
  if (answer !== undefined) return answer;
  const failure = failures.get(key);
  if (failure && Date.now() - failure.at < RETRY_AFTER_MS) return failure.answer;
  const giac = backend();
  // On the server, with no worker, the request waits until the page runs.
  if (!giac || asked.has(key)) return null;

  asked.add(key);
  giac.run(request).then(
    (output) => {
      asked.delete(key);
      // Replaced by a newer request: if this one is still wanted, the rows ask again.
      if (output === null) return;
      remember(key, { output });
      announce();
    },
    (error: unknown) => {
      asked.delete(key);
      // Anything but a GiacError is the backend failing to start.
      const fault = error instanceof GiacError ? error.fault : 'load';
      if (fault === 'crash') remember(key, { fault });
      else failures.set(key, { answer: { fault }, at: Date.now() });
      announce();
    }
  );
  return null;
}

function remember(key: string, answer: GiacAnswer) {
  answers.set(key, answer);
  if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value!);
  failures.delete(key);
}

function announce() {
  version++;
  listeners.forEach((listener) => listener());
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
  giac.run({ angle: 'rad', command: '0' }).catch(() => {});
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
  failures.clear();
  asked.clear();
  warmedUp = false;
}

// How long a request may go unanswered before the worker is taken for stuck,
// ended, and the request failed. Past Giac's own timeout (engine.ts) once Giac
// is loaded; until then, long enough to download and start it on a slow
// connection, which a restart would only begin again.
export const STUCK_MS = 20_000;
export const LOADING_MS = 120_000;

type Job = { request: GiacRequest; resolve: (output: string | null) => void; reject: (error: Error) => void };

/**
 * Giac in a Web Worker, one request at a time. Requests that come while one
 * runs wait in a single place: the newest takes it, as the equation the user
 * is looking at, and the one it replaces gets null.
 */
export class WorkerBackend implements GiacBackend {
  private worker: Worker | null = null;
  private loaded = false;
  private running: Job | null = null;
  private waiting: Job | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  run(request: GiacRequest): Promise<string | null> {
    return new Promise((resolve, reject) => {
      this.waiting?.resolve(null);
      this.waiting = { request, resolve, reject };
      this.next();
    });
  }

  private next() {
    if (this.running || !this.waiting) return;
    const job = (this.running = this.waiting);
    this.waiting = null;
    this.worker ??= this.start();
    // Past LOADING_MS, Giac never loaded; past STUCK_MS, it is stuck on the request.
    this.timer = setTimeout(
      () => (this.loaded ? this.restart('stuck', 'The solver took too long.') : this.restart('load', 'The solver took too long to load.')),
      this.loaded ? STUCK_MS : LOADING_MS
    );
    this.worker.postMessage(job.request);
  }

  private start(): Worker {
    const worker = new Worker(new URL('./giac.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<GiacReply>) => this.settle(data);
    worker.onerror = (event) => this.restart('load', event.message || 'The solver failed to start.');
    return worker;
  }

  private settle(reply: GiacReply) {
    clearTimeout(this.timer);
    const job = this.running;
    this.running = null;
    if ('output' in reply) {
      this.loaded = true;
      job?.resolve(reply.output);
    } else {
      job?.reject(new GiacError(reply.fault, reply.detail));
    }
    this.next();
  }

  // The worker is stuck or broken: end it; the next request starts another.
  private restart(fault: GiacFault, detail: string) {
    this.worker?.terminate();
    this.worker = null;
    this.loaded = false;
    this.settle({ fault, detail });
  }
}
