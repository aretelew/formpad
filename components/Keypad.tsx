'use client';

import { useState } from 'react';
import { Undo2, Redo2, ChevronUp, Grid2x2Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FieldHandle } from '@/types/mathfield';
import { insertFunctionCall, operatorName } from '@/lib/functionHints';
import type { Modes } from '@/lib/modes';
import RootLabel from './RootLabel';
import StaticMath from './StaticMath';
import ModeSettings from './ModeSettings';
import { EdgeButton, EdgeChoice, EdgeDivider } from './EdgeBar';
import { pressHandlers } from './press';

const TABS = ['main', 'abc', 'advanced', 'matrix'] as const;
type Tab = (typeof TABS)[number];
type Variant = 'fn' | 'op' | 'dark' | 'blue';

interface Props {
  mathfieldRef: React.RefObject<FieldHandle | null>;
  commitRef: React.RefObject<(() => void) | null>;
  modes: Modes;
  onModesChange: (modes: Modes) => void;
  onClearHistory: () => void;
  canClear: boolean;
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

function resizeMatrix(mf: FieldHandle | null | undefined, dimension: 'row' | 'column', by: 1 | -1) {
  mf?.resizeMatrix(dimension, by);
  mf?.focus();
}

// ── Key button ───────────────────────────────────────────────────────────────

/** A key's face: plain text or JSX, or `latex` drawn by MathQuill like the
 *  input (e.g. the ∑). A drawn one needs `ariaLabel`, as it isn't read out
 *  (see MathLabel and RootLabel). */
type KeyFace =
  | { label: React.ReactNode; latex?: never; ariaLabel?: string }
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
      {...pressHandlers(onPress)}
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

// ── Main component ───────────────────────────────────────────────────────────

export default function Keypad({ mathfieldRef, commitRef, modes, onModesChange, onClearHistory, canClear, canUndo, canRedo, onUndo, onRedo }: Props) {
  const [tab, setTab] = useState<Tab>('main');
  const [shifted, setShifted] = useState(false);

  const mf = () => mathfieldRef.current;

  /** A key for a function MathQuill writes as `\operatorname{name}` (nCr,
   *  round), labelled with its name; pressing it gives the name and "(". */
  const namedCallKey = (name: string) => (
    <Key key={name} className="flex-1" variant="fn" label={name}
      onPress={() => call(mf(), operatorName(name))} />
  );

  /** A key that types `c`. */
  const typedKey = (c: string, variant: Variant = 'fn', label: React.ReactNode = c) => (
    <Key key={c} className="flex-1" variant={variant} label={label}
      onPress={() => typedText(mf(), c)} />
  );

  // Keys on more than one tab.
  const powerKey = (
    <Key className="flex-1" variant="fn" label={<>a<Sup>b</Sup></>}
      onPress={() => cmd(mf(), '^')} />
  );
  const arrowKeys = (
    <>
      <Key className="flex-1" variant="fn" label="←"
        onPress={() => keystroke(mf(), 'Left')} />
      <Key className="flex-1" variant="fn" label="→"
        onPress={() => keystroke(mf(), 'Right')} />
    </>
  );
  const ansKey = (
    <Key className="flex-1" variant="fn" label="ans" onPress={() => write(mf(), operatorName('ans'))} />
  );
  const backspaceKey = (
    <Key className="flex-1" variant="dark" label="⌫"
      onPress={() => keystroke(mf(), 'Backspace')} />
  );
  const enterKey = (
    <Key className="flex-1" variant="blue" label="↵"
      onPress={() => commitRef.current?.()} />
  );

  // ── Toolbar ────────────────────────────────────────────────────────────────

  const toolbar = (
    // One row even on a phone, with no room to spare: nothing shrinks. Every
    // control runs the bar's full height, so the tabs' rule and the buttons'
    // hover sit on the line above the keys (components/EdgeBar.tsx).
    <div className="flex items-stretch border-b border-border bg-card [&>*]:shrink-0">
      <EdgeChoice label="Keys" tone="tab" className="px-2.5 sm:px-3" options={TABS} value={tab} onChange={setTab} />

      {/* ml-auto (not a spacer, which would add a gap) pushes the rest right. */}
      <ModeSettings className="ml-auto" modes={modes} onModesChange={onModesChange} />
      <EdgeDivider />
      <EdgeButton label="Undo" disabled={!canUndo} onPress={onUndo}><Undo2 size={14} /></EdgeButton>
      <EdgeButton label="Redo" disabled={!canRedo} onPress={onRedo}><Redo2 size={14} /></EdgeButton>
      <EdgeButton label="Clear all" tone="danger" disabled={!canClear} onPress={onClearHistory}><Trash2 size={14} /></EdgeButton>
    </div>
  );

  // ── Main tab ───────────────────────────────────────────────────────────────

  const mainTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Row 1 — powers & roots */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label={<>a<Sup>2</Sup></>}
          onPress={() => { cmd(mf(), '^'); typedText(mf(), '2'); keystroke(mf(), 'Right'); }} />
        {powerKey}
        <Key className="flex-1" variant="fn" ariaLabel="square root"
          label={<RootLabel />}
          onPress={() => cmd(mf(), '\\sqrt')} />
        <Key className="flex-1" variant="fn" ariaLabel="nth root"
          label={<RootLabel index="n" />}
          onPress={() => cmd(mf(), '\\nthroot')} />
        <Key className="flex-1" variant="fn" label="│a│"
          onPress={() => { write(mf(), '\\left|\\right|'); keystroke(mf(), 'Left'); }} />
        <Key className="flex-1" variant="fn" label={<span className="italic">a/b</span>}
          onPress={() => cmd(mf(), '\\frac')} />
        {/* Operators are typed, not written, so they leave an exponent as they
            do from the keyboard (charsThatBreakOutOfSupSub in HistoryRow.tsx). */}
        {typedKey('*', 'op', '×')}
        {/* Like Desmos, ÷ starts a fraction over what's before the cursor. */}
        {typedKey('/', 'op', '÷')}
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
        {typedKey('+', 'op')}
        {typedKey('-', 'op', '−')}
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
        {typedKey('e')}
        <Key className="flex-1" variant="fn" label="!"
          onPress={() => write(mf(), '!')} />
        {arrowKeys}
      </div>

      {/* Row 4 — delimiters */}
      <div className="flex gap-1">
        {typedKey('(')}
        {typedKey(')')}
        {typedKey('[')}
        {typedKey(']')}
        {typedKey(',')}
        {typedKey('.')}
        <Key className="flex-1" variant="fn" label="%"   onPress={() => write(mf(), '\\%\\operatorname{of}')} />
        {ansKey}
      </div>

      {/* Row 5 — utility + actions */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn"   label="∞"
          onPress={() => write(mf(), '\\infty')} />
        <Key className="flex-1" variant="fn"   label={<>10<Sup>x</Sup></>}
          onPress={() => { write(mf(), '10'); cmd(mf(), '^'); }} />
        {namedCallKey('nPr')}
        {namedCallKey('nCr')}
        {backspaceKey}
        {enterKey}
      </div>
    </div>
  );

  // ── ABC tab ────────────────────────────────────────────────────────────────

  const letter = (c: string) => shifted ? c.toUpperCase() : c;

  const abcTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Number row: 1–9, 0 */}
      <div className="flex gap-1">
        {'1234567890'.split('').map((c) => typedKey(c))}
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
        {backspaceKey}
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
          {['{', '}', '<', '>', '*', "'"].map((c) => typedKey(c))}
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
        {backspaceKey}
        {enterKey}
      </div>
    </div>
  );

  // ── Matrix tab ─────────────────────────────────────────────────────────────

  const digitKeys = (digits: string) => digits.split('').map((c) => typedKey(c, 'dark'));
  const matrixName = (name: string) => typedKey(name, 'fn', <i>{name}</i>);

  const matrixTab = (
    <div className="flex flex-col gap-1 p-1.5">
      {/* Row 1 — a matrix, and names to give it (A = …) */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" ariaLabel="new matrix" label={<Grid2x2Plus size={18} />}
          onPress={() => cmd(mf(), '\\matrix')} />
        {['A', 'B', 'C'].map(matrixName)}
        {digitKeys('789')}
        {typedKey('/', 'op', '÷')}
      </div>

      {/* Row 2 — the size of the matrix the cursor is in */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" ariaLabel="add a row" label="+row"
          onPress={() => resizeMatrix(mf(), 'row', 1)} />
        <Key className="flex-1" variant="fn" ariaLabel="remove the row" label="−row"
          onPress={() => resizeMatrix(mf(), 'row', -1)} />
        <Key className="flex-1" variant="fn" ariaLabel="add a column" label="+col"
          onPress={() => resizeMatrix(mf(), 'column', 1)} />
        <Key className="flex-1" variant="fn" ariaLabel="remove the column" label="−col"
          onPress={() => resizeMatrix(mf(), 'column', -1)} />
        {digitKeys('456')}
        {typedKey('*', 'op', '×')}
      </div>

      {/* Row 3 — inverse, transpose, powers */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" ariaLabel="inverse" label={<>a<Sup>−1</Sup></>}
          onPress={() => write(mf(), '^{-1}')} />
        <Key className="flex-1" variant="fn" ariaLabel="transpose" label={<>a<Sup>T</Sup></>}
          onPress={() => write(mf(), '^{T}')} />
        {powerKey}
        {typedKey('=')}
        {digitKeys('123')}
        {typedKey('-', 'op', '−')}
      </div>

      {/* Row 4 — delimiters, cursor */}
      <div className="flex gap-1">
        {typedKey('(')}
        {typedKey(')')}
        {arrowKeys}
        {digitKeys('0.')}
        {ansKey}
        {typedKey('+', 'op')}
      </div>

      {/* Row 5 — functions, the comma (in a matrix, to the next cell) + actions */}
      <div className="flex gap-1">
        <Key className="flex-1" variant="fn" label="det"
          onPress={() => call(mf(), '\\det')} />
        {['trace', 'rref'].map(namedCallKey)}
        {typedKey(',')}
        {backspaceKey}
        {enterKey}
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
      {tab === 'matrix'   && matrixTab}
    </div>
  );
}
