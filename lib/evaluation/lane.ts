// A Web Worker the page can count on: it says when it is ready, and is ended
// when it crashes or says nothing for longer than it should.

/** What a worker says first, once it has loaded. */
export type Ready = { type: 'ready' };

/** The part of a Worker used here, for tests to stand in for. */
export type WorkerLike<In, Out> = {
  postMessage(message: In): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<Out | Ready>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
};

type Handlers<Out> = {
  ready(): void;
  message(message: Out): void;
  /** It didn't load, crashed or was silent for too long, and has been ended. */
  failed(): void;
};

// How long it may take to load: enough to download the engine on a slow connection.
export const LOADING_MS = 120_000;

export class Lane<In, Out extends { type: string }> {
  private worker: WorkerLike<In, Out> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  ready = false;

  constructor(
    private readonly create: () => WorkerLike<In, Out>,
    private readonly on: Handlers<Out>
  ) {}

  /** Starts the worker, unless it is running. */
  start() {
    if (this.worker) return;
    const worker = (this.worker = this.create());
    worker.onerror = () => this.fail();
    worker.onmessage = ({ data }) => {
      clearTimeout(this.timer);
      if (!isReady(data)) return this.on.message(data);
      this.ready = true;
      this.on.ready();
    };
    this.expectWithin(LOADING_MS);
  }

  /** Sends `message`, if the worker is ready for it. */
  post(message: In) {
    if (this.ready) this.worker?.postMessage(message);
  }

  /** Takes the worker for stuck unless it says something within `ms`. */
  expectWithin(ms: number) {
    this.after(ms, () => this.fail());
  }

  /** Ends the worker unless it is given something to do within `ms`. */
  endAfter(ms: number) {
    this.after(ms, () => this.end());
  }

  end() {
    clearTimeout(this.timer);
    if (this.worker) {
      this.worker.onmessage = this.worker.onerror = null;
      this.worker.terminate();
    }
    this.worker = null;
    this.ready = false;
  }

  private after(ms: number, act: () => void) {
    clearTimeout(this.timer);
    this.timer = setTimeout(act, ms);
  }

  private fail() {
    this.end();
    this.on.failed();
  }
}

const isReady = (message: { type: string }): message is Ready => message.type === 'ready';
