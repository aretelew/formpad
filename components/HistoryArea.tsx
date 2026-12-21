'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Entry } from './Calculator';
import type { FieldHandle } from '@/types/mathfield';
import { cn } from '@/lib/utils';

// Skip SSR — MathQuill touches document when it loads
const HistoryRow = dynamic(() => import('./HistoryRow'), { ssr: false });

interface Props {
  entries: Entry[];
  onCommit: (id: number, latex: string) => void;
  onLiveChange: (id: number, latex: string) => void;
  onDelete: (id: number) => void;
  onFocus: (id: number) => void;
  onNavigate: (id: number, direction: 'up' | 'down') => void;
  onSwitchForm: (id: number) => void;
  registerField: (id: number, handle: FieldHandle | null) => void;
}

export default function HistoryArea({ entries, onCommit, onLiveChange, onDelete, onFocus, onNavigate, onSwitchForm, registerField }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // The rows fill the area, so the top one meets the top bar's line or has
  // scrolled under it.
  const [full, setFull] = useState(false);

  useEffect(() => {
    const container = containerRef.current, content = contentRef.current;
    if (!container || !content) return;
    const observer = new ResizeObserver((entries) => {
      // New or taller rows scroll into view; resizing the window doesn't scroll.
      if (entries.some((entry) => entry.target === content)) container.scrollTop = container.scrollHeight;
      setFull(content.offsetHeight >= container.clientHeight);
    });
    observer.observe(content);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    // Once full, rows fade out under the top bar's line, and the top row's own
    // line, which would double it, goes.
    <div ref={containerRef} className={cn('flex-1 overflow-y-auto flex flex-col gap-0 min-h-0',
      full && '[mask-image:linear-gradient(to_bottom,transparent_2px,black_24px)]')}>
      <div className="flex-1" />
      <div ref={contentRef} className={cn('flex flex-col', full && '[&>:first-child]:border-t-transparent')}>
        {entries.map((entry) => (
          <HistoryRow
            key={entry.id}
            entry={entry}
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
    </div>
  );
}
