'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

type Engine = { id: string; name: string; version: string; notes: string[] };

const ENGINES: Engine[] = [
  {
    id: 'mathquill',
    name: 'MathQuill (what the calculator uses)',
    version: 'Desmos fork, vendored in vendor/mathquill · full build · MPL-2.0',
    notes: [
      'Built from source by npm run build:mathquill',
      'Supports typing \\commands (backslash box)',
      'Plus the app’s CSS fixes from globals.css',
    ],
  },
  {
    id: 'mathlive',
    name: 'MathLive',
    version: 'mathlive 0.111.4 · web component · MIT',
    notes: [
      'Same authors as Compute Engine (already used here)',
      'Shadow DOM with bundled KaTeX fonts: hard to restyle',
      'Was replaced by MathQuill earlier in this project',
    ],
  },
];

const PRESETS: { label: string; tex: string }[] = [
  { label: 'Radicals', tex: String.raw`\sqrt{x}+\sqrt[3]{x}+\sqrt[n]{a^2+b^2}` },
  { label: 'Trig', tex: String.raw`\sin^{-1}\left(\frac{\pi}{4}\right)+\cos\left(2\pi x\right)` },
  { label: 'Fractions', tex: String.raw`\frac{1}{1+\frac{1}{x}}+\frac{a^2}{b_1}` },
  { label: 'Calculus', tex: String.raw`\int_0^1x^2\,dx+\sum_{n=1}^{10}\frac{1}{n^2}` },
  { label: 'Limits & abs', tex: String.raw`\lim_{x\to0}\frac{\sin\left(x\right)}{x}+\left|x-3\right|` },
  { label: 'Functions', tex: String.raw`\operatorname{nCr}\left(5,2\right)+\operatorname{floor}\left(2.7\right)` },
  { label: 'Empty', tex: '' },
];

export default function EngineCompare({ fonts }: { fonts: { id: string; label: string }[] }) {
  const [preset, setPreset] = useState(0);
  const [font, setFont] = useState('default');
  const tex = PRESETS[preset].tex;
  const qs = (id: string) => `/lab/engines/${id}?font=${font}&tex=${encodeURIComponent(tex)}`;

  const seg = (active: boolean) =>
    cn('px-3 py-1.5 text-xs cursor-pointer', active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground');

  return (
    <main className="w-full max-w-[1500px] mx-auto px-6 py-10 self-start">
      <header className="mb-6 max-w-3xl">
        <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Engine lab</p>
        <h1 className="text-2xl font-semibold mb-2">Math input engines</h1>
        <p className="text-sm text-muted-foreground">
          The same expression in each engine. Click into a field and type, use the buttons to insert structures, and
          check the LaTeX each one produces (that’s what Compute Engine evaluates). Each engine runs in its own frame so
          their styles don’t mix. The app’s global MathQuill fixes (radicals, colours) apply to the MathQuill frame.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3 mb-6">
        <div className="flex rounded overflow-hidden border border-border">
          {PRESETS.map((p, i) => (
            <button key={p.label} className={seg(i === preset)} onClick={() => setPreset(i)}>{p.label}</button>
          ))}
        </div>
        <div className="flex rounded overflow-hidden border border-border">
          {fonts.map((f) => (
            <button key={f.id} className={seg(f.id === font)} onClick={() => setFont(f.id)}>{f.label}</button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {ENGINES.map((e) => (
          <section key={e.id} className="flex flex-col rounded-md border border-border overflow-hidden bg-card">
            <div className="px-4 pt-3 pb-2 border-b border-border">
              <h2 className="text-sm font-semibold">{e.name}</h2>
              <p className="text-[11px] text-muted-foreground font-mono">{e.version}</p>
              <ul className="mt-2 text-xs text-muted-foreground list-disc pl-4 space-y-0.5">
                {e.notes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            </div>
            <iframe key={qs(e.id)} src={qs(e.id)} title={e.name} className="w-full h-[300px] bg-background" />
          </section>
        ))}
      </div>
    </main>
  );
}
