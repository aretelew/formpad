'use client';

import { useEffect, useRef, useState } from 'react';
import { functionOperatorNames } from '@/lib/functionHints';
import '../lab.css';

// One editable math field from one engine, with the same insert buttons for
// each, so the engines can be compared on rendering and editing behaviour.
// Each engine runs on its own route inside an iframe (see ../page.tsx) so their
// styles stay apart.

export type EngineId = 'mathquill' | 'mathlive';

type Handle = {
  latex: () => string;
  focus: () => void;
  insert: (action: Action) => void;
};

type Action = 'square' | 'sqrt' | 'nthroot' | 'frac' | 'int' | 'sum' | 'lim' | 'abs' | 'sin';

const ACTIONS: { id: Action; label: string }[] = [
  { id: 'square', label: 'x²' },
  { id: 'sqrt', label: '√' },
  { id: 'nthroot', label: 'ⁿ√' },
  { id: 'frac', label: 'a/b' },
  { id: 'abs', label: '|a|' },
  { id: 'sin', label: 'sin' },
  { id: 'int', label: '∫' },
  { id: 'sum', label: 'Σ' },
  { id: 'lim', label: 'lim' },
];

// Same field config as the calculator (components/HistoryRow.tsx).
const MQ_CONFIG = {
  autoOperatorNames: `sin cos tan ln log ${functionOperatorNames}`,
  autoCommands: 'pi theta',
};

// MathQuill's editing API.
type MQField = {
  latex: (v?: string) => string;
  focus: () => void;
  write: (v: string) => void;
  cmd: (v: string) => void;
  typedText: (v: string) => void;
};

function mathQuillHandle(mf: MQField): Handle {
  return {
    latex: () => mf.latex(),
    focus: () => mf.focus(),
    insert: (a) => {
      switch (a) {
        case 'square': mf.write('^{2}'); break;
        case 'sqrt': mf.cmd('\\sqrt'); break;
        case 'nthroot': mf.cmd('\\nthroot'); break;
        case 'frac': mf.cmd('\\frac'); break;
        case 'abs': mf.write('\\left|\\right|'); break;
        case 'sin': mf.write('\\sin'); mf.typedText('('); break;
        case 'int': mf.cmd('\\int'); break;
        case 'sum': mf.cmd('\\sum'); break;
        case 'lim': mf.write('\\lim_{}'); break;
      }
    },
  };
}

async function mount(engine: EngineId, el: HTMLElement, tex: string, onEdit: () => void): Promise<Handle> {
  if (engine === 'mathquill') {
    const { loadMathQuill } = await import('@/lib/loadMathQuill');
    const MQ = await loadMathQuill();
    (window as any).__labMQ = MQ; // for poking at from devtools
    const mf = MQ.MathField(el, { ...MQ_CONFIG, handlers: { edit: onEdit } });
    mf.latex(tex);
    return mathQuillHandle(mf as unknown as MQField);
  }

  const { MathfieldElement } = await import('mathlive');
  MathfieldElement.fontsDirectory = '/lab/mathlive-fonts';
  MathfieldElement.soundsDirectory = null;
  const mf = new MathfieldElement();
  mf.mathVirtualKeyboardPolicy = 'manual';
  mf.value = tex;
  mf.addEventListener('input', onEdit);
  mf.style.cssText = 'display:block;width:100%;background:transparent;border:none;color:inherit;font-size:inherit;outline:none;--caret-color:#2b7fff;--selection-background-color:#2b7fff44;';
  el.appendChild(mf);
  const LATEX: Record<Action, string> = {
    square: '^{2}',
    sqrt: '\\sqrt{#0}',
    nthroot: '\\sqrt[#?]{#0}',
    frac: '\\frac{#0}{#?}',
    abs: '\\left|#0\\right|',
    sin: '\\sin\\left(#0\\right)',
    int: '\\int_{#?}^{#?}#0\\,\\mathrm{d}#?',
    sum: '\\sum_{#?}^{#?}#0',
    lim: '\\lim_{#?}#0',
  };
  return {
    latex: () => mf.getValue('latex'),
    focus: () => mf.focus(),
    insert: (a) => { mf.insert(LATEX[a], { format: 'latex', selectionMode: 'placeholder' }); },
  };
}

export default function EngineHarness({
  engine,
  font,
  tex,
}: {
  engine: EngineId;
  font: string | null;
  tex: string;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<Handle | null>(null);
  const [latex, setLatex] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    let cancelled = false;
    const onEdit = () => setLatex(handleRef.current?.latex() ?? '');
    mount(engine, el, tex, onEdit)
      .then((h) => {
        if (cancelled) return;
        handleRef.current = h;
        setLatex(h.latex());
      })
      .catch((e) => setError(String(e)));
    return () => {
      cancelled = true;
      el.innerHTML = '';
      handleRef.current = null;
    };
  }, [engine, tex]);

  const fontOverride = font && engine !== 'mathlive';

  return (
    <div className="w-full self-stretch flex flex-col gap-3 p-4 text-foreground">
      <div
        className={fontOverride ? 'lab-mq' : undefined}
        style={fontOverride ? ({ '--lab-font': font, '--lab-var-style': 'italic' } as React.CSSProperties) : undefined}
      >
        <div
          ref={fieldRef}
          className="min-h-[72px] flex items-center rounded-md border border-border bg-background px-4 py-3 overflow-x-auto"
          style={{ fontSize: 24 }}
        />
      </div>

      {engine === 'mathlive' && font && (
        <p className="text-xs text-amber-400">
          MathLive draws inside its own shadow DOM with bundled KaTeX fonts, so the font option can’t be applied here.
        </p>
      )}
      {error && <p className="text-xs text-red-400">Failed to load: {error}</p>}

      <div className="flex flex-wrap gap-1">
        {ACTIONS.map((a) => (
          <button
            key={a.id}
            onPointerDown={(e) => {
              e.preventDefault();
              handleRef.current?.insert(a.id);
              handleRef.current?.focus();
              setLatex(handleRef.current?.latex() ?? '');
            }}
            className="h-8 min-w-10 px-2 rounded bg-secondary hover:bg-secondary/70 text-sm cursor-pointer"
          >
            {a.label}
          </button>
        ))}
      </div>

      <div className="text-[11px] text-muted-foreground">
        <div className="uppercase tracking-wider mb-1">LaTeX out</div>
        <code className="block font-mono text-foreground/80 break-all">{latex || '—'}</code>
      </div>
    </div>
  );
}
