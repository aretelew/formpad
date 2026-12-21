'use client';

// What a sheet's menu needs, wherever it opens: in the sidebar (SheetsSidebar)
// and on the sheet's title in the top bar (SheetHeader). Its title, the menu
// itself, the field that renames it in place and the dialog that confirms
// deleting it.

import { useEffect, useRef } from 'react';
import { Menu } from '@base-ui/react/menu';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Pencil, Trash2 } from 'lucide-react';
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

/** The menu's popup, for a Menu.Root whose trigger is the caller's. */
export function SheetMenuPopup({ align, onRename, onDelete }: {
  align: 'start' | 'center';
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner side="bottom" align={align} sideOffset={4} className="z-40">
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
  );
}

/** Enter or leaving the field keeps the name; Escape keeps the old one (null).
 *  `className` sizes it like what it stands in for, so the name stays put. */
export function RenameField({ sheet, onDone, className }: {
  sheet: Sheet;
  onDone: (name: string | null) => void;
  className?: string;
}) {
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
      className={cn('block rounded-md bg-secondary text-foreground outline-none ring-1 ring-inset ring-primary/70 placeholder:text-muted-foreground', className)} />
  );
}

/** Asks before deleting `sheet`; open while it's set. */
export function DeleteSheetDialog({ sheet, onDelete, onClose }: {
  sheet: Sheet | null;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog.Root open={sheet !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[min(22rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-5 text-sm shadow-2xl">
          <AlertDialog.Title className="mb-1 text-[15px] font-medium">Delete this sheet?</AlertDialog.Title>
          <AlertDialog.Description className="mb-5 text-muted-foreground">
            {sheet && <SheetTitle sheet={sheet} />} and its rows will be gone. This can&apos;t be undone.
          </AlertDialog.Description>
          <div className="flex justify-end gap-2">
            <AlertDialog.Close className="rounded-md border border-border px-3 py-1.5 hover:bg-secondary cursor-pointer">Cancel</AlertDialog.Close>
            <button
              onClick={() => { if (sheet) onDelete(sheet.id); onClose(); }}
              className="rounded-md bg-destructive/15 px-3 py-1.5 text-destructive hover:bg-destructive/25 cursor-pointer">
              Delete
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
