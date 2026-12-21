'use client';

// The top bar's middle: the sheet's title, centered over the calculator, so it
// moves with it. It opens the sheet's menu: rename it here, or delete it.

import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { ChevronDown } from 'lucide-react';
import type { Sheet } from '@/lib/sheets';
import { DeleteSheetDialog, RenameField, SheetMenuPopup, SheetTitle } from './SheetMenu';

export default function SheetHeader({ sheet, onRename, onDelete }: {
  sheet: Sheet;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    // At most half the bar: clear of the corner and the controls on the right.
    <div className="flex h-16 shrink-0 items-center justify-center">
      {renaming ? (
        <RenameField sheet={sheet} className="h-8 w-64 max-w-[50%] px-2 text-center text-sm"
          onDone={(name) => { if (name !== null) onRename(sheet.id, name); setRenaming(false); }} />
      ) : (
        <Menu.Root>
          <Menu.Trigger title="Rename or delete"
            className="flex h-8 min-w-0 max-w-[50%] items-center gap-1 rounded-md px-2 text-sm text-foreground/90 hover:bg-secondary data-[popup-open]:bg-secondary cursor-pointer">
            <span className="min-w-0 truncate">
              <SheetTitle sheet={sheet} />
            </span>
            <ChevronDown size={13} className="shrink-0 text-muted-foreground/70" />
          </Menu.Trigger>
          <SheetMenuPopup align="center" onRename={() => setRenaming(true)} onDelete={() => setDeleting(true)} />
        </Menu.Root>
      )}
      <DeleteSheetDialog sheet={deleting ? sheet : null} onDelete={onDelete} onClose={() => setDeleting(false)} />
    </div>
  );
}
