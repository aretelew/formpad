// Runs Giac in a Web Worker, off the page's thread: the page stays responsive
// while Giac loads or computes, and a Giac stuck past its own timeout can be
// stopped by ending the worker (see client.ts).

import { evaluate, loadGiac, type Caseval, type GiacReply, type GiacRequest } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';

let giac: Promise<Caseval> | null = null;

self.onmessage = async ({ data }: MessageEvent<GiacRequest>) => {
  giac ??= loadGiac(new URL(`${GIAC_ENGINE_DIR}giac.mjs`, self.location.origin).href);
  let reply: GiacReply;
  try {
    reply = { output: evaluate(await giac, data) };
  } catch (error) {
    // Giac didn't load (a dropped connection, say) or broke: the next request loads it anew.
    giac = null;
    reply = { failed: String(error) };
  }
  self.postMessage(reply);
};
