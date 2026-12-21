'use client';

// The sidebar's contents: "New sheet" and the sheets, newest first, grouped by
// day. Each sheet shows its name, or until it has one its first expression,
// drawn as math. Its menu renames or deletes it.

import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { MoreVertical, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { groupSheets, type Sheet, type SheetsState } from '@/lib/sheets';
import { DeleteSheetDialog, RenameField, SheetMenuPopup, SheetTitle } from './SheetMenu';

export default function SheetsSidebar({ state, onSelect, onAdd, onRename, onDelete }: {
  state: SheetsState;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Sheet | null>(null);
  // Grouped against the time it renders; re-rendered on every change anyway.
  const groups = groupSheets(state, Date.now());

  return (
    <>
      <button onClick={onAdd}
        className="mx-2.5 mb-2 flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-left hover:bg-secondary cursor-pointer">
        <Plus size={15} className="text-muted-foreground" /> New sheet
        <kbd className="ml-auto rounded border border-border px-1 font-sans text-[10px] text-muted-foreground">⌘⇧O</kbd>
      </button>

      <nav aria-label="Sheets" className="flex-1 overflow-y-auto px-2.5 pb-3">
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h3 className="px-2.5 pb-1 pt-3 text-[11px] font-normal text-muted-foreground/70">{group.label}</h3>
            <ul className="flex flex-col gap-0.5">
              {group.sheets.map((sheet) => (
                <li key={sheet.id}>
                  {editing === sheet.id ? (
                    <RenameField sheet={sheet} className={cn(ROW_BOX, 'w-full')}
                      onDone={(name) => { if (name !== null) onRename(sheet.id, name); setEditing(null); }} />
                  ) : (
                    <SheetRow sheet={sheet} current={sheet.id === state.currentId}
                      onSelect={() => onSelect(sheet.id)}
                      onRename={() => setEditing(sheet.id)}
                      onDelete={() => setDeleting(sheet)} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <DeleteSheetDialog sheet={deleting} onDelete={onDelete} onClose={() => setDeleting(null)} />
    </>
  );
}

// The row and the rename field that takes its place: the same box, so the
// name stays put when one swaps for the other.
const ROW_BOX = 'h-8 pl-2.5 pr-8';

function SheetRow({ sheet, current, onSelect, onRename, onDelete }: {
  sheet: Sheet;
  current: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className={cn('group relative flex items-center rounded-md',
      current ? 'bg-secondary text-foreground' : 'text-foreground/80 hover:bg-[#222]')}>
      <button onClick={onSelect} aria-current={current ? 'page' : undefined}
        className={cn(ROW_BOX, 'flex min-w-0 flex-1 cursor-pointer items-center overflow-hidden whitespace-nowrap text-left [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]')}>
        <SheetTitle sheet={sheet} />
      </button>
      <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Menu.Trigger aria-label="Sheet options"
          className={cn('absolute right-1 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/10 hover:text-foreground data-[popup-open]:bg-white/10 data-[popup-open]:text-foreground cursor-pointer',
            'opacity-0 focus-visible:opacity-100 group-hover:opacity-100', (current || menuOpen) && 'opacity-100')}>
          <MoreVertical size={15} />
        </Menu.Trigger>
        <SheetMenuPopup align="start" onRename={onRename} onDelete={onDelete} />
      </Menu.Root>
    </div>
  );
}
