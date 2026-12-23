// The results last shown, kept in localStorage: a reload shows them with the
// rows, instead of once the engine has loaded. They stand in for the engine's
// own, which replace them, and only for the very same request.

import { browserStorage } from '../browserStorage';
import { RESULTS_KEY } from '../sheetStorage';
import type { AnsweredRow, RowsRequest } from './messages';

export type SavedResults = {
  read(request: RowsRequest): AnsweredRow[] | null;
  write(request: RowsRequest, rows: AnsweredRow[]): void;
};

// Changes when what is saved does: older results are then left unread.
const VERSION = 1;

/** Everything the results depend on, the engine aside. */
const requestKey = ({ rows, modes, switched }: RowsRequest) =>
  JSON.stringify([VERSION, modes.angle, modes.numberFormat, modes.numbers, [...switched], rows.map(({ id, latex, committed }) => [id, latex, committed])]);

export const savedResults: SavedResults = {
  read(request) {
    try {
      const saved = JSON.parse(browserStorage()?.getItem(RESULTS_KEY) ?? 'null');
      return saved?.request === requestKey(request) ? saved.rows : null;
    } catch {
      return null;
    }
  },
  write(request, rows) {
    try {
      browserStorage()?.setItem(RESULTS_KEY, JSON.stringify({ request: requestKey(request), rows }));
    } catch { /* full or blocked: the next load waits for the engine */ }
  },
};
