'use client';

import { useEffect, useRef, useState } from 'react';
import type { Entry } from './Calculator';
import HistoryRow from './HistoryRow';
import { VariablePeek } from './VariableMarks';
import type { Definitions } from '@/lib/names';
import type { FieldHandle } from '@/types/mathfield';
import { cn } from '@/lib/utils';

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

  useEffect(() => {
    const container = containerRef.current, content = contentRef.current;
    if (!container || !content) return;
    const observer = new ResizeObserver((resized) => {
      // New or taller rows scroll into view; resizing the window doesn't scroll.
      if (resized.some((r) => r.target === content)) container.scrollTop = container.scrollHeight;
      setFilled(content.offsetHeight >= container.clientHeight);
    });
    observer.observe(content);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    // Once filled, rows fade out at the top edge, and the top row's line goes:
    // the edge has its own (the top bar's), which it would double.
    <div ref={containerRef} className={cn('flex-1 overflow-y-auto flex flex-col gap-0 min-h-0',
      filled && '[mask-image:linear-gradient(to_bottom,transparent_2px,black_24px)]')}>
      <div className="flex-1" />
      <div ref={contentRef} className={cn('flex flex-col', filled && '[&>:first-child]:border-t-transparent')}>
        {entries.map((entry) => (
          <HistoryRow
            key={entry.id}
            entry={entry}
            defined={defined}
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
