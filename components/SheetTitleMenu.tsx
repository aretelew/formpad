'use client';

// The sheet's title in the top bar. It opens the sheet's menu: rename it in
// place, or delete it. Its width is at most half the bar it sits in, clear of
// the corner and the controls on the right.

import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { ChevronDown } from 'lucide-react';
import type { Sheet } from '@/lib/sheets';
import { DeleteSheetDialog, RenameField, SheetMenuPopup, SheetTitle } from './SheetMenu';

export default function SheetTitleMenu({ sheet, onRename, onDelete }: {
  sheet: Sheet;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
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
    </>
  );
}
