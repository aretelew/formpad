'use client';

// The sheet's title in the top bar. Clicking it renames the sheet in place:
// the field opens with the whole name selected, wherever the click landed.
// Deleting is the sidebar's, beside the other sheets.

import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import type { Sheet } from '@/lib/sheets';
import { RenameField, SheetTitle } from './SheetName';

// The title and its field: the same box, so the name stays put when one swaps for the other.
const TITLE_BOX = 'h-8 px-2 text-sm leading-8';
// Past this a long title, such as a long first expression, fades out at the
// right as the sidebar's rows do. Renaming, the field grows to the whole name.
const TITLE_MAX = 'max-w-[min(20rem,50%)]';
const FADE = '[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]';

export default function SheetTitleField({ sheet, onRename }: {
  sheet: Sheet;
  onRename: (id: string, name: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const titleRef = useRef<HTMLButtonElement>(null);
  // Only a title that's cut off fades; a short one shows whole.
  const [cutOff, setCutOff] = useState(false);
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const measure = () => setCutOff(el.scrollWidth > el.clientWidth);
    measure();
    // Its contents too: a title drawn as math renders a moment later.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [renaming, sheet]);

  // At most half the bar: clear of the corner.
  if (renaming) {
    return (
      <span className="flex max-w-[50%]">
        <RenameField sheet={sheet} className={TITLE_BOX}
          onDone={(name) => { if (name !== null) onRename(sheet.id, name); setRenaming(false); }} />
      </span>
    );
  }
  return (
    <button ref={titleRef} onClick={() => setRenaming(true)} title="Rename"
      className={cn(TITLE_BOX, TITLE_MAX, 'min-w-0 overflow-hidden whitespace-nowrap rounded-md text-foreground/90 hover:bg-white/[0.05] cursor-text', cutOff && FADE)}>
      <SheetTitle sheet={sheet} />
    </button>
  );
}
