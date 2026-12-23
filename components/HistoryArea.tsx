'use client';

import { useEffect, useRef, useState } from 'react';
import type { Entry } from './Calculator';
import HistoryRow, { ROW_HEIGHT } from './HistoryRow';
import { VariablePeek } from './VariableMarks';
import type { Definitions } from '@/lib/names';
import type { FieldHandle } from '@/types/mathfield';
import { cn } from '@/lib/utils';

// A long sheet opens on its last rows, enough to fill a window; the ones above
// are drawn right after, a few at a time, so opening it doesn't wait for them.
const FIRST_ROWS = 20;
const MORE_ROWS = 10;

interface Props {
  entries: Entry[];
  definitions: Definitions;
  /** The names in `definitions`: all the rows need of it. */
  defined: ReadonlySet<string>;
  onCommit: (id: number, latex: string) => void;
  onLiveChange: (id: number, latex: string) => void;
  onDelete: (id: number) => void;
  onFocus: (id: number) => void;
  onNavigate: (id: number, direction: 'up' | 'down') => void;
  onSwitchForm: (id: number) => void;
  registerField: (id: number, handle: FieldHandle | null) => void;
}

export default function HistoryArea({ entries, definitions, defined, onCommit, onLiveChange, onDelete, onFocus, onNavigate, onSwitchForm, registerField }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // The rows fill the area: the top one is at its top edge or scrolled past it.
  const [filled, setFilled] = useState(false);

  // How many rows, from the top, aren't drawn yet.
  const [undrawn, setUndrawn] = useState(() => Math.max(0, entries.length - FIRST_ROWS));
  useEffect(() => {
    if (undrawn === 0) return;
    const timer = setTimeout(() => setUndrawn(Math.max(0, undrawn - MORE_ROWS)));
    return () => clearTimeout(timer);
  }, [undrawn]);
  const from = Math.min(undrawn, entries.length - 1);
  // Drawn late, an empty row among these would take the focus from the one being typed in.
  const [drawnLate] = useState(() => new Set(entries.slice(0, undrawn).map(({ id }) => id)));

  useEffect(() => {
    const container = containerRef.current, content = contentRef.current;
    if (!container || !content) return;
    let height = 0;
    const observer = new ResizeObserver(() => {
      // As rows are added or grow, the view stays as far from the end as it was: at the end, new rows show.
      const grown = content.offsetHeight - height;
      if (grown > 0) container.scrollTop += grown;
      height += grown;
      setFilled(height >= container.clientHeight);
    });
    observer.observe(content);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    // Once filled, rows fade out at the top edge, and the top row's line goes:
    // the edge has its own (the top bar's), which it would double.
    // The browser's own scroll anchoring is off: it would move the view a second time.
    <div ref={containerRef} className={cn('flex-1 overflow-y-auto [overflow-anchor:none] flex flex-col gap-0 min-h-0',
      filled && '[mask-image:linear-gradient(to_bottom,transparent_2px,black_24px)]')}>
      <div className="flex-1" />
      <div ref={contentRef} className={cn('flex flex-col', filled && '[&>:first-child]:border-t-transparent')}>
        {from > 0 && <div style={{ height: from * ROW_HEIGHT }} />}
        {entries.slice(from).map((entry) => (
          <HistoryRow
            key={entry.id}
            {...entry}
            defined={defined}
            focusOnMount={!drawnLate.has(entry.id)}
            deletable={entries.length > 1}
            onCommit={onCommit}
            onLiveChange={onLiveChange}
            onDelete={onDelete}
            onFocus={onFocus}
            onNavigate={onNavigate}
            onSwitchForm={onSwitchForm}
            registerField={registerField}
          />
        ))}
      </div>
      <VariablePeek containerRef={containerRef} definitions={definitions} />
    </div>
  );
}
