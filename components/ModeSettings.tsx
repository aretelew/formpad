'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Modes } from '@/lib/modes';
import Segmented from './Segmented';
import { pressHandlers } from './press';

/** The number format and angle unit in the keypad toolbar: toggles right in
 *  the bar when there's room for them, and on a phone a settings button that
 *  opens them in a sheet along the bottom of the screen. */
export default function ModeSettings({ modes, onModesChange, className }: {
  modes: Modes;
  onModesChange: (modes: Modes) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // Close on Escape, or on a press anywhere outside the button and panel.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // The two toggles, built once for both places they appear: in the bar
  // (short angle labels) and in the phone's sheet (full ones).
  const toggles = (className: string, angleLabels: Record<Modes['angle'], string>) => ({
    numberFormat: (
      <Segmented label="Number format" className={className} quiet
        options={['EXACT', 'DEC'] as const} labels={{ EXACT: 'exact', DEC: 'decimal' }}
        value={modes.numberFormat} onChange={(numberFormat) => onModesChange({ ...modes, numberFormat })} />
    ),
    angle: (
      <Segmented label="Angle unit" className={className} quiet
        options={['RAD', 'DEG'] as const} labels={angleLabels}
        value={modes.angle} onChange={(angle) => onModesChange({ ...modes, angle })} />
    ),
  });
  const bar = toggles('hidden sm:flex font-medium [&>button]:px-2', { RAD: 'rad', DEG: 'deg' });
  const sheet = toggles('w-48 text-[13px] font-medium [&>button]:py-2', { RAD: 'radians', DEG: 'degrees' });
  const row = 'flex items-center justify-between gap-6 text-sm text-muted-foreground';

  return (
    <div ref={rootRef} className={cn('flex items-center gap-2.5', className)}>
      {bar.numberFormat}
      {bar.angle}

      <button
        aria-label="Settings"
        aria-expanded={open}
        aria-controls={panelId}
        {...pressHandlers(() => setOpen((o) => !o))}
        className={cn(
          'sm:hidden flex items-center border border-border rounded px-2 py-1.5 cursor-pointer',
          open ? 'text-foreground bg-secondary' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <SlidersHorizontal size={12} />
      </button>

      {open && (
        // Phone only: a sheet along the bottom of the screen, over the keypad.
        <div
          id={panelId}
          role="group"
          aria-label="Settings"
          className={cn(
            'sm:hidden z-20 flex flex-col gap-3 bg-card border-border shadow-2xl animate-in fade-in duration-150',
            'fixed inset-x-0 bottom-0 rounded-t-xl border-t px-4 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] slide-in-from-bottom-8',
          )}
        >
          <span aria-hidden className="self-center w-9 h-1 rounded-full bg-muted-foreground/40" />
          <div className={row}>Results{sheet.numberFormat}</div>
          <div className={row}>Angles{sheet.angle}</div>
        </div>
      )}
    </div>
  );
}
