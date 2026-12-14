// Redraws MathQuill's stretchy symbols — the delimiters ( ) [ ] { } | ‖ ⟨ ⟩ and
// the √ — to match the math font, and places nth-root indices on the √.
// `watchMathShapes(el)` keeps an element's symbols drawn: now, after every
// change to its content, and when fonts load.
//
// MathQuill draws each of these as an SVG path of its own design, stretched to
// the content's height. Here each SVG's viewBox is set to its own size in px
// and the path rebuilt in px:
// - a delimiter is the math font's own outline (lib/delimiterGlyphs.ts), drawn
//   where the font would draw it; taller ones lengthen the outline's straight
//   runs, so the curved ends keep the font's profile;
// - the √ is a stroke shaped after the font's √ (its tick, down-stroke and
//   their angles), with a rising stroke long enough to reach the overbar. Its
//   width and colour come from CSS (`path.mq-stroke`, `--math-stroke` in
//   app/globals.css), shared with the overbar.

import { DELIMITER_GLYPHS, type DelimiterGlyph } from './delimiterGlyphs';

const f2 = (n: number) => n.toFixed(2);

/* ---------- delimiters ---------- */

// MathQuill's box for a one-line delimiter, in em: from BOX_ASCENT above the
// baseline to (BOX_HEIGHT - BOX_ASCENT) below it. A taller box holds taller
// content, and its delimiter grows by the difference.
const BOX_ASCENT = 0.95;
const BOX_HEIGHT = 1.1;
const UNITS_PER_EM = 1000;

type Command = { op: string; pts: [number, number][] };

/** 'M485 -120 Q342 -88 263.5 14 Z' -> commands with their points. */
function parsePath(path: string): Command[] {
  return path.match(/[MLQZ][^MLQZ]*/g)!.map((seg) => {
    const nums = seg.slice(1).trim().split(/\s+/).filter(Boolean).map(Number);
    const pts: [number, number][] = [];
    for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return { op: seg[0], pts };
  });
}

const PARSED = new Map<DelimiterGlyph, Command[]>(
  Object.values(DELIMITER_GLYPHS).map((g) => [g, parsePath(g.path)]),
);

/** The glyph's outline in px for a w × h box, at font size em. */
function drawDelimiter(glyph: DelimiterGlyph, w: number, h: number, em: number): string {
  const k = em / UNITS_PER_EM;
  const extra = h - BOX_HEIGHT * em;
  const cx = (glyph.x[0] + glyph.x[1]) / 2;
  const x = (gx: number) => w / 2 + (gx - cx) * k; // ink centred across the box
  const y = (gy: number) => {
    const py = BOX_ASCENT * em - gy * k; // where the font puts it on one line
    if (extra <= 0 || !glyph.splits) return (py * h) / (BOX_HEIGHT * em); // scaled
    const [lo, hi] = glyph.splits;
    return gy > hi ? py : gy < lo ? py + extra : py + extra / 2; // stretched
  };
  return PARSED.get(glyph)!
    .map(({ op, pts }) => op + pts.map(([gx, gy]) => `${f2(x(gx))} ${f2(y(gy))}`).join(' '))
    .join(' ');
}

/* ---------- √ ---------- */

// The font's √ along the middle of its strokes, in em: a flat tick
// SQRT_TICK_RISE above the bottom, from SQRT_TICK_START across to SQRT_CORNER,
// then down to the bottom at SQRT_BOTTOM_X. This part keeps its size however
// tall the root; the rising stroke runs from the bottom to the overbar at the
// box's top right. (JetBrains Mono's √: tick 30–205 at y 470–550, bottom at 320.)
const SQRT_TICK_START = 0.03;
const SQRT_CORNER = 0.173;
const SQRT_BOTTOM_X = 0.32;
const SQRT_TICK_RISE = 0.478;
// Where the rising stroke meets the overbar, in em in from the box's right edge.
const SQRT_TOP_INSET = 0.06;

// Space between an nth-root index's baseline and the top of the tick, and
// between the index and the √'s rising stroke, in em of the root.
const INDEX_GAP = 0.08;
const INDEX_CLEARANCE = 0.09;

type Pt = readonly [number, number];

/** The √'s centre line in px inside its w × h SVG, for stroke width t: tick
 *  start, tick corner, bottom, top of the rising stroke. The overbar
 *  (.mq-sqrt-stem's border-top, as thick as the stroke) spans y = 0..t. */
function sqrtPoints(w: number, h: number, t: number, em: number): [Pt, Pt, Pt, Pt] {
  const top = t / 2;
  const bottom = h - t / 2;
  const tickY = Math.max(top + t, bottom - SQRT_TICK_RISE * em);
  return [
    [SQRT_TICK_START * em, tickY],
    [SQRT_CORNER * em, tickY],
    [SQRT_BOTTOM_X * em, bottom],
    [w - SQRT_TOP_INSET * em, top],
  ];
}

function drawSqrt(w: number, h: number, t: number, em: number): string {
  return (
    sqrtPoints(w, h, t, em).map(([px, py], i) => `${i ? 'L' : 'M'}${f2(px)} ${f2(py)}`).join(' ') +
    // run on under the overbar's start so the join has no seam
    ` L${f2(w + 2)} ${f2(t / 2)}`
  );
}

/* ---------- which symbol is which ---------- */

// Each symbol is recognised by the start of the path MathQuill drew for it
// (SVG_SYMBOLS in vendor/mathquill/src/commands/math/commands.ts).
const SQRT_MQ = 'M0 33 L7 27';
const DELIMITER_MQ: readonly (readonly [string, string])[] = [
  ['M85 0 A61', '('],
  ['M24 0 A61', ')'],
  ['M8 0 L3 0', '['],
  ['M3 0 L8 0', ']'],
  ['M170 0 L170 6', '{'],
  ['M60 0 L60 6', '}'],
  ['M6.8 0 L3.2 27', '⟨'],
  ['M3.2 0 L6.8 27', '⟩'],
  ['M3.2 0 L3.2 54 L4 54 L4 0 M6.8', '‖'],
  ['M4.4 0 L4.4 54', '|'],
];

/** Lays out `el`'s symbols now and whenever its content changes or fonts load.
 *  Returns a function that stops watching. */
export function watchMathShapes(el: HTMLElement): () => void {
  const layout = () => {
    el.querySelectorAll('svg').forEach(redraw);
    el.querySelectorAll<HTMLElement>('.mq-nthroot-container').forEach(placeIndex);
    // Drop the mutations layout itself made (placeIndex's probe), so they
    // don't trigger another pass. The observer's callback runs before paint.
    observer.takeRecords();
  };
  const observer = new MutationObserver(layout);
  observer.observe(el, { childList: true, characterData: true, subtree: true });
  document.fonts.addEventListener('loadingdone', layout);
  layout();
  return () => {
    observer.disconnect();
    document.fonts.removeEventListener('loadingdone', layout);
  };
}

function redraw(svg: SVGSVGElement): void {
  const path = svg.querySelector('path');
  if (!path) return;
  // MathQuill's own path identifies the symbol; keep it across redraws.
  const mq = (path.dataset.mq ??= path.getAttribute('d') ?? '');
  const isSqrt = mq.startsWith(SQRT_MQ);
  const char = DELIMITER_MQ.find(([prefix]) => mq.startsWith(prefix))?.[1];
  const box = svg.getBoundingClientRect();
  if ((!isSqrt && !char) || box.width === 0 || box.height === 0) return; // unknown, or not laid out
  const em = parseFloat(getComputedStyle(svg).fontSize);
  svg.setAttribute('viewBox', `0 0 ${f2(box.width)} ${f2(box.height)}`);
  if (char) {
    path.setAttribute('d', drawDelimiter(DELIMITER_GLYPHS[char], box.width, box.height, em));
    return;
  }
  path.classList.add('mq-stroke');
  const t = parseFloat(getComputedStyle(path).strokeWidth) || 1;
  path.setAttribute('d', drawSqrt(box.width, box.height, t, em));
}

/** Sits the index a little above the √'s tick, then slides it right over the
 *  tick and down-stroke until it nearly meets the rising stroke, as TeX tucks
 *  an index into the crook of the radical. */
function placeIndex(container: HTMLElement): void {
  const sup = container.querySelector<HTMLElement>(':scope > .mq-nthroot');
  const svg = container.querySelector<SVGSVGElement>('.mq-sqrt-prefix svg');
  const path = svg?.querySelector('path');
  if (!sup || !svg || !path) return;

  // Measure from a neutral position: on the baseline, touching the √.
  sup.style.verticalAlign = 'baseline';
  sup.style.marginRight = '0px';
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  sup.append(probe);
  const baseline = probe.getBoundingClientRect().top;
  probe.remove();
  const supRight = sup.getBoundingClientRect().right;
  const box = svg.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) {
    sup.style.verticalAlign = '';
    sup.style.marginRight = '';
    return;
  }

  const em = parseFloat(getComputedStyle(svg).fontSize);
  const t = parseFloat(getComputedStyle(path).strokeWidth) || 1;
  const [, corner, bottom, riseTop] = sqrtPoints(box.width, box.height, t, em);

  // Vertical: the index's baseline sits INDEX_GAP above the tick's top edge.
  const wantY = corner[1] - t / 2 - INDEX_GAP * em; // in the SVG's px
  sup.style.verticalAlign = `${f2(baseline - (box.top + wantY))}px`;

  // Horizontal: where the rising stroke is at the index's baseline, less the
  // stroke's half-width (measured across x) and some clearance.
  const [bx, by] = bottom;
  const [ux, uy] = riseTop;
  const xRise = bx + ((by - wantY) / (by - uy)) * (ux - bx);
  const halfStroke = ((t / 2) * Math.hypot(ux - bx, by - uy)) / (by - uy);
  const right = Math.max(corner[0] + 0.04 * em, xRise - halfStroke - INDEX_CLEARANCE * em);
  // Pull the √ left under the index so the index's right edge lands `right`
  // px past the √'s left edge.
  sup.style.marginRight = `${f2(-(box.left - supRight + right))}px`;
}
