'use client';

// A sheet's name, wherever it shows: in the sidebar (SheetsSidebar) and in the
// top bar (SheetTitleField). Its title, and the field that renames it in place.

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { sheetPreview, type Sheet } from '@/lib/sheets';
import StaticMath from './StaticMath';

/** The name, else the first expression as math, else "Untitled". */
export function SheetTitle({ sheet }: { sheet: Sheet }) {
  if (sheet.name) return <span>{sheet.name}</span>;
  const latex = sheetPreview(sheet);
  if (!latex) return <span className="text-muted-foreground">Untitled</span>;
  return (
    <span inert className="font-math text-[13px] [&_.mq-empty]:hidden">
      <StaticMath latex={latex} />
    </span>
  );
}

/** Enter or leaving the field keeps the name; Escape keeps the old one (null).
 *  It opens with the whole name selected. `className` sizes it like what it
 *  stands in for, so the name stays put; `fit` makes it as wide as its text. */
export function RenameField({ sheet, onDone, className, fit = false }: {
  sheet: Sheet;
  onDone: (name: string | null) => void;
  className?: string;
  fit?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(sheet.name ?? '');
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  // After the menu has closed and handed focus back to its trigger.
  useEffect(() => {
    const id = requestAnimationFrame(() => { ref.current?.focus(); ref.current?.select(); });
    return () => cancelAnimationFrame(id);
  }, []);
  const input = (
    <input ref={ref} aria-label="Sheet name" value={value} placeholder="Name this sheet" maxLength={120}
      // Fitted, the text sizes it: without size 1 its default width, about 20 characters, would.
      size={fit ? 1 : undefined}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value);
        else if (e.key === 'Escape') { e.stopPropagation(); finish(null); }
      }}
      onBlur={() => finish(value)}
      className={cn('block rounded-md bg-secondary text-foreground outline-none ring-1 ring-inset ring-primary/70 placeholder:text-muted-foreground',
        fit && 'col-start-1 row-start-1 w-full min-w-0', className)} />
  );
  if (!fit) return input;
  // The text, invisible, in the same cell: the cell, and so the field, is as wide as it.
  return (
    <span className="inline-grid max-w-full">
      <span aria-hidden className={cn('invisible col-start-1 row-start-1 overflow-hidden whitespace-pre', className)}>{value || 'Name this sheet'}</span>
      {input}
    </span>
  );
}
