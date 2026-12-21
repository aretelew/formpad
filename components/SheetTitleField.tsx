'use client';

// The sheet's title in the top bar. Clicking it renames the sheet in place:
// the field opens with the whole name selected, wherever the click landed.
// Deleting is the sidebar's, beside the other sheets.

import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { Sheet } from '@/lib/sheets';
import { RenameField, SheetTitle } from './SheetName';

// The title and its field: the same box, so the name stays put when one swaps for the other.
const TITLE_BOX = 'h-8 px-2 text-sm leading-8';

export default function SheetTitleField({ sheet, onRename }: {
  sheet: Sheet;
  onRename: (id: string, name: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);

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
    <button onClick={() => setRenaming(true)} title="Rename"
      className={cn(TITLE_BOX, 'min-w-0 max-w-[50%] truncate rounded-md text-foreground/90 hover:bg-white/[0.05] cursor-text')}>
      <SheetTitle sheet={sheet} />
    </button>
  );
}
