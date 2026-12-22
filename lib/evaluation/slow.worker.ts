// Runs SlowEvaluator in a Web Worker of its own, which the page ends when its
// answer is no longer wanted, or when it is stuck past its limits.

import { subscribeToGiac } from '../giac/client';
import type { Ready } from './lane';
import type { FromSlow, ToSlow } from './messages';
import { SlowEvaluator } from './slow';

const post = (message: FromSlow | Ready) => self.postMessage(message);
const evaluator = new SlowEvaluator(post);

self.onmessage = ({ data }: MessageEvent<ToSlow>) => evaluator.take(data);
subscribeToGiac(() => evaluator.resume());
post({ type: 'ready' });
