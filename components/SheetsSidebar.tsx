'use client';

// The sidebar's contents: "New sheet" and the sheets, newest first, grouped by
// day. Each sheet shows its name, or until it has one its first expression,
// drawn as math. Its menu renames or deletes it.

import { useEffect, useRef, useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { groupSheets, sheetPreview, type Sheet, type SheetsState } from '@/lib/sheets';
import StaticMath from './StaticMath';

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
                    <RenameField sheet={sheet}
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

      <AlertDialog.Root open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
          <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-5 text-sm shadow-2xl">
            <AlertDialog.Title className="mb-1 text-[15px] font-medium">Delete this sheet?</AlertDialog.Title>
            <AlertDialog.Description className="mb-5 text-muted-foreground">
              {deleting && <SheetTitle sheet={deleting} />} and its rows will be gone. This can&apos;t be undone.
            </AlertDialog.Description>
            <div className="flex justify-end gap-2">
              <AlertDialog.Close className="rounded-md border border-border px-3 py-1.5 hover:bg-secondary cursor-pointer">Cancel</AlertDialog.Close>
              <button
                onClick={() => { if (deleting) onDelete(deleting.id); setDeleting(null); }}
                className="rounded-md bg-destructive/15 px-3 py-1.5 text-destructive hover:bg-destructive/25 cursor-pointer">
                Delete
              </button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}

/** The name, else the first expression as math, else "Untitled". */
function SheetTitle({ sheet }: { sheet: Sheet }) {
  if (sheet.name) return <span>{sheet.name}</span>;
  const latex = sheetPreview(sheet);
  if (!latex) return <span className="text-muted-foreground">Untitled</span>;
  return (
    <span inert className="font-math text-[13px] [&_.mq-empty]:hidden">
      <StaticMath latex={latex} />
    </span>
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
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="start" sideOffset={4} className="z-40">
            <Menu.Popup className="min-w-36 rounded-md border border-border bg-popover p-1 text-sm shadow-xl outline-none">
              <Menu.Item onClick={onRename}
                className="flex items-center gap-2 rounded px-2 py-1.5 outline-none cursor-pointer data-[highlighted]:bg-secondary">
                <Pencil size={14} className="text-muted-foreground" /> Rename
              </Menu.Item>
              <Menu.Item onClick={onDelete}
                className="flex items-center gap-2 rounded px-2 py-1.5 text-destructive outline-none cursor-pointer data-[highlighted]:bg-destructive/15">
                <Trash2 size={14} /> Delete
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}

/** Enter or leaving the field keeps the name; Escape keeps the old one (null). */
function RenameField({ sheet, onDone }: { sheet: Sheet; onDone: (name: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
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
  return (
    <input ref={ref} aria-label="Sheet name" defaultValue={sheet.name ?? ''} placeholder="Name this sheet" maxLength={120}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(e.currentTarget.value);
        else if (e.key === 'Escape') { e.stopPropagation(); finish(null); }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      className={cn(ROW_BOX, 'block w-full rounded-md bg-secondary text-foreground outline-none ring-1 ring-inset ring-primary/70 placeholder:text-muted-foreground')} />
  );
}
