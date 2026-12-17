// Builds the formpad logo files from JetBrains Mono Bold: the letters are
// turned into SVG paths, so no file here needs the font to render.
//
//   node scripts/build-logo.mjs path/to/JetBrainsMono-Bold.ttf
//
// The font isn't in the repo: the app ships Regular and SemiBold, and the logo
// is Bold. The files here were made from JetBrains Mono v2.305
// (https://github.com/JetBrains/JetBrainsMono/releases), fonts/ttf or webfonts;
// another version may change the outlines, so the script warns if it gets one.
//
// Each logo comes in three SVGs. "-dark" is the one on a dark background
// (light letters; the icon's tile is dark), "-light" the one on a light
// background, and the plain name switches between the two with the viewer's
// prefers-color-scheme. The wordmark and mark match the page: dark letters in
// light mode. The icon stands out from it: in light mode it's the dark tile,
// and in dark mode the light one.
//
// Writes, in public/brand/:
//   formpad-wordmark{,-dark,-light}.svg   the name + cursor block
//   formpad-mark{,-dark,-light}.svg       f + cursor block
//   formpad-icon{,-dark,-light}.svg       the mark on a rounded tile
//   formpad-icon-{dark,light}-512.png
// and the app icons Next.js picks up:
//   app/icon.svg        favicon for modern browsers; dark tile in light mode
//                       and light tile in dark mode
//   app/favicon.ico     16, 32 and 48 px, dark (fallback, can't switch)
//   app/apple-icon.png  180 px, dark, full bleed (iOS rounds it)

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fontPath = process.argv[2];
if (!fontPath) {
  console.error('usage: node scripts/build-logo.mjs path/to/JetBrainsMono-Bold.ttf');
  process.exit(1);
}
const font = fontkit.openSync(fontPath);
if (font.postscriptName !== 'JetBrainsMono-Bold' || !font.version.includes('2.305')) {
  console.warn(`warning: expected JetBrains Mono Bold v2.305, got ${font.postscriptName} (${font.version})`);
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
// Which theme an SVG shows in light mode and in dark mode.
const MATCH_PAGE = { light: 'light', dark: 'dark' };
const STAND_OUT = { light: 'dark', dark: 'light' };
const only = (theme) => ({ light: theme, dark: theme });

// ---- Layout --------------------------------------------------------------------
// A logo is a run of letters followed by the block, in em units with y up
// from the baseline. Mono: every letter advances the same.
const step = font.glyphForCodePoint(0x66).advanceWidth / font.unitsPerEm + LETTER_SPACING;

function logo(text) {
  const letters = [...text].map((ch, i) => ({ glyph: font.glyphForCodePoint(ch.codePointAt(0)), x: i * step }));
  const bx = text.length * step + BLOCK_GAP;
  return { letters, block: { x0: bx, x1: bx + BLOCK_W, y0: BLOCK_BOTTOM, y1: BLOCK_TOP } };
}
const word = logo('formpad');
const mark = logo('f');

// The ink's bounding box, in em (the control box: the same as the outline's
// for these letters, which have points at their extremes).
function bounds({ letters, block }) {
  let { x0, y0, x1, y1 } = block;
  for (const { glyph, x } of letters) {
    const b = glyph.path.cbox, k = font.unitsPerEm;
    x0 = Math.min(x0, x + b.minX / k); x1 = Math.max(x1, x + b.maxX / k);
    y0 = Math.min(y0, b.minY / k); y1 = Math.max(y1, b.maxY / k);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// ---- SVG ---------------------------------------------------------------------------
const fmt = (v) => (Math.round(v * 100) / 100).toString();
const SVG_OP = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' };

// map(x, y) takes em (y up) to SVG coordinates.
function pathData({ letters }, map) {
  return letters.map(({ glyph, x }) => glyph.path.commands.map(({ command, args }) => {
    const pts = [];
    for (let i = 0; i < args.length; i += 2) pts.push(map(x + args[i] / font.unitsPerEm, args[i + 1] / font.unitsPerEm).map(fmt).join(' '));
    return SVG_OP[command] + pts.join(' ');
  }).join('')).join('');
}

// Every part carries its light-mode color as a fill attribute, which design
// tools without CSS read. When dark mode differs, a prefers-color-scheme rule
// overrides it (CSS beats presentation attributes). Without a preference,
// browsers report light.
function toSvg(logo, { size: [width, height], map, scheme, tile }) {
  const parts = tile ? ['tile', 'fg'] : ['fg'];
  const paint = (part) => `class="${part}" fill="${THEMES[scheme.light][part]}"`;
  const style = scheme.dark === scheme.light ? '' :
    `<style>@media (prefers-color-scheme:dark){${parts.map((p) => `.${p}{fill:${THEMES[scheme.dark][p]}}`).join('')}}</style>`;
  const tileEl = tile ? `<rect width="${width}" height="${height}" rx="${tile.rx}" ${paint('tile')}/>` : '';
  const { x0, x1, y0, y1 } = logo.block;
  const [ax, ay] = map(x0, y1), [bx, by] = map(x1, y0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}">` +
    style + tileEl + `<path ${paint('fg')} d="${pathData(logo, map)}"/>` +
    `<rect x="${fmt(ax)}" y="${fmt(ay)}" width="${fmt(bx - ax)}" height="${fmt(by - ay)}" fill="${BLUE}"/></svg>\n`;
}

// Wordmark and mark: 100 px per em, tight to the ink.
function tightSvg(logo, scheme) {
  const b = bounds(logo), k = 100;
  return toSvg(logo, { size: [b.w * k, b.h * k], map: (x, y) => [(x - b.x0) * k, (b.y1 - y) * k], scheme });
}

// A square of `size`, with the ink scaled to `inkFrac` of it and centred.
function squareSvg(logo, size, inkFrac, scheme, tile) {
  const b = bounds(logo);
  const k = (size * inkFrac) / Math.max(b.w, b.h);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return toSvg(logo, { size: [size, size], map: (x, y) => [size / 2 + (x - cx) * k, size / 2 - (y - cy) * k], scheme, tile });
}
// The tile used in tabs: 64 units, radius 14, ink 40/64 wide (as mocked up).
const ICON = 64;
const iconSvg = (scheme) => squareSvg(mark, ICON, 40 / ICON, scheme, { rx: 14 });
// iOS rounds the corners itself and wants a full-bleed square with more margin.
const APPLE = 180;
const appleSvg = () => squareSvg(mark, APPLE, 0.5, only('dark'), { rx: 0 });

// ---- Raster --------------------------------------------------------------------------
// Rasterize a square SVG of `svgSize` units at 4x the target size, then scale down.
function png(svg, svgSize, size) {
  return sharp(Buffer.from(svg), { density: (72 * 4 * size) / svgSize }).resize(size, size).png().toBuffer();
}

// ICO with PNG-compressed entries (supported by every current browser).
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

// ---- Write ---------------------------------------------------------------------------
const out = (rel, data) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log('wrote', rel);
};

const VARIANTS = [
  { suffix: '', page: MATCH_PAGE, icon: STAND_OUT },
  { suffix: '-dark', page: only('dark'), icon: only('dark') },
  { suffix: '-light', page: only('light'), icon: only('light') },
];
for (const { suffix, page, icon } of VARIANTS) {
  out(`public/brand/formpad-wordmark${suffix}.svg`, tightSvg(word, page));
  out(`public/brand/formpad-mark${suffix}.svg`, tightSvg(mark, page));
  out(`public/brand/formpad-icon${suffix}.svg`, iconSvg(icon));
}
for (const theme of ['dark', 'light']) out(`public/brand/formpad-icon-${theme}-512.png`, await png(iconSvg(only(theme)), ICON, 512));
out('app/icon.svg', iconSvg(STAND_OUT));
const icoSvg = iconSvg(only('dark'));
out('app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(icoSvg, ICON, size) })))));
out('app/apple-icon.png', await png(appleSvg(), APPLE, 180));
