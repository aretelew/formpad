import { cn } from '@/lib/utils';
import { pressHandlers } from './press';

/** A row of buttons, one per option, the chosen one lit: the keypad tabs and
 *  the mode settings. `labels` names an option when its value isn't what to
 *  show; `quiet` lights the chosen one in gray rather than the primary blue. */
export default function Segmented<T extends string>({ label, options, labels, value, onChange, quiet, className }: {
  label: string;
  options: readonly T[];
  labels?: Record<T, string>;
  value: T;
  onChange: (option: T) => void;
  quiet?: boolean;
  className?: string;
}) {
  const lit = quiet ? 'bg-secondary text-foreground' : 'bg-primary text-primary-foreground';
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded overflow-hidden border border-border text-[10px]', className)}>
      {options.map((option, i) => (
        <button
          key={option}
          role="radio"
          aria-checked={value === option}
          {...pressHandlers(() => onChange(option))}
          className={cn(
            'flex-1 px-2.5 py-1.5 cursor-pointer',
            i > 0 && 'border-l border-border',
            value === option ? lit : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {labels?.[option] ?? option}
        </button>
      ))}
    </div>
  );
}
