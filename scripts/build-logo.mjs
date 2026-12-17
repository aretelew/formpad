// Builds the formpad logo files from JetBrains Mono Bold: the letters are
// turned into SVG paths, so no file here needs the font to render.
//
//   node scripts/build-logo.mjs path/to/JetBrainsMono-Bold.ttf
//
// The TTF is not in the repo (the app ships woff2, which this script can't
// read). Get it from https://github.com/JetBrains/JetBrainsMono (fonts/ttf).
//
// Each logo comes in three SVGs. "-dark" is for dark mode (light letters),
// "-light" is for light mode (dark letters), and the plain name switches
// between the two with prefers-color-scheme.
//
// Writes, in public/brand/:
//   formpad-wordmark{,-dark,-light}.svg   the name + cursor block
//   formpad-mark{,-dark,-light}.svg       f + cursor block
//   formpad-icon{,-dark,-light}.svg       the mark on a rounded tile
//   formpad-icon-{dark,light}-512.png
// and the app icons Next.js picks up:
//   app/icon.svg        favicon for modern browsers; follows the color scheme
//   app/favicon.ico     16, 32 and 48 px, dark (fallback, can't switch)
//   app/apple-icon.png  180 px, dark, full bleed (iOS rounds it)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontPath = process.argv[2];
if (!fontPath) {
  console.error('usage: node scripts/build-logo.mjs path/to/JetBrainsMono-Bold.ttf');
  process.exit(1);
}

// ---- Design: option A, "block after" ---------------------------------------
// All lengths in em. Matches the approved mockup: letter-spacing -0.03em,
// a 0.08em gap before the block, and a 0.42 x 0.95em block with square
// corners that rises 0.835em above the baseline and drops 0.115em below it.
const LETTER_SPACING = -0.03;
const BLOCK_GAP = 0.08;
const BLOCK_W = 0.42;
const BLOCK_TOP = 0.835;
const BLOCK_BOTTOM = -0.115;

const BLUE = '#2b7fff';
const LIGHT = '#eeeeee'; // --color-text in app/globals.css
const DARK = '#1a1a1a'; // --color-bg in app/globals.css

// Letter and tile colors per theme. The block stays blue in both.
const THEMES = {
  dark: { fg: LIGHT, tile: DARK },
  light: { fg: DARK, tile: '#f4f4f4' },
};

// ---- Minimal TrueType reader (cmap, hmtx, glyf) -----------------------------
const buf = readFileSync(fontPath);
const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
const u16 = (o) => dv.getUint16(o);
const i16 = (o) => dv.getInt16(o);
const u32 = (o) => dv.getUint32(o);

const tables = {};
for (let i = 0, n = u16(4); i < n; i++) {
  const r = 12 + i * 16;
  const tag = String.fromCharCode(...buf.subarray(r, r + 4));
  tables[tag] = u32(r + 8);
}
for (const t of ['head', 'cmap', 'hhea', 'hmtx', 'loca', 'glyf', 'maxp']) {
  if (tables[t] === undefined) throw new Error(`not a TrueType-outline font: no ${t} table`);
}
const upm = u16(tables.head + 18);
const longLoca = i16(tables.head + 50) === 1;
const numHMetrics = u16(tables.hhea + 34);

function glyphIndex(code) {
  const cmap = tables.cmap;
  for (let i = 0, n = u16(cmap + 2); i < n; i++) {
    const rec = cmap + 4 + i * 8;
    const sub = cmap + u32(rec + 4);
    if (u16(sub) !== 4) continue;
    const segX2 = u16(sub + 6);
    const ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      if (code > u16(ends + s * 2) || code < u16(starts + s * 2)) continue;
      const ro = u16(ranges + s * 2);
      if (ro === 0) return (code + i16(deltas + s * 2)) & 0xffff;
      const g = u16(ranges + s * 2 + ro + (code - u16(starts + s * 2)) * 2);
      return g === 0 ? 0 : (g + i16(deltas + s * 2)) & 0xffff;
    }
  }
  throw new Error(`no glyph for U+${code.toString(16)}`);
}

const advance = (g) => u16(tables.hmtx + Math.min(g, numHMetrics - 1) * 4);
const glyphOffset = (g) =>
  longLoca ? [u32(tables.loca + g * 4), u32(tables.loca + g * 4 + 4)]
           : [u16(tables.loca + g * 2) * 2, u16(tables.loca + g * 2 + 2) * 2];

// Returns contours: arrays of {x, y, on} in font units, y up.
function contours(g, dx = 0, dy = 0) {
  const [start, end] = glyphOffset(g);
  if (start === end) return [];
  const p = tables.glyf + start;
  const n = i16(p);
  if (n < 0) {
    // Composite glyph: offsets only (no scaled components in these letters).
    const out = [];
    let o = p + 10, flags;
    do {
      flags = u16(o); const sub = u16(o + 2); o += 4;
      let ax, ay;
      if (flags & 1) { ax = i16(o); ay = i16(o + 2); o += 4; }
      else { ax = dv.getInt8(o); ay = dv.getInt8(o + 1); o += 2; }
      if (!(flags & 2)) throw new Error('point-matched composite not supported');
      if (flags & 0x08) o += 2; else if (flags & 0x40) o += 4; else if (flags & 0x80) o += 8;
      if (flags & 0xc8) throw new Error('scaled composite not supported');
      out.push(...contours(sub, dx + ax, dy + ay));
    } while (flags & 0x20);
    return out;
  }
  const endPts = [];
  for (let i = 0; i < n; i++) endPts.push(u16(p + 10 + i * 2));
  const count = endPts[n - 1] + 1;
  let o = p + 10 + n * 2;
  o += 2 + u16(o); // skip instructions
  const fl = [];
  while (fl.length < count) {
    const f = buf[o++]; fl.push(f);
    if (f & 8) { let r = buf[o++]; while (r--) fl.push(f); }
  }
  const xs = [], ys = [];
  for (const [arr, short, same] of [[xs, 2, 16], [ys, 4, 32]]) {
    let v = 0;
    for (const f of fl) {
      if (f & short) { const d = buf[o++]; v += f & same ? d : -d; }
      else if (!(f & same)) { v += i16(o); o += 2; }
      arr.push(v);
    }
  }
  const out = [];
  let s = 0;
  for (const e of endPts) {
    const c = [];
    for (let i = s; i <= e; i++) c.push({ x: xs[i] + dx, y: ys[i] + dy, on: !!(fl[i] & 1) });
    out.push(c); s = e + 1;
  }
  return out;
}

// ---- Geometry to SVG path ----------------------------------------------------
// Shapes are placed in em units (y up), then mapped into the SVG box.
const fmt = (v) => (Math.round(v * 100) / 100).toString();

function letter(ch, xEm) {
  const g = glyphIndex(ch.codePointAt(0));
  return { kind: 'glyph', contours: contours(g).map((c) => c.map((pt) => ({ ...pt, x: pt.x / upm + xEm, y: pt.y / upm }))) };
}
const block = (xEm) => ({ kind: 'rect', x: xEm, y0: BLOCK_BOTTOM, x1: xEm + BLOCK_W, y1: BLOCK_TOP });

function bounds(shapes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) {
    const pts = s.kind === 'rect' ? [{ x: s.x, y: s.y0 }, { x: s.x1, y: s.y1 }] : s.contours.flat();
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// One TrueType contour (quadratic, with implied on-curve midpoints) as a
// closed SVG subpath. map(x, y) -> [X, Y] in SVG space.
function contourPath(c, map) {
  const n = c.length;
  const startIdx = c.findIndex((p) => p.on);
  const pts = startIdx === -1 ? c : [...c.slice(startIdx), ...c.slice(0, startIdx)];
  const P = (p) => map(p.x, p.y).map(fmt).join(' ');
  let first = pts[0];
  if (!first.on) first = { x: (pts[0].x + pts[n - 1].x) / 2, y: (pts[0].y + pts[n - 1].y) / 2, on: true };
  let d = `M${P(first)}`;
  let off = null;
  const seq = [...pts.slice(pts[0].on ? 1 : 0), first];
  for (const pt of seq) {
    if (pt.on) { d += off ? `Q${P(off)} ${P(pt)}` : `L${P(pt)}`; off = null; }
    else if (off) { const m = { x: (off.x + pt.x) / 2, y: (off.y + pt.y) / 2 }; d += `Q${P(off)} ${P(m)}`; off = pt; }
    else off = pt;
  }
  return d + 'Z';
}

// theme: 'dark' or 'light' for fixed colors, or 'auto' to switch with
// prefers-color-scheme (dark by default, light when the viewer asks for it).
function shapesToSvg(shapes, { width, height, map, theme, tile }) {
  const glyphD = shapes.filter((s) => s.kind === 'glyph').flatMap((s) => s.contours.map((c) => contourPath(c, map))).join('');
  const rects = shapes.filter((s) => s.kind === 'rect').map((r) => {
    const [ax, ay] = map(r.x, r.y1), [bx, by] = map(r.x1, r.y0);
    return `<rect x="${fmt(ax)}" y="${fmt(ay)}" width="${fmt(bx - ax)}" height="${fmt(by - ay)}" fill="${BLUE}"/>`;
  }).join('');
  const auto = theme === 'auto';
  const c = THEMES[auto ? 'dark' : theme];
  const fill = (part) => (auto ? `class="${part}"` : `fill="${c[part]}"`);
  const style = !auto ? '' :
    `<style>.fg{fill:${THEMES.dark.fg}}.tile{fill:${THEMES.dark.tile}}` +
    `@media (prefers-color-scheme:light){.fg{fill:${THEMES.light.fg}}.tile{fill:${THEMES.light.tile}}}</style>`;
  const tileEl = tile ? `<rect width="${tile.size}" height="${tile.size}"${tile.rx ? ` rx="${tile.rx}"` : ''} ${fill('tile')}/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}">` +
    style + tileEl + `<path ${fill('fg')} d="${glyphD}"/>` + rects + `</svg>\n`;
}

// Fit `shapes` into a box: scale so the ink is `inkW` wide (or `inkH` tall,
// whichever is smaller), centred on the ink.
function fitted(shapes, size, inkFrac) {
  const b = bounds(shapes);
  const k = Math.min((size * inkFrac) / b.w, (size * inkFrac) / b.h);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return (x, y) => [size / 2 + (x - cx) * k, size / 2 - (y - cy) * k];
}

// ---- Build the shapes ----------------------------------------------------------
const step = advance(glyphIndex(0x66)) / upm + LETTER_SPACING; // mono: every letter the same
const word = [...'formpad'].map((ch, i) => letter(ch, i * step));
word.push(block(7 * step + BLOCK_GAP));
const mark = [letter('f', 0), block(step + BLOCK_GAP)];

// Wordmark and mark: 100 px per em, tight to the ink.
function tightSvg(shapes, theme) {
  const b = bounds(shapes), k = 100;
  return shapesToSvg(shapes, { width: b.w * k, height: b.h * k, map: (x, y) => [(x - b.x0) * k, (b.y1 - y) * k], theme });
}
// The tile used in tabs: 64 units, radius 14, ink 40/64 wide (as mocked up).
const iconSvg = (theme) => shapesToSvg(mark, { width: 64, height: 64, map: fitted(mark, 64, 40 / 64), theme, tile: { size: 64, rx: 14 } });
// iOS rounds the corners itself and wants a full-bleed square with more margin.
const appleSvg = () => shapesToSvg(mark, { width: 180, height: 180, map: fitted(mark, 180, 0.5), theme: 'dark', tile: { size: 180 } });

// ---- ICO: PNG-compressed entries (supported by every current browser) ---------
function ico(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

const png = (svg, size) => sharp(Buffer.from(svg), { density: 72 * Math.max(1, size / 64) * 4 }).resize(size, size).png().toBuffer();

const out = (rel, data) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log('wrote', rel);
};

for (const theme of ['auto', 'dark', 'light']) {
  const suffix = theme === 'auto' ? '' : `-${theme}`;
  out(`public/brand/formpad-wordmark${suffix}.svg`, tightSvg(word, theme));
  out(`public/brand/formpad-mark${suffix}.svg`, tightSvg(mark, theme));
  out(`public/brand/formpad-icon${suffix}.svg`, iconSvg(theme));
}
for (const theme of ['dark', 'light']) out(`public/brand/formpad-icon-${theme}-512.png`, await png(iconSvg(theme), 512));
out('app/icon.svg', iconSvg('auto'));
const icoSvg = iconSvg('dark');
out('app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(icoSvg, size) })))));
out('app/apple-icon.png', await png(appleSvg(), 180));
