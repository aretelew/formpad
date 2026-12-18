// For tests: Giac run in Node, in this process, in place of the browser's worker.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GiacError, setGiacBackend, subscribeToGiac } from './client';
import { evaluate, loadGiac } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';

/**
 * Loads the build in public/ and makes it the one Giac is asked in. As in
 * the worker, a Giac that crashes is a GiacError, and is loaded anew: a
 * WebAssembly trap leaves it broken for every later request.
 */
export async function useGiacInNode(): Promise<void> {
  const url = pathToFileURL(path.join(process.cwd(), 'public', GIAC_ENGINE_DIR, 'giac.mjs')).href;
  let caseval = await loadGiac(url);
  setGiacBackend({
    run: async (request) => {
      try {
        return evaluate(caseval, request);
      } catch (error) {
        caseval = await loadGiac(url);
        throw new GiacError('crash', String(error));
      }
    },
  });
}

/** Calls `attempt` until no solve in it is waiting for Giac. */
export async function settled<T>(attempt: () => T | 'Pending'): Promise<T> {
  for (;;) {
    let unsubscribe = () => {};
    const answered = new Promise<void>((resolve) => {
      unsubscribe = subscribeToGiac(resolve);
    });
    const result = attempt();
    if (result !== 'Pending') {
      unsubscribe();
      return result;
    }
    await answered;
    unsubscribe();
  }
}
