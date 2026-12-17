// For tests: Giac run in Node, in this process, in place of the browser's worker.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { setGiacBackend, subscribeToGiac } from './client';
import { evaluate, loadGiac } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';

/** Loads the build in public/ and makes it the one Giac is asked in. */
export async function useGiacInNode(): Promise<void> {
  const file = path.join(process.cwd(), 'public', GIAC_ENGINE_DIR, 'giac.mjs');
  const caseval = await loadGiac(pathToFileURL(file).href);
  setGiacBackend({ run: async (request) => evaluate(caseval, request) });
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
