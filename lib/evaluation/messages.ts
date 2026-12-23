// What the page and its two evaluation workers say to each other.

import type { Answer, Variables } from '../computeEngine';
import type { AnswerModes, Modes } from '../modes';
import type { Row, RowResult, Switched } from '../rows';

/** The rows to evaluate, all of them: they use each other's values. */
export type RowsRequest = { rows: Row[]; modes: Modes; switched: Switched };

/** A row's result, and the LaTeX it is the result of. */
export type AnsweredRow = { id: number; latex: string; result: RowResult };

/** One expression to evaluate, with the values it uses; `key` tells it from any with another answer. */
export type Work = { key: string; latex: string; modes: AnswerModes; variables: Variables };

export type ToQuick =
  /** `id` counts the requests, for their results to name. */
  | { type: 'rows'; id: number; request: RowsRequest }
  /** The slow worker's answer. */
  | { type: 'answer'; key: string; answer: Answer }
  /** The slow worker can't be reached, for now, for this. */
  | { type: 'unavailable'; key: string }
  /** What a quick worker got stuck on before this one replaced it: leave it to the slow worker. */
  | { type: 'too-slow'; key: string };

export type FromQuick =
  /** Sent before each evaluation, so the page knows what it is stuck on if nothing follows. */
  | { type: 'working'; key: string }
  /** `slow`: all that these rows need the slow worker for. */
  | { type: 'results'; id: number; rows: AnsweredRow[]; slow: Work[] };

export type ToSlow = Work;
export type FromSlow =
  | { type: 'answer'; key: string; answer: Answer }
  /** The solver it needs couldn't be loaded: no answer yet. */
  | { type: 'unavailable' }
  /** It is waiting for the solver, which may have to be downloaded. */
  | { type: 'waiting' };
