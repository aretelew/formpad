'use client';

import { useCallback, useId, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Modes } from '@/lib/modes';
import Segmented from './Segmented';
import BottomSheet from './BottomSheet';
import { EdgeButton, EdgeChoice, EdgeDivider } from './EdgeBar';

/** A setting as the controls take it: plain strings. */
type Setting = {
  key: keyof Modes;
  label: string;
  heading: string;
  options: readonly string[];
  short: Record<string, string>;
  long: Record<string, string>;
  value: (modes: Modes) => string;
  update: (modes: Modes, value: string) => Modes;
};

/** One setting, checked against its key in Modes, then handed to the
 *  controls as plain strings: they only ever give back one of `options`. */
function setting<K extends keyof Modes>(key: K, s: {
  /** Its accessible name. */
  label: string;
  /** Its name in the phone's sheet. */
  heading: string;
  options: readonly Modes[K][];
  /** Option names in the bar, and in the sheet, which has more room. */
  short: Record<Modes[K], string>;
  long: Record<Modes[K], string>;
}): Setting {
  return {
    ...s,
    key,
    value: (modes: Modes): string => modes[key],
    update: (modes: Modes, value: string): Modes => ({ ...modes, [key]: value }),
  };
}

const SETTINGS: Setting[] = [
  setting('numberFormat', {
    label: 'Number format', heading: 'Results', options: ['EXACT', 'DEC'],
    short: { EXACT: 'exact', DEC: 'decimal' }, long: { EXACT: 'exact', DEC: 'decimal' },
  }),
  setting('angle', {
    label: 'Angle unit', heading: 'Angles', options: ['RAD', 'DEG'],
    short: { RAD: 'rad', DEG: 'deg' }, long: { RAD: 'radians', DEG: 'degrees' },
  }),
  setting('numbers', {
    label: 'Number system', heading: 'Numbers', options: ['REAL', 'COMPLEX'],
    short: { REAL: 'real', COMPLEX: 'complex' }, long: { REAL: 'real', COMPLEX: 'complex' },
  }),
];

/** The settings in the keypad toolbar (number format, angle unit, number system): words in the bar
 *  when there's room for them, and on a phone a settings button that opens
 *  them in a sheet along the bottom of the screen. */
export default function ModeSettings({ modes, onModesChange, className }: {
  modes: Modes;
  onModesChange: (modes: Modes) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const sheetId = useId();

  return (
    <div className={cn('flex items-stretch', className)}>
      {/* From sm up: each setting in the bar, between full-height lines. */}
      <div className="hidden sm:flex items-stretch">
        {SETTINGS.map((s) => (
          <div key={s.key} className="flex items-stretch">
            <EdgeDivider className="mr-3" />
            <EdgeChoice label={s.label} tone="mode" options={s.options} labels={s.short}
              value={s.value(modes)} onChange={(v) => onModesChange(s.update(modes, v))} />
            <span className="w-3" />
          </div>
        ))}
      </div>

      {/* On a phone: one button, which opens the sheet. */}
      <EdgeDivider className="sm:hidden" />
      <EdgeButton label="Settings" active={open} aria-expanded={open} aria-controls={sheetId}
        onPress={() => setOpen((o) => !o)} className="sm:hidden">
        <SlidersHorizontal size={14} />
      </EdgeButton>
      <BottomSheet id={sheetId} label="Settings" open={open} onClose={close} className="sm:hidden">
        {SETTINGS.map((s) => (
          <div key={s.key} className="flex items-center justify-between gap-6 text-sm text-muted-foreground">
            {s.heading}
            {/* Boxes big enough to tap. */}
            <Segmented label={s.label} quiet className="w-48 text-[13px] font-medium [&>button]:py-2"
              options={s.options} labels={s.long}
              value={s.value(modes)} onChange={(v) => onModesChange(s.update(modes, v))} />
          </div>
        ))}
      </BottomSheet>
    </div>
  );
}
