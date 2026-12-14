// Redraws MathQuill's square roots in the "angular" style and places nth-root
// indices on them. `watchRadicals(el)` keeps an element's roots laid out: now,
// after every change to its content, and when fonts finish loading.
//
// MathQuill draws the √ as an SVG stretched to the root's height
// (preserveAspectRatio="none"), so a fixed path would be distorted: its stroke
// would thicken and thin with each root's size. Instead the path is recomputed
// per root in pixels and stroked with vector-effect="non-scaling-stroke", which
// keeps one even weight that meets the overbar (.mq-sqrt-stem's border-top,
// whose width in app/globals.css sets the stroke for both).

// The √ as a polyline in a unit box: x 0→1 across the SVG's width, y 0 = the
// overbar, 1 = the bottom. A flat tick, down to the bottom, up to the overbar.
const SHAPE: readonly (readonly [number, number])[] = [
  [0.02, 0.62],
  [0.24, 0.62], // the tick's inner corner
  [0.44, 0.97], // the bottom
  [0.8, 0],
  [1, 0],
];
const TICK = SHAPE[1];
const BOTTOM = SHAPE[2];
const RISE_END = SHAPE[3];

// Space between the index's baseline and the top of the tick, in em of the root.
const INDEX_GAP = 0.08;
// Space kept between the index and the √'s rising stroke, in em of the root.
const INDEX_CLEARANCE = 0.09;

// MathQuill's viewBox for the √.
const VIEW_W = 32;
const VIEW_H = 54;

/** Lays out `el`'s roots now and whenever its content changes or fonts load.
 *  Returns a function that stops watching. */
export function watchRadicals(el: HTMLElement): () => void {
  const layout = () => {
    el.querySelectorAll<SVGSVGElement>('.mq-sqrt-prefix svg').forEach(drawRadical);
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

/** The √'s stroke width in px: the overbar's, so the two always match. */
function strokeWidth(svg: SVGSVGElement): number {
  const stem = svg.closest('.mq-sqrt-container')?.querySelector<HTMLElement>(':scope > .mq-sqrt-stem');
  const w = stem ? parseFloat(getComputedStyle(stem).borderTopWidth) : NaN;
  return Number.isFinite(w) && w > 0 ? w : 1;
}

function drawRadical(svg: SVGSVGElement): void {
  const path = svg.querySelector('path');
  const box = svg.getBoundingClientRect();
  if (!path || box.width === 0 || box.height === 0) return; // not laid out (hidden)
  const t = strokeWidth(svg);
  const sx = VIEW_W / box.width;
  const sy = VIEW_H / box.height;
  // The overbar's border spans y = 0..t from the SVG's top. The stroke is
  // centred on the path, so the path's top runs t/2 down, and its bottom t/2 up.
  const top = (t / 2) * sy;
  const bottom = VIEW_H - (t / 2) * sy;
  const d =
    SHAPE.map(([x, y], i) => `${i ? 'L' : 'M'}${(x * VIEW_W).toFixed(2)} ${(top + y * (bottom - top)).toFixed(2)}`).join(' ') +
    // run on a couple of px under the overbar's start so the join has no seam
    ` L${(VIEW_W + 2 * sx).toFixed(2)} ${top.toFixed(2)}`;
  path.setAttribute('d', d);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', t.toFixed(2));
  path.setAttribute('stroke-linejoin', 'miter');
  path.setAttribute('stroke-miterlimit', '8');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
}

/** Sits the index a little above the √'s tick, then slides it right over the
 *  tick and down-stroke until it nearly meets the rising stroke, as TeX tucks
 *  an index into the crook of the radical. */
function placeIndex(container: HTMLElement): void {
  const sup = container.querySelector<HTMLElement>(':scope > .mq-nthroot');
  const svg = container.querySelector<SVGSVGElement>('.mq-sqrt-prefix svg');
  if (!sup || !svg) return;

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

  const em = parseFloat(getComputedStyle(container).fontSize);
  const t = strokeWidth(svg);
  const top = t / 2;
  const bottom = box.height - t / 2;

  // Vertical: the index's baseline sits INDEX_GAP above the tick's top edge.
  const tickTop = box.top + top + TICK[1] * (bottom - top) - t / 2;
  const want = tickTop - INDEX_GAP * em;
  sup.style.verticalAlign = `${(baseline - want).toFixed(2)}px`;

  // Horizontal: where the rising stroke is at the index's baseline, less the
  // stroke's half-width (measured across x) and some clearance.
  const yb = (want - box.top - top) / (bottom - top);
  const [bx, by] = BOTTOM;
  const [ux, uy] = RISE_END;
  const xRise = bx + ((by - yb) / (by - uy)) * (ux - bx);
  const dx = (ux - bx) * box.width;
  const dy = (by - uy) * (bottom - top);
  const halfStroke = ((t / 2) * Math.hypot(dx, dy)) / dy;
  const corner = TICK[0] * box.width + 0.04 * em;
  const right = Math.max(corner, xRise * box.width - halfStroke - INDEX_CLEARANCE * em);
  // Pull the √ left under the index so the index's right edge lands `right`
  // px past the √'s left edge.
  sup.style.marginRight = `${(-(box.left - supRight + right)).toFixed(2)}px`;
}
