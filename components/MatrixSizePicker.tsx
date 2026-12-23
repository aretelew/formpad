'use client';

import { useId, useRef, useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { cn } from '@/lib/utils';
import type { MatrixSize } from '@/types/mathfield';

// The most rows and columns the grid offers. A matrix grows past it with ","
// and ";" in its cells.
const GRID = 6;
const LINES = Array.from({ length: GRID }, (_, i) => i + 1);

const ARROWS: Record<string, [rows: number, columns: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};
const sizeText = ({ rows, columns }: MatrixSize) => `${rows} × ${columns}`;
const inGrid = (n: number) => Math.min(Math.max(n, 1), GRID);

/**
 * A button that opens a grid to choose a matrix's size from, as Google Docs
 * does for a table: point at the last cell and click, or on a phone tap or
 * drag to it. It opens downwards, off the row being typed in, and leaves the
 * focus there unless it was opened from the keyboard.
 */
export default function MatrixSizePicker({ label, currentSize, onPick, className, children }: {
  label: string;
  /** The size to show as the grid opens: that of the matrix it will change, if any. */
  currentSize: () => MatrixSize | null;
  onPick: (size: MatrixSize) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [initial, setInitial] = useState<MatrixSize | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      if (next) setInitial(currentSize());
      setOpen(next);
    }}>
      <Popover.Trigger aria-label={label} title={label} className={className} onPointerDown={(e) => e.preventDefault()}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        {/* Over the keys, never flipped up over the row. */}
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionAvoidance={{ side: 'shift' }} className="z-40">
          <Popover.Popup
            aria-label="Matrix size"
            initialFocus={(from) => (from === 'keyboard' ? gridRef.current : false)}
            // Back to the button if the focus was in the grid, now gone; not from the row.
            finalFocus={() => document.activeElement === document.body}
            onPointerDown={(e) => e.preventDefault()}
            className="rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-xl outline-none select-none"
          >
            <SizeGrid ref={gridRef} initial={initial} onPick={(size) => { setOpen(false); onPick(size); }} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function SizeGrid({ ref, initial, onPick }: {
  ref: React.Ref<HTMLDivElement>;
  initial: MatrixSize | null;
  onPick: (size: MatrixSize) => void;
}) {
  const [size, setSize] = useState(initial);
  const id = useId();
  const cellId = ({ rows, columns }: MatrixSize) => `${id}-${rows}-${columns}`;

  /** The size whose last cell is under the pointer, also as a finger drags from another. */
  const sizeAt = (e: React.PointerEvent): MatrixSize | null => {
    const box = e.currentTarget.getBoundingClientRect();
    const rows = Math.ceil(((e.clientY - box.top) / box.height) * GRID);
    const columns = Math.ceil(((e.clientX - box.left) / box.width) * GRID);
    return rows === inGrid(rows) && columns === inGrid(columns) ? { rows, columns } : null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const arrow = ARROWS[e.key];
    const picks = e.key === 'Enter' || e.key === ' ';
    if (!arrow && !picks) return;
    e.preventDefault();
    if (picks) {
      if (size) onPick(size);
    } else if (!size) setSize({ rows: 1, columns: 1 });
    else setSize({ rows: inGrid(size.rows + arrow[0]), columns: inGrid(size.columns + arrow[1]) });
  };

  return (
    <>
      <div aria-live="polite" className="pb-1.5 text-center text-xs text-muted-foreground tabular-nums">
        {size ? <span className="text-foreground">{sizeText(size)}</span> : 'rows × columns'}
      </div>
      <div
        ref={ref}
        role="grid"
        aria-label="Rows by columns"
        aria-activedescendant={size ? cellId(size) : undefined}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => setSize(sizeAt(e))}
        onPointerMove={(e) => setSize(sizeAt(e))}
        onPointerLeave={() => setSize(initial)}
        onPointerUp={(e) => {
          const picked = sizeAt(e);
          if (picked) onPick(picked);
        }}
        className="cursor-pointer touch-none outline-none"
      >
        {LINES.map((rows) => (
          <div key={rows} role="row" className="flex">
            {LINES.map((columns) => {
              const chosen = size !== null && rows <= size.rows && columns <= size.columns;
              return (
                // Padding, not a gap, so the whole grid is cells.
                <div key={columns} id={cellId({ rows, columns })} role="gridcell" aria-selected={chosen}
                  aria-label={sizeText({ rows, columns })} className="p-px">
                  <div className={cn('size-6 rounded-[2px] border', chosen ? 'border-primary bg-primary/40' : 'border-muted-foreground/50')} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
