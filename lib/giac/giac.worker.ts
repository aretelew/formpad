// Runs Giac in a Web Worker, off the page's thread: the page stays responsive
// while Giac loads or computes, and a Giac stuck past its own timeout can be
// stopped by ending the worker (see client.ts). Replies with Giac's answer.

import { evaluate, giacError, loadGiac, type Caseval, type GiacRequest } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';

let giac: Promise<Caseval> | null = null;

self.onmessage = async ({ data }: MessageEvent<GiacRequest>) => {
  giac ??= loadGiac(new URL(`${GIAC_ENGINE_DIR}giac.mjs`, self.location.origin).href);
  try {
    self.postMessage(evaluate(await giac, data));
  } catch (error) {
    // Giac didn't load (a dropped connection, say): the next request tries again.
    giac = null;
    self.postMessage(giacError(error));
  }
};
