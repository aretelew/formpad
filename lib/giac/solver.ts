// solve() through Giac, which answers later than the synchronous evaluation
// of a row. A solve with no answer yet is "pending": it asks Giac, and the
// answer, when it comes, is kept and announced (subscribeToSolver), so the
// rows are evaluated again and find it.

import type { GiacReply, GiacRequest } from './protocol';
import { readRoots, type SolveResult } from './roots';

export type AngleUnit = 'rad' | 'deg';

/** Runs Giac commands; the promise holds the last one's answer. */
export type GiacBackend = { run(commands: string[]): Promise<string> };

/** The commands that solve `equation` for `variable`, both in Giac's syntax. */
export function solveCommands(equation: string, variable: string, angle: AngleUnit): string[] {
  return [`angle_radian:=${angle === 'rad' ? 1 : 0}`, `evalf(solve(${equation},${variable}))`];
}

// Answers kept, by request. Typing asks for every equation on the way to the
// finished one, so only the latest are kept.
const MAX_ANSWERS = 1000;
const answers = new Map<string, SolveResult>();
const asked = new Set<string>();
let backend: GiacBackend | null | undefined;
let sawPending = false;

let version = 0;
const listeners = new Set<() => void>();

/** Calls `listener` whenever an answer arrives; returns the unsubscribe. */
export function subscribeToSolver(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes with every answer that arrives. */
export function solverVersion(): number {
  return version;
}

/**
 * Giac's answer for `equation`, solved for `variable`, if it has come; else
 * 'pending', having asked for it.
 */
export function solveWithGiac(equation: string, variable: string, angle: AngleUnit): SolveResult | 'pending' {
  const commands = solveCommands(equation, variable, angle);
  const key = commands.join('\n');
  const answer = answers.get(key);
  if (answer) return answer;
  sawPending = true;
  if (!asked.has(key)) ask(key, commands);
  return 'pending';
}

/** Whether a solve was pending since the last call; clears it. */
export function takePending(): boolean {
  const pending = sawPending;
  sawPending = false;
  return pending;
}

function ask(key: string, commands: string[]) {
  backend ??= defaultBackend();
  // On the server, with no worker, the solve stays pending until the page runs.
  if (!backend) return;
  asked.add(key);
  backend
    .run(commands)
    .then(readRoots, (error: unknown) => ({ error: String(error) }))
    .then((result) => {
      asked.delete(key);
      answers.set(key, result);
      if (answers.size > MAX_ANSWERS) answers.delete(answers.keys().next().value!);
      version++;
      listeners.forEach((listener) => listener());
    });
}

/** Replaces where Giac runs, and forgets every answer: for tests, which run Giac in Node. */
export function setGiacBackend(next: GiacBackend | null) {
  backend = next;
  answers.clear();
  asked.clear();
}

function defaultBackend(): GiacBackend | null {
  return typeof Worker === 'undefined' ? null : new WorkerBackend();
}

// Past Giac's own timeout (engine.ts), a command that still hasn't answered is
// stuck: the worker is ended and a new one started.
const STUCK_MS = 20_000;

/**
 * Giac in a Web Worker, one command list at a time. The newest goes first: it
 * is the equation as last typed, the one the user is looking at.
 */
class WorkerBackend implements GiacBackend {
  private worker: Worker | null = null;
  private queue: { request: GiacRequest; resolve: (output: string) => void; reject: (error: Error) => void }[] = [];
  private running: (typeof this.queue)[number] | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private nextId = 0;

  run(commands: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      this.queue.push({ request: { id: this.nextId++, commands }, resolve, reject });
      this.next();
    });
  }

  private next() {
    if (this.running) return;
    const job = this.queue.pop();
    if (!job) return;
    this.running = job;
    if (!this.worker) {
      this.worker = new Worker(new URL('./giac.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = ({ data }: MessageEvent<GiacReply>) => this.finish(data);
      this.worker.onerror = (event) => this.fail(new Error(event.message || 'The solver failed to start.'));
    }
    this.timer = setTimeout(() => this.fail(new Error('The solver took too long.')), STUCK_MS);
    this.worker.postMessage(job.request);
  }

  private finish(reply: GiacReply) {
    const job = this.running;
    if (!job || reply.id !== job.request.id) return;
    clearTimeout(this.timer);
    this.running = null;
    if ('output' in reply) job.resolve(reply.output);
    else job.reject(new Error(reply.failed));
    this.next();
  }

  // The worker is stuck or broken: end it; the next command starts another.
  private fail(error: Error) {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    const job = this.running;
    this.running = null;
    job?.reject(error);
    this.next();
  }
}
