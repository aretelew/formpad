// Runs Giac in a Web Worker, off the page's thread: the page stays responsive
// while Giac loads or computes, and a Giac stuck past its own timeout can be
// stopped by ending the worker (see client.ts).

import { evaluate, loadGiac, type Caseval, type GiacFault, type GiacReply, type GiacRequest } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';

let giac: Promise<Caseval> | null = null;

self.onmessage = async ({ data }: MessageEvent<GiacRequest>) => {
  giac ??= loadGiac(new URL(`${GIAC_ENGINE_DIR}giac.mjs`, self.location.origin).href);
  self.postMessage(await reply(giac, data));
};

async function reply(loading: Promise<Caseval>, request: GiacRequest): Promise<GiacReply> {
  // Giac didn't load, or broke running the command: either way the next
  // request loads it anew.
  const failed = (fault: GiacFault, error: unknown): GiacReply => {
    giac = null;
    return { fault, detail: String(error) };
  };
  let caseval: Caseval;
  try {
    caseval = await loading;
  } catch (error) {
    return failed('load', error);
  }
  try {
    return { output: evaluate(caseval, request) };
  } catch (error) {
    return failed('crash', error);
  }
}
