import type { Metadata } from 'next';
import {
  Geist,
  Geist_Mono,
  STIX_Two_Text,
  Fira_Sans,
  Instrument_Serif,
  IBM_Plex_Sans,
} from 'next/font/google';
import { cn } from '@/lib/utils';
import MathPreview from './MathPreview';
import './lab.css';

// Font lab: side-by-side keypad typography options. Not linked from the app.

export const metadata: Metadata = { title: 'Font lab · Keypad' };

const geist = Geist({ subsets: ['latin'] });
const geistMono = Geist_Mono({ subsets: ['latin'] });
const stix = STIX_Two_Text({ subsets: ['latin'], style: ['normal', 'italic'] });
const fira = Fira_Sans({ subsets: ['latin'], weight: ['400', '500'], style: ['normal', 'italic'] });
const instrument = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'] });
const plex = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500'], style: ['normal', 'italic'] });

const SERIF = 'Symbola, "Times New Roman", serif';
const KATEX = 'KaTeX_Main, "Times New Roman", serif';
const ff = (f: { style: { fontFamily: string } }) => f.style.fontFamily;

// ── Variants ────────────────────────────────────────────────────────────────

type Variant = {
  id: string;
  name: string;
  blurb: string;
  keyFont: string;      // function names, operators, digits
  varFont: string;      // single-letter variables: a, b, x, e, n
  varItalic: boolean;
  displayFont: string;  // the input / history area
  keySize?: string;
  keyWeight?: number;
  tag?: string;
};

const VARIANTS: Variant[] = [
  {
    id: 'A',
    name: 'Classic serif',
    tag: 'current',
    blurb: 'What’s live now. Keys match the display exactly. Desmos does the same thing (serif keys, Arial toolbar).',
    keyFont: SERIF, varFont: SERIF, varItalic: false, displayFont: SERIF,
  },
  {
    id: 'B',
    name: 'Geist keys',
    tag: 'before',
    blurb: 'What you had before: modern sans keys, serif display. Clean, but the two halves don’t match.',
    keyFont: ff(geist), varFont: ff(geist), varItalic: false, displayFont: SERIF, keySize: '14px',
  },
  {
    id: 'C',
    name: 'Hybrid',
    tag: 'my pick',
    blurb: 'Geist for function names and symbols; serif italic only for variables (a, b, x, e). Modern chrome, but the letters still read as math.',
    keyFont: ff(geist), varFont: SERIF, varItalic: true, displayFont: SERIF, keySize: '15px',
  },
  {
    id: 'D',
    name: 'Geist everywhere',
    blurb: 'Display switches to Geist too, with italic variables. Fully modern and consistent, but less like textbook math.',
    keyFont: ff(geist), varFont: ff(geist), varItalic: true, displayFont: ff(geist), keySize: '15px',
  },
  {
    id: 'E',
    name: 'STIX Two',
    blurb: 'A newer scientific serif made for math publishing. Still a serif, but sharper and less dated than Times.',
    keyFont: ff(stix), varFont: ff(stix), varItalic: true, displayFont: ff(stix), keySize: '17px',
  },
  {
    id: 'F',
    name: 'Fira Sans',
    blurb: 'The sans family behind Fira Math, a sans-serif math font. Friendly and readable, with italic variables.',
    keyFont: ff(fira), varFont: ff(fira), varItalic: true, displayFont: ff(fira), keySize: '15px',
  },
  {
    id: 'G',
    name: 'Geist Mono',
    blurb: 'Monospace on keys and display. Technical, developer-tool feel; every key lines up the same width.',
    keyFont: ff(geistMono), varFont: ff(geistMono), varItalic: false, displayFont: ff(geistMono), keySize: '14px',
  },
  {
    id: 'H',
    name: 'IBM Plex Sans',
    blurb: 'Engineered, slightly mechanical sans. Distinct from Geist without feeling playful.',
    keyFont: ff(plex), varFont: ff(plex), varItalic: true, displayFont: ff(plex), keySize: '15px',
  },
  {
    id: 'I',
    name: 'Instrument Serif',
    blurb: 'A contemporary display serif. Editorial and stylish rather than old-fashioned, but quite decorative for a tool.',
    keyFont: ff(instrument), varFont: ff(instrument), varItalic: true, displayFont: ff(instrument), keySize: '19px',
  },
  {
    id: 'J',
    name: 'KaTeX / Computer Modern',
    blurb: 'The LaTeX look (already bundled with the app via KaTeX). Academic and precise; reads as old school.',
    keyFont: KATEX, varFont: KATEX, varItalic: true, displayFont: KATEX, keySize: '16px',
  },
];

// ── Key labels ──────────────────────────────────────────────────────────────
// f = upright text, v = variable letter, sup = superscript

type Part = { f: string } | { v: string } | { sup: Part[] };
const f = (s: string): Part => ({ f: s });
const v = (s: string): Part => ({ v: s });
const sup = (...p: Part[]): Part => ({ sup: p });

const ROWS: Part[][][] = [
  [[v('a'), sup(f('2'))], [v('a'), sup(v('b'))], [f('√')], [sup(v('n')), f('√')], [f('|'), v('a'), f('|')], [v('a'), f('/'), v('b')], [f('×')], [f('÷')]],
  [[f('sin')], [f('cos')], [f('tan')], [f('sin'), sup(f('−1'))], [f('cos'), sup(f('−1'))], [f('tan'), sup(f('−1'))], [f('+')], [f('−')]],
  [[f('ln')], [f('log')], [v('e'), sup(v('x'))], [f('π')], [v('e')], [f('!')], [f('←')], [f('→')]],
  [[f('(')], [f(')')], [f('[')], [f(']')], [f(',')], [f('.')], [f('%')], [f('ans')]],
];
const LAST_ROW: Part[][] = [[f('∞')], [f('10'), sup(v('x'))], [f('nPr')], [f('nCr')]];

function Label({ parts, vr }: { parts: Part[]; vr: Variant }) {
  return (
    <>
      {parts.map((p, i) => {
        if ('sup' in p) return <sup key={i} className="text-[0.6em] leading-none"><Label parts={p.sup} vr={vr} /></sup>;
        if ('v' in p) return <span key={i} style={{ fontFamily: vr.varFont, fontStyle: vr.varItalic ? 'italic' : 'normal' }}>{p.v}</span>;
        return <span key={i}>{p.f}</span>;
      })}
    </>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

// Rendered with real MathQuill, so radicals, fractions and spacing are exact.
function Display({ vr }: { vr: Variant }) {
  // MathQuill italicizes variables by default; the serif variants keep that.
  const italicVars = vr.displayFont === SERIF || vr.varItalic;
  return (
    <div className="border-b border-border">
      {/* history row */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-border/60 text-muted-foreground">
        <MathPreview latex={String.raw`\sin\left(\frac{\pi}{4}\right)`} font={vr.displayFont} italicVars={italicVars} size={17} />
        <span style={{ fontFamily: vr.displayFont, fontSize: 17 }}>0.7071</span>
      </div>
      {/* input row */}
      <div className="px-5 py-5 text-foreground">
        <MathPreview
          latex={String.raw`\cos\left(2\pi x\right)+\sqrt{a^2+b^2}-\sqrt[3]{x}`}
          font={vr.displayFont}
          italicVars={italicVars}
          size={24}
        />
      </div>
    </div>
  );
}

function Toolbar() {
  const seg = 'px-2.5 py-1.5';
  return (
    <div className={cn('flex items-center gap-2 px-2 py-2 border-b border-border bg-card text-[10px] font-medium', geist.className)}>
      <div className="flex rounded overflow-hidden border border-border">
        <span className={cn(seg, 'bg-primary text-primary-foreground')}>main</span>
        <span className={cn(seg, 'text-muted-foreground')}>abc</span>
        <span className={cn(seg, 'text-muted-foreground')}>advanced</span>
      </div>
      <div className="flex-1" />
      <div className="flex rounded overflow-hidden border border-border font-bold">
        <span className={cn(seg, 'bg-primary text-primary-foreground')}>RAD</span>
        <span className={cn(seg, 'text-muted-foreground')}>DEG</span>
      </div>
      <span className={cn(seg, 'rounded border border-border text-muted-foreground')}>clear all</span>
    </div>
  );
}

function Keys({ vr }: { vr: Variant }) {
  const key = 'flex flex-1 items-center justify-center rounded h-10 bg-secondary text-foreground select-none';
  const style = { fontFamily: vr.keyFont, fontSize: vr.keySize ?? '16px', fontWeight: vr.keyWeight };
  return (
    <div className="flex flex-col gap-1 p-1.5" style={style}>
      {ROWS.map((row, r) => (
        <div key={r} className="flex gap-1">
          {row.map((parts, k) => <div key={k} className={key}><Label parts={parts} vr={vr} /></div>)}
        </div>
      ))}
      <div className="flex gap-1">
        {LAST_ROW.map((parts, k) => <div key={k} className={key}><Label parts={parts} vr={vr} /></div>)}
        <div className={cn(key, 'bg-muted-foreground/15', geist.className)}>⌫</div>
        <div className={cn(key, 'bg-primary text-primary-foreground')}>↵</div>
      </div>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function FontLab() {
  return (
    <main className={cn('w-full max-w-[1400px] mx-auto px-6 py-10', geist.className)}>
      <header className="mb-8 max-w-3xl">
        <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Font lab</p>
        <h1 className="text-2xl font-semibold mb-2">Keypad typography</h1>
        <p className="text-sm text-muted-foreground">
          Ten options for the key labels, each shown with the display it would sit under. The toolbar stays Geist in all of them.
          Options D through J also change the display font, which means restyling MathQuill.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        {VARIANTS.map((vr) => (
          <section key={vr.id} id={vr.id} className="flex flex-col">
            <div className="flex items-baseline gap-2 mb-1">
              <span className="text-sm font-mono text-muted-foreground">{vr.id}</span>
              <h2 className="text-base font-semibold">{vr.name}</h2>
              {vr.tag && (
                <span className={cn(
                  'text-[10px] uppercase tracking-wider rounded px-1.5 py-0.5',
                  vr.tag === 'my pick' ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
                )}>{vr.tag}</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mb-3 min-h-[2.5em]">{vr.blurb}</p>
            <div className="rounded-md border border-border overflow-hidden bg-background">
              <Display vr={vr} />
              <Toolbar />
              <Keys vr={vr} />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
