// Runs QuickEvaluator in a Web Worker, off the page's thread.

import { evaluateLatex } from '../computeEngine';
import { operatorName } from '../functionHints';
import { subscribeToGiac, warmUpGiac } from '../giac/client';
import { DEFAULT_MODES } from '../modes';
import type { Ready } from './lane';
import type { FromQuick, ToQuick } from './messages';
import { QuickEvaluator } from './quick';

const SOLVE_LATEX = operatorName('solve');

const post = (message: FromQuick | Ready) => self.postMessage(message);
const evaluator = new QuickEvaluator((key) => post({ type: 'working', key }));

let latest: Extract<ToQuick, { type: 'rows' }> | null = null;
let scheduled = false;

// Once the messages already here are read: of several requests, only the last matters.
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    if (latest) post({ type: 'results', id: latest.id, ...evaluator.evaluate(latest.request) });
  });
}

self.onmessage = ({ data }: MessageEvent<ToQuick>) => {
  switch (data.type) {
    case 'rows':
      latest = data;
      // Once solve is typed, Giac starts loading while the equation is still being written.
      if (data.request.rows.some((row) => row.latex.includes(SOLVE_LATEX))) warmUpGiac();
      break;
    case 'answer':
      evaluator.answer(data.key, data.answer);
      break;
    case 'unavailable':
      evaluator.unavailable(data.key);
      break;
    case 'too-slow':
      evaluator.leaveToSlow(data.key);
      break;
  }
  schedule();
};

// Rows waiting for Giac find its answer when they are evaluated again.
subscribeToGiac(schedule);

// The first evaluation builds the engine: not while someone waits for a result.
evaluateLatex('1', DEFAULT_MODES);
post({ type: 'ready' });
