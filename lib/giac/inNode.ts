// For tests: Giac run in Node, in this process, in place of the browser's worker.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadGiac } from './engine';
import { GIAC_ENGINE_DIR } from './engineUrl';
import { setGiacBackend, subscribeToSolver } from './solver';

/** Loads the build in public/ and makes it the solver's. */
export async function useGiacInNode(): Promise<void> {
  const file = path.join(process.cwd(), 'public', GIAC_ENGINE_DIR, 'giac.mjs');
  const caseval = await loadGiac(pathToFileURL(file).href);
  setGiacBackend({
    run: async (commands) => {
      let output = '';
      for (const command of commands) output = caseval(command);
      return output;
    },
  });
}

/** Calls `evaluate` until no solve in it is waiting for Giac. */
export async function settled<T>(evaluate: () => T | 'Pending'): Promise<T> {
  for (;;) {
    let unsubscribe = () => {};
    const answered = new Promise<void>((resolve) => {
      unsubscribe = subscribeToSolver(resolve);
    });
    const result = evaluate();
    if (result !== 'Pending') {
      unsubscribe();
      return result;
    }
    await answered;
    unsubscribe();
  }
}
