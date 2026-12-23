'use client';

// The sidebar's contents: "New sheet" and the sheets, newest first, grouped by
// day. A new sheet joins the list once it's typed in; until then "New sheet"
// is shown as the current page. Each sheet shows its title (SheetName.tsx);
// its menu renames or deletes it. Deleting is at once: the app shell offers
// Undo. A sheet the account couldn't take is marked, with why on hover.

import { memo, useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { CloudAlert, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { currentSheet, groupSheets, isUntouched, type Sheet, type SheetsState } from '@/lib/sheets';
import { RenameField, SheetTitle } from './SheetName';
import { FADE_OUT } from './useCutOff';

export default function SheetsSidebar({ state, notSaved, onSelect, onAdd, onRename, onDelete }: {
  state: SheetsState;
  /** Sheets that are on this device only, by id, with why. */
  notSaved: ReadonlyMap<string, string>;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  // Grouped against the time it renders; re-rendered on every change anyway.
  const groups = groupSheets(state, Date.now());
  const newSheetIsCurrent = isUntouched(currentSheet(state));

  return (
    <>
      <button onClick={onAdd} aria-current={newSheetIsCurrent ? 'page' : undefined}
        className={cn('mx-2.5 mb-2 flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-left cursor-pointer',
          newSheetIsCurrent ? 'bg-secondary text-foreground' : 'hover:bg-secondary')}>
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
                    <RenameField sheet={sheet} className={ROW_BOX}
                      onDone={(name) => { if (name !== null) onRename(sheet.id, name); setEditing(null); }} />
                  ) : (
                    <SheetRow sheet={sheet} current={sheet.id === state.currentId} notSaved={notSaved.get(sheet.id)}
                      onSelect={onSelect} onRename={setEditing} onDelete={onDelete} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

    </>
  );
}

// The row and the rename field that takes its place: the same box, so the
// name stays put when one swaps for the other.
const ROW_BOX = 'h-8 pl-2.5 pr-8';

/** Memoized: the list is drawn again on every key typed in the calculator, which changes one sheet at most. */
const SheetRow = memo(function SheetRow({ sheet, current, notSaved, onSelect, onRename, onDelete }: {
  sheet: Sheet;
  current: boolean;
  notSaved?: string;
  onSelect: (id: string) => void;
  onRename: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className={cn('group relative flex items-center rounded-md',
      current ? 'bg-secondary text-foreground' : 'text-foreground/80 hover:bg-[#222]')}>
      <button onClick={() => onSelect(sheet.id)} aria-current={current ? 'page' : undefined}
        className={cn(ROW_BOX, 'flex min-w-0 flex-1 cursor-pointer items-center whitespace-nowrap text-left')}>
        {/* Clipped inside the padding, so a long title fades out before the menu button, not under it. */}
        <span className={cn('min-w-0 flex-1 overflow-hidden', FADE_OUT)}>
          <SheetTitle sheet={sheet} />
        </span>
        {notSaved && (
          <span title={notSaved} aria-label={notSaved} role="img" className="ml-1.5 shrink-0 text-amber-400">
            <CloudAlert size={14} />
          </span>
        )}
      </button>
      <Menu.Root open={menuOpen} onOpenChange={setMenuOpen}>
        <Menu.Trigger aria-label="Sheet options"
          className={cn('absolute right-1 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-white/10 hover:text-foreground data-[popup-open]:bg-white/10 data-[popup-open]:text-foreground cursor-pointer',
            'opacity-0 focus-visible:opacity-100 group-hover:opacity-100', (current || menuOpen) && 'opacity-100')}>
          <MoreVertical size={15} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="start" sideOffset={4} className="z-40">
            <Menu.Popup className="min-w-36 rounded-md border border-border bg-popover p-1 text-sm shadow-xl outline-none">
              <Menu.Item onClick={() => onRename(sheet.id)}
                className="flex items-center gap-2 rounded px-2 py-1.5 outline-none cursor-pointer data-[highlighted]:bg-secondary">
                <Pencil size={14} className="text-muted-foreground" /> Rename
              </Menu.Item>
              <Menu.Item onClick={() => onDelete(sheet.id)}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-destructive outline-none cursor-pointer data-[highlighted]:bg-destructive/15">
                <Trash2 size={14} /> Delete
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
});
