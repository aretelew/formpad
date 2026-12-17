'use client';

import { useState } from 'react';
import { Undo2, Redo2, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FieldHandle } from '@/types/mathfield';
import { insertFunctionCall, operatorName } from '@/lib/functionHints';
import type { Modes } from '@/lib/modes';
import StaticMath from './StaticMath';

type Tab = 'main' | 'abc' | 'advanced';
type Variant = 'fn' | 'op' | 'dark' | 'blue';

interface Props {
  mathfieldRef: React.RefObject<FieldHandle | null>;
  commitRef: React.RefObject<(() => void) | null>;
  modes: Modes;
  onModesChange: (modes: Modes) => void;
  onClearHistory: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

// ── MathQuill helpers ────────────────────────────────────────────────────────

function write(mf: FieldHandle | null | undefined, latex: string) {
  mf?.write(latex);
  mf?.focus();
}

function cmd(mf: FieldHandle | null | undefined, command: string) {
  mf?.cmd(command);
  mf?.focus();
}

function keystroke(mf: FieldHandle | null | undefined, key: string) {
  mf?.keystroke(key);
  mf?.focus();
}

/** A function and "(", with the cursor inside, as typing "sin(" gives. */
function call(mf: FieldHandle | null | undefined, command: string) {
  if (mf) insertFunctionCall(mf, command);
  mf?.focus();
}

function typedText(mf: FieldHandle | null | undefined, text: string) {
  mf?.typedText(text);
  mf?.focus();
}

// ── Key button ───────────────────────────────────────────────────────────────

/** A key's face: plain text or JSX, or `latex` drawn by MathQuill like the
 *  input (e.g. the √), which then needs `ariaLabel`, as a drawn label isn't
 *  read out (see MathLabel). */
type KeyFace =
  | { label: React.ReactNode; latex?: never; ariaLabel?: never }
  | { latex: string; ariaLabel: string; label?: never };

function Key({
  onPress,
  variant = 'fn',
  className,
  ...face
}: KeyFace & {
  onPress: () => void;
  variant?: Variant;
  className?: string;
}) {
  const styles: Record<Variant, string> = {
    fn:   'bg-secondary text-foreground hover:bg-secondary/70',
    op:   'bg-secondary text-foreground hover:bg-secondary/70',
    dark: 'bg-muted-foreground/15 text-foreground hover:bg-muted-foreground/25',
    blue: 'bg-primary text-primary-foreground hover:bg-primary/85 font-semibold',
  };
  return (
    <button
      aria-label={face.ariaLabel}
      onPointerDown={(e) => { e.preventDefault(); onPress(); }}
      className={cn(
        'flex items-center justify-center rounded font-math text-base select-none cursor-pointer',
        'h-11 active:brightness-75',
        styles[variant],
        className,
      )}
    >
      {face.latex !== undefined ? <MathLabel latex={face.latex} /> : face.label}
    </button>
  );
}

/** Math drawn by MathQuill as a key's face. Only a picture: inert, so the
 *  button keeps its pointer cursor (MathQuill gives math a text cursor),
 *  MathQuill's hidden textarea can't take focus, and it isn't read out (the
 *  Key's ariaLabel is). A template's empty slots (\sum's limits) take no space. */
function MathLabel({ latex }: { latex: string }) {
  return (
    <span inert className="[&_.mq-empty]:hidden">
      <StaticMath latex={latex} />
    </span>
  );
}

function Sup({ children }: { children: React.ReactNode }) {
  return <sup className="text-[0.6em] leading-none">{children}</sup>;
}

// ── Segmented control ────────────────────────────────────────────────────────

/** A row of buttons, one per option, the chosen one lit: the keypad tabs and modes. */
function Segmented<T extends string>({ label, options, value, onChange, className }: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (option: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex rounded overflow-hidden border border-border text-[10px]', className)}>
      {options.map((option, i) => (
        <button
          key={option}
          role="radio"
          aria-checked={value === option}
          // On pointer down, so the math field keeps its focus; a click with
          // no pointer (detail 0) is the keyboard's Enter or Space.
          onPointerDown={(e) => { e.preventDefault(); onChange(option); }}
          onClick={(e) => { if (e.detail === 0) onChange(option); }}
          className={cn(
            'flex-1 px-2.5 py-1.5 cursor-pointer',
            i > 0 && 'border-l border-border',
            value === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

export default function Keypad({ mathfieldRef, commitRef, modes, onModesChange, onClearHistory, canUndo, canRedo, onUndo, onRedo }: Props) {
  const [tab, setTab] = useState<Tab>('main');
  const [shifted, setShifted] = useState(false);

  const mf = () => mathfieldRef.current;

  /** A key for a function MathQuill writes as `\operatorname{name}` (nCr,
   *  round), labelled with its name; pressing it gives the name and "(". */
  const namedCallKey = (name: string) => (
    <Key key={name} className="flex-1" variant="fn" label={name}
      onPress={() => call(mf(), operatorName(name))} />
  );

  // ── Toolbar ────────────────────────────────────────────────────────────────

  const toolbar = (
    // On a phone the row is too narrow for everything: the modes go to a row
    // of their own below, each taking half of it. (So there they come last in
    // sight, but not in tab order.)
    <div className="flex flex-wrap items-center px-2 py-2 border-b border-border bg-card gap-2 sm:gap-2.5 text-xs">
      <Segmented label="Keys" className="font-medium" options={['main', 'abc', 'advanced'] as const} value={tab} onChange={setTab} />

      <div className="flex-1" />

      <div className="flex gap-2 sm:gap-2.5 order-last basis-full sm:order-none sm:basis-auto">
        <Segmented label="Number format" className="font-bold flex-1 sm:flex-none" options={['EXACT', 'DEC'] as const} value={modes.numberFormat}
          onChange={(numberFormat) => onModesChange({ ...modes, numberFormat })} />
        <Segmented label="Angle unit" className="font-bold flex-1 sm:flex-none" options={['RAD', 'DEG'] as const} value={modes.angle}
          onChange={(angle) => onModesChange({ ...modes, angle })} />
      </div>

      {/* Undo / Redo pair */}
      <div className="flex rounded overflow-hidden border border-border text-muted-foreground">
        <button
          onPointerDown={(e) => { e.preventDefault(); onUndo(); }}
          disabled={!canUndo}
          className={cn(
            'px-2.5 py-1.5 border-r border-border',
            canUndo ? 'hover:text-foreground hover:bg-secondary/50 cursor-pointer' : 'opacity-35 cursor-not-allowed',
          )}
          aria-label="Undo"
        >
          <Undo2 size={12} />
        </button>
        <button
          onPointerDown={(e) => { e.preventDefault(); onRedo(); }}
          disabled={!canRedo}
          className={cn(
            'px-2.5 py-1.5',
            canRedo ? 'hover:text-foreground hover:bg-secondary/50 cursor-pointer' : 'opacity-35 cursor-not-allowed',
          )}
          aria-label="Redo"
        >
          <Redo2 size={12} />
        </button>
      </div>

      <button
        onPointerDown={(e) => { e.preventDefault(); onClearHistory(); }}
        className="border border-border rounded px-2.5 py-1.5 text-[10px] font-medium text-muted-foreground hover:text-foreground cursor-pointer whitespace-nowrap"
      >
        clear all
      </button>
    </div>
  );

  // ── Main tab ───────────────────────────────────────────────────────────────

  const mainTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Row 1 — powers & roots */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label={<>a<Sup>2</Sup></>}
          onPress={() => { cmd(mf(), '^'); typedText(mf(), '2'); keystroke(mf(), 'Right'); }} />
        <Key className="flex-1" variant="fn" label={<>a<Sup>b</Sup></>}
          onPress={() => cmd(mf(), '^')} />
        <Key className="flex-1" variant="fn" ariaLabel="square root"
          latex={String.raw`\sqrt{\ }`}
          onPress={() => cmd(mf(), '\\sqrt')} />
        <Key className="flex-1" variant="fn" ariaLabel="nth root"
          latex={String.raw`\sqrt[n]{\ }`}
          onPress={() => cmd(mf(), '\\nthroot')} />
        <Key className="flex-1" variant="fn" label="│a│"
          onPress={() => { write(mf(), '\\left|\\right|'); keystroke(mf(), 'Left'); }} />
        <Key className="flex-1" variant="fn" label={<span className="italic">a/b</span>}
          onPress={() => cmd(mf(), '\\frac')} />
        <Key className="flex-1" variant="op" label="×"
          onPress={() => write(mf(), '\\cdot')} />
        {/* Like Desmos, ÷ starts a fraction over what's before the cursor. */}
        <Key className="flex-1" variant="op" label="÷"
          onPress={() => typedText(mf(), '/')} />
      </div>

      {/* Row 2 — trig */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label="sin"
          onPress={() => call(mf(), '\\sin')} />
        <Key className="flex-1" variant="fn" label="cos"
          onPress={() => call(mf(), '\\cos')} />
        <Key className="flex-1" variant="fn" label="tan"
          onPress={() => call(mf(), '\\tan')} />
        <Key className="flex-1" variant="fn" label={<>sin<Sup>−1</Sup></>}
          onPress={() => call(mf(), '\\sin^{-1}')} />
        <Key className="flex-1" variant="fn" label={<>cos<Sup>−1</Sup></>}
          onPress={() => call(mf(), '\\cos^{-1}')} />
        <Key className="flex-1" variant="fn" label={<>tan<Sup>−1</Sup></>}
          onPress={() => call(mf(), '\\tan^{-1}')} />
        <Key className="flex-1" variant="op" label="+"
          onPress={() => write(mf(), '+')} />
        <Key className="flex-1" variant="op" label="−"
          onPress={() => write(mf(), '-')} />
      </div>

      {/* Row 3 — log / exp / constants */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label="ln"
          onPress={() => call(mf(), '\\ln')} />
        <Key className="flex-1" variant="fn" label="log"
          onPress={() => call(mf(), '\\log')} />
        <Key className="flex-1" variant="fn" label={<>e<Sup>x</Sup></>}
          onPress={() => { write(mf(), 'e'); cmd(mf(), '^'); }} />
        <Key className="flex-1" variant="fn" label="π"
          onPress={() => write(mf(), '\\pi')} />
        <Key className="flex-1" variant="fn" label="e"
          onPress={() => typedText(mf(), 'e')} />
        <Key className="flex-1" variant="fn" label="!"
          onPress={() => write(mf(), '!')} />
        <Key className="flex-1" variant="fn" label="←"
          onPress={() => keystroke(mf(), 'Left')} />
        <Key className="flex-1" variant="fn" label="→"
          onPress={() => keystroke(mf(), 'Right')} />
      </div>

      {/* Row 4 — delimiters */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label="("   onPress={() => typedText(mf(), '(')} />
        <Key className="flex-1" variant="fn" label=")"   onPress={() => typedText(mf(), ')')} />
        <Key className="flex-1" variant="fn" label="["   onPress={() => typedText(mf(), '[')} />
        <Key className="flex-1" variant="fn" label="]"   onPress={() => typedText(mf(), ']')} />
        <Key className="flex-1" variant="fn" label=","   onPress={() => write(mf(), ',')} />
        <Key className="flex-1" variant="fn" label="."   onPress={() => typedText(mf(), '.')} />
        <Key className="flex-1" variant="fn" label="%"   onPress={() => write(mf(), '\\%\\operatorname{of}')} />
        <Key className="flex-1" variant="fn" label="ans" onPress={() => write(mf(), operatorName('ans'))} />
      </div>

      {/* Row 5 — utility + actions */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn"   label="∞"
          onPress={() => write(mf(), '\\infty')} />
        <Key className="flex-1" variant="fn"   label={<>10<Sup>x</Sup></>}
          onPress={() => { write(mf(), '10'); cmd(mf(), '^'); }} />
        {namedCallKey('nPr')}
        {namedCallKey('nCr')}
        <Key className="flex-1" variant="dark" label="⌫"
          onPress={() => keystroke(mf(), 'Backspace')} />
        <Key className="flex-1" variant="blue" label="↵"
          onPress={() => commitRef.current?.()} />
      </div>
    </div>
  );

  // ── ABC tab ────────────────────────────────────────────────────────────────

  const letter = (c: string) => shifted ? c.toUpperCase() : c;

  const abcTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Number row: 1–9, 0 */}
      <div className="flex gap-1">
        {'1234567890'.split('').map((c) => (
          <Key key={c} className="flex-1" variant="fn" label={c}
            onPress={() => typedText(mf(), c)} />
        ))}
      </div>

      {/* Row 1: q w e r t y u i o p */}
      <div className="flex gap-1">
        {'qwertyuiop'.split('').map((c) => (
          <Key key={c} className="flex-1" variant="fn"
            label={<i>{letter(c)}</i>}
            onPress={() => typedText(mf(), letter(c))}
          />
        ))}
      </div>

      {/* Row 2: a s d f g h j k l */}
      <div className="flex gap-1 px-[4.5%]">
        {'asdfghjkl'.split('').map((c) => (
          <Key key={c} className="flex-1" variant="fn"
            label={<i>{letter(c)}</i>}
            onPress={() => typedText(mf(), letter(c))}
          />
        ))}
      </div>

      {/* Row 3: = z x c v b n m _ ⌫ */}
      <div className="flex gap-1">
        {(['=', 'z', 'x', 'c', 'v', 'b', 'n', 'm', '_'] as const).map((c) => (
          <Key key={c} className="flex-1" variant="fn"
            label={<i>{letter(c)}</i>}
            onPress={() => typedText(mf(), letter(c))}
          />
        ))}
        <Key className="flex-1" variant="dark" label="⌫"
          onPress={() => keystroke(mf(), 'Backspace')} />
      </div>

      {/* Row 4: ⇧ { } < > * ' ↵ — six columns, like the other tabs' last
          rows, so ⇧ and ↵ match their keys; the symbols share the middle four. */}
      <div className="grid grid-cols-6 gap-1">
        <Key
          variant={shifted ? 'blue' : 'dark'}
          label={<ChevronUp size={14} />}
          onPress={() => setShifted((s) => !s)}
        />
        <div className="col-span-4 flex gap-1">
          {(['{', '}', '<', '>', '*', "'"] as const).map((c) => (
            <Key key={c} className="flex-1" variant="fn" label={c}
              onPress={() => typedText(mf(), c)} />
          ))}
        </div>
        <Key variant="blue" label="↵"
          onPress={() => commitRef.current?.()} />
      </div>
    </div>
  );

  // ── Advanced tab ───────────────────────────────────────────────────────────

  const advancedTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Row 1 — integrals & derivatives */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" ariaLabel="integral"
          latex={String.raw`\int dx`}
          onPress={() => { write(mf(), '\\int d'); keystroke(mf(), 'Left'); }}
        />
        <Key className="flex-1" variant="fn"
          ariaLabel="definite integral"
          latex={String.raw`\int_a^b`}
          // Into the lower limit; Tab then goes to the upper one, then the body.
          onPress={() => { write(mf(), '\\integral_{}^{} d'); keystroke(mf(), 'Left Left Down'); }}
        />
        <Key className="flex-1" variant="fn"
          ariaLabel="derivative"
          latex={String.raw`\frac{d}{dx}`}
          // Into the denominator, after its d, to type the variable.
          onPress={() => { write(mf(), '\\frac{d}{d}'); keystroke(mf(), 'Left'); }}
        />
        <Key className="flex-1" variant="fn"
          ariaLabel="partial derivative"
          latex={String.raw`\frac{\partial}{\partial x}`}
          onPress={() => { write(mf(), '\\frac{\\partial}{\\partial}'); keystroke(mf(), 'Left'); }}
        />
        <Key className="flex-1" variant="fn"
          ariaLabel="nth derivative"
          latex={String.raw`\frac{d^n}{dx^n}`}
          onPress={() => {
            write(mf(), '\\frac{d^{}}{d^{}}');
            // Into the denominator, out of its exponent, up to the numerator's.
            keystroke(mf(), 'Left Left Up');
          }}
        />
        <Key className="flex-1" variant="fn"
          label="lim"
          onPress={() => { write(mf(), '\\lim_{}'); keystroke(mf(), 'Left'); }}
        />
      </div>

      {/* Row 2 — sum, product, CAS operations */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn"
          ariaLabel="sum"
          latex={String.raw`\sum`}
          // MathQuill puts the cursor in the lower limit; Tab then goes to the
          // upper one, then the body.
          onPress={() => cmd(mf(), '\\sum')}
        />
        <Key className="flex-1" variant="fn"
          ariaLabel="product"
          latex={String.raw`\prod`}
          onPress={() => cmd(mf(), '\\prod')}
        />
        {['solve', 'simplify', 'factor', 'expand'].map(namedCallKey)}
      </div>

      {/* Row 3 — limit arrow, remainder, divisors & extremes */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label="→"  onPress={() => write(mf(), '\\to')} />
        {['mod', 'gcd', 'lcm', 'min', 'max'].map(namedCallKey)}
      </div>

      {/* Row 4 — stats & rounding */}
      <div className="flex gap-1">
        {['mean', 'stdev', 'stdevp', 'round', 'floor', 'ceil'].map(namedCallKey)}
      </div>

      {/* Row 5 — greek letters + actions */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn"   label="α"  onPress={() => write(mf(), '\\alpha')} />
        <Key className="flex-1" variant="fn"   label="β"  onPress={() => write(mf(), '\\beta')} />
        <Key className="flex-1" variant="fn"   label="θ"  onPress={() => write(mf(), '\\theta')} />
        <Key className="flex-1" variant="fn"   label="λ"  onPress={() => write(mf(), '\\lambda')} />
        <Key className="flex-1" variant="dark" label="⌫"
          onPress={() => keystroke(mf(), 'Backspace')} />
        <Key className="flex-1" variant="blue" label="↵"
          onPress={() => commitRef.current?.()} />
      </div>
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col bg-card border-t border-border">
      {toolbar}
      {tab === 'main'     && mainTab}
      {tab === 'abc'      && abcTab}
      {tab === 'advanced' && advancedTab}
    </div>
  );
}
