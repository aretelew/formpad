import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askGiac, GiacError, LOADING_MS, setGiacBackend, STUCK_MS, warmUpGiac, WorkerBackend } from './client';
import type { GiacReply, GiacRequest } from './engine';

// Lets the promises settled so far run their callbacks.
const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('askGiac', () => {
  // A Giac that answers at once, noting what it was asked.
  let asked: GiacRequest[];
  beforeEach(() => {
    asked = [];
    setGiacBackend({ run: async (request) => (asked.push(request), 'list[1.0]') });
  });

  it('asks once, and has the answer once it has come', async () => {
    const request: GiacRequest = { angle: 'deg', command: 'c' };
    expect(askGiac(request)).toBeNull();
    expect(askGiac(request)).toBeNull();
    await flush();
    expect(askGiac(request)).toEqual({ output: 'list[1.0]' });
    expect(asked).toEqual([request]);
  });

  it('keeps answers apart by angle unit', () => {
    askGiac({ angle: 'deg', command: 'c' });
    askGiac({ angle: 'rad', command: 'c' });
    expect(asked).toHaveLength(2);
  });

  it('asks again for a request a newer one replaced', async () => {
    setGiacBackend({ run: async (request) => (asked.push(request), null) });
    const request: GiacRequest = { angle: 'rad', command: 'c' };
    askGiac(request);
    await flush();
    expect(askGiac(request)).toBeNull();
    expect(asked).toHaveLength(2);
  });
});

describe('askGiac when Giac can’t be run', () => {
  afterEach(() => vi.useRealTimers());

  it('answers that Giac didn’t load, and asks again after a while', async () => {
    vi.useFakeTimers();
    let runs = 0;
    setGiacBackend({
      run: async () => {
        runs++;
        throw new Error('offline');
      },
    });
    const request: GiacRequest = { angle: 'rad', command: 'c' };
    askGiac(request);
    await vi.advanceTimersByTimeAsync(0);
    expect(askGiac(request)).toEqual({ fault: 'load' });
    expect(runs).toBe(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(askGiac(request)).toBeNull();
    expect(runs).toBe(2);
  });

  it('keeps a crash as the answer: the same request crashes Giac again', async () => {
    vi.useFakeTimers();
    let runs = 0;
    setGiacBackend({
      run: async () => {
        runs++;
        throw new GiacError('crash', 'RuntimeError: memory access out of bounds');
      },
    });
    const request: GiacRequest = { angle: 'rad', command: 'c' };
    askGiac(request);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(askGiac(request)).toEqual({ fault: 'crash' });
    expect(runs).toBe(1);
  });
});

describe('warmUpGiac', () => {
  let asked: GiacRequest[];
  beforeEach(() => {
    asked = [];
    setGiacBackend({ run: async (request) => (asked.push(request), 'list[1.0]') });
  });

  it('asks Giac one quick thing, once', () => {
    warmUpGiac();
    warmUpGiac();
    expect(asked).toEqual([{ angle: 'rad', command: '0' }]);
  });

  it('keeps no answer for it', async () => {
    warmUpGiac();
    await flush();
    expect(askGiac({ angle: 'rad', command: '0' })).toBeNull();
    expect(asked).toHaveLength(2);
  });
});

// A worker that holds each request until the test answers it.
class FakeWorker {
  static all: FakeWorker[] = [];
  sent: GiacRequest[] = [];
  ended = false;
  onmessage: ((event: { data: GiacReply }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: GiacRequest) {
    this.sent.push(request);
  }
  terminate() {
    this.ended = true;
  }
  reply(data: GiacReply) {
    this.onmessage?.({ data });
  }
}

describe('WorkerBackend', () => {
  beforeEach(() => {
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const request = (command: string): GiacRequest => ({ angle: 'rad', command });

  it('runs one request at a time; the newest waiting one replaces the others', async () => {
    const giac = new WorkerBackend();
    const a = giac.run(request('a'));
    const b = giac.run(request('b'));
    const c = giac.run(request('c'));
    const [worker] = FakeWorker.all;
    expect(worker.sent).toEqual([request('a')]);
    expect(await b).toBeNull();

    worker.reply({ output: 'A' });
    expect(await a).toBe('A');
    expect(worker.sent).toEqual([request('a'), request('c')]);
    worker.reply({ output: 'C' });
    expect(await c).toBe('C');
  });

  it('fails a request Giac couldn’t be run for', async () => {
    const giac = new WorkerBackend();
    const a = giac.run(request('a'));
    FakeWorker.all[0].reply({ fault: 'load', detail: 'no network' });
    await expect(a).rejects.toMatchObject({ fault: 'load', message: 'no network' });
  });

  it('waits long enough for Giac to load, then less', async () => {
    const giac = new WorkerBackend();
    const first = giac.run(request('a'));
    first.catch(() => {});
    await vi.advanceTimersByTimeAsync(STUCK_MS + 1);
    expect(FakeWorker.all[0].ended).toBe(false);
    FakeWorker.all[0].reply({ output: 'A' });
    await first;

    const second = giac.run(request('b'));
    const failed = expect(second).rejects.toMatchObject({ fault: 'stuck' });
    await vi.advanceTimersByTimeAsync(STUCK_MS);
    await failed;
    expect(FakeWorker.all[0].ended).toBe(true);
  });

  it('ends a worker that never loads, and starts another for the next request', async () => {
    const giac = new WorkerBackend();
    const a = giac.run(request('a'));
    // Never loaded: not stuck on the request, so it reads as Giac not loading.
    const failed = expect(a).rejects.toMatchObject({ fault: 'load' });
    await vi.advanceTimersByTimeAsync(LOADING_MS);
    await failed;

    giac.run(request('b'));
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1].sent).toEqual([request('b')]);
  });
});
