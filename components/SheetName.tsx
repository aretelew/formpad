'use client';

// A sheet's name, wherever it shows: in the sidebar (SheetsSidebar) and in the
// top bar (SheetTitleField). Its title, and the field that renames it in place.

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { latexToTitle, type TitleNode } from '@/lib/latexText';
import { sheetPreview, type Sheet } from '@/lib/sheets';

/** The name, else the first expression as text (lib/latexText.ts), else "Untitled". */
export function SheetTitle({ sheet }: { sheet: Sheet }) {
  if (sheet.name) return <span>{sheet.name}</span>;
  const latex = sheetPreview(sheet);
  if (!latex) return <span className="text-muted-foreground">Untitled</span>;
  return <span><TitleNodes nodes={latexToTitle(latex)} /></span>;
}

/** Scripts as <sup> and <sub>, which the base styles keep from changing the line's height. */
function TitleNodes({ nodes }: { nodes: TitleNode[] }) {
  return nodes.map((node, i) => {
    if (typeof node === 'string') return node;
    const Script = node.script;
    return <Script key={i}><TitleNodes nodes={node.children} /></Script>;
  });
}

const PLACEHOLDER = 'Name this sheet';

/** Enter or leaving the field keeps the name; Escape keeps the old one (null).
 *  It opens with the whole name selected. `className` sizes it like what it
 *  stands in for, so the name stays put. */
export function RenameField({ sheet, onDone, className }: {
  sheet: Sheet;
  onDone: (name: string | null) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(sheet.name ?? '');
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  // A frame later: in the sidebar, after its menu has closed and handed focus back to its trigger.
  useEffect(() => {
    const id = requestAnimationFrame(() => { ref.current?.focus(); ref.current?.select(); });
    return () => cancelAnimationFrame(id);
  }, []);
  // The text, invisible, shares the field's cell: where the field may be as wide
  // as it likes (the top bar), it's as wide as the name; in a row it fills the row.
  const cell = 'col-start-1 row-start-1';
  return (
    <span className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
      <span aria-hidden className={cn(cell, 'invisible overflow-hidden whitespace-pre', className)}>{value || PLACEHOLDER}</span>
      <input ref={ref} aria-label="Sheet name" value={value} placeholder={PLACEHOLDER} maxLength={120} size={1}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finish(value);
          else if (e.key === 'Escape') { e.stopPropagation(); finish(null); }
        }}
        onBlur={() => finish(value)}
        className={cn(cell, 'block w-full rounded-md bg-secondary text-foreground outline-none ring-1 ring-inset ring-primary/70 placeholder:text-muted-foreground', className)} />
    </span>
  );
}
