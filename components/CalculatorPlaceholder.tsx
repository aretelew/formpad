import { cn } from '@/lib/utils';
import { DEFAULT_MODES } from '@/lib/modes';
import { ROW_BOX } from './HistoryRow';
import Keypad from './Keypad';

const NOTHING = { current: null };
const noop = () => {};

/** The calculator before the sheets load (they live in the browser): one empty
 *  row and the keypad, as a new sheet shows them, so the page the server sends
 *  already looks like it. Inert, since there is nothing to type into yet. */
export default function CalculatorPlaceholder({ className }: { className?: string }) {
  return (
    <div inert className={cn('flex flex-col overflow-hidden bg-background', className)}>
      <div className="flex flex-1 min-h-0 flex-col justify-end">
        <div className={ROW_BOX} />
      </div>
      <Keypad mathfieldRef={NOTHING} commitRef={NOTHING} modes={DEFAULT_MODES} onModesChange={noop}
        onClearHistory={noop} canClear={false} canUndo={false} canRedo={false} onUndo={noop} onRedo={noop} />
    </div>
  );
}
