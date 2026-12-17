// Runs Giac in a Web Worker, off the page's thread: the page stays responsive
// while Giac loads or computes, and a Giac stuck past its own timeout can be
// stopped by ending the worker (see solver.ts).

import { loadGiac, type Caseval } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';
import type { GiacReply, GiacRequest } from './protocol';

let giac: Promise<Caseval> | null = null;

self.onmessage = async ({ data }: MessageEvent<GiacRequest>) => {
  let reply: GiacReply;
  try {
    giac ??= loadGiac(new URL(`${GIAC_ENGINE_DIR}giac.mjs`, self.location.origin).href);
    const caseval = await giac;
    let output = '';
    for (const command of data.commands) output = caseval(command);
    reply = { id: data.id, output };
  } catch (error) {
    reply = { id: data.id, failed: String(error) };
  }
  self.postMessage(reply);
};
