// Builds the formpad logo files from JetBrains Mono Bold (app/fonts, the same
// v2.304 as the app's other weights): the letters are turned into SVG paths,
// so no output needs the font to render.
//
//   npm run build:logo
//
// Each logo comes in three SVGs: "-dark" goes on a dark background (light
// letters; the icon brings its own dark tile), "-light" on a light one, and
// the plain name switches with the viewer's prefers-color-scheme.
//
// Writes, in public/brand/:
//   formpad-wordmark{,-dark,-light}.svg   the name + cursor block
//   formpad-mark{,-dark,-light}.svg       f + cursor block
//   formpad-icon{,-dark,-light}.svg       the mark on a rounded tile
//   formpad-icon-{dark,light}-512.png
// and the app icons Next.js picks up:
//   app/icon.svg        favicon for modern browsers, switching
//   app/favicon.ico     16, 32 and 48 px, dark (fallback, can't switch)
//   app/apple-icon.png  180 px, dark, full bleed (iOS rounds it)

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = fontkit.openSync(join(root, 'app/fonts/JetBrainsMono-Bold.woff2'));
const UPM = font.unitsPerEm;

// ---- Design ----------------------------------------------------------------
// All lengths in em: letter-spacing -0.03em, a 0.08em gap before the block,
// and a 0.42 x 0.95em block with square corners that rises 0.835em above the
// baseline and drops 0.115em below it.
const LETTER_SPACING = -0.03;
const BLOCK_GAP = 0.08;
const BLOCK_W = 0.42;
const BLOCK_TOP = 0.835;
const BLOCK_BOTTOM = -0.115;

const BLUE = '#2b7fff';
const LIGHT = '#eeeeee'; // --color-text in app/globals.css
const DARK = '#1a1a1a'; // --color-bg in app/globals.css
const OFF_WHITE = '#f4f4f4'; // the light tile

// Letter and tile colors for each background. The block is blue on both.
const THEMES = {
  onDark: { fg: LIGHT, tile: DARK },
  onLight: { fg: DARK, tile: OFF_WHITE },
};
// Which theme an SVG shows in the viewer's light mode and dark mode. The
// wordmark and mark match the page; the icon's tile stands out from it.
const MATCH_PAGE = { lightMode: 'onLight', darkMode: 'onDark' };
const STAND_OUT = { lightMode: 'onDark', darkMode: 'onLight' };
const only = (theme) => ({ lightMode: theme, darkMode: theme });

// ---- Layout ----------------------------------------------------------------
// A logo is a run of letters followed by the block, in em with y up from the
// baseline. Mono: every letter advances the same.
const step = font.glyphForCodePoint(0x66).advanceWidth / UPM + LETTER_SPACING;

function layout(text) {
  const letters = [...text].map((ch, i) => ({ glyph: font.glyphForCodePoint(ch.codePointAt(0)), x: i * step }));
  const bx = text.length * step + BLOCK_GAP;
  return { letters, block: { x0: bx, x1: bx + BLOCK_W, y0: BLOCK_BOTTOM, y1: BLOCK_TOP } };
}
const word = layout('formpad');
const mark = layout('f');

// The ink's bounding box, in em.
function bounds({ letters, block }) {
  let { x0, y0, x1, y1 } = block;
  for (const { glyph, x } of letters) {
    const b = glyph.path.bbox;
    x0 = Math.min(x0, x + b.minX / UPM); x1 = Math.max(x1, x + b.maxX / UPM);
    y0 = Math.min(y0, b.minY / UPM); y1 = Math.max(y1, b.maxY / UPM);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// ---- SVG -------------------------------------------------------------------
const fmt = (v) => (Math.round(v * 100) / 100).toString();

// Draws a logo at `k` SVG units per em, with the em origin (the baseline at
// the first letter) at SVG (ox, oy); SVG y points down.
//
// Every part carries its light-mode color as a fill attribute, which design
// tools without CSS read. When dark mode differs, a prefers-color-scheme rule
// overrides it (CSS beats presentation attributes). Without a preference,
// browsers report light. `tileRadius` adds a tile behind the logo.
function toSvg(logo, { width, height, k, ox, oy, scheme, tileRadius }) {
  const hasTile = tileRadius !== undefined;
  const paint = (part) => `class="${part}" fill="${THEMES[scheme.lightMode][part]}"`;
  const darkRules = (hasTile ? ['tile', 'fg'] : ['fg']).map((p) => `.${p}{fill:${THEMES[scheme.darkMode][p]}}`).join('');
  const style = scheme.darkMode === scheme.lightMode ? '' : `<style>@media (prefers-color-scheme:dark){${darkRules}}</style>`;
  const tile = hasTile ? `<rect width="${width}" height="${height}" rx="${tileRadius}" ${paint('tile')}/>` : '';
  const d = logo.letters.map(({ glyph, x }) => glyph.path.transform(k / UPM, 0, 0, -k / UPM, ox + x * k, oy).toSVG()).join('');
  const { x0, x1, y0, y1 } = logo.block;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(width)}" height="${fmt(height)}" viewBox="0 0 ${fmt(width)} ${fmt(height)}">` +
    style + tile + `<path ${paint('fg')} d="${d}"/>` +
    `<rect x="${fmt(ox + x0 * k)}" y="${fmt(oy - y1 * k)}" width="${fmt((x1 - x0) * k)}" height="${fmt((y1 - y0) * k)}" fill="${BLUE}"/></svg>\n`;
}

// Wordmark and mark: 100 px per em, tight to the ink.
function tightSvg(logo, scheme) {
  const b = bounds(logo), k = 100;
  return toSvg(logo, { width: b.w * k, height: b.h * k, k, ox: -b.x0 * k, oy: b.y1 * k, scheme });
}

// A tiled square of `size`, with the ink scaled to `ink` of it and centred.
function squareSvg(logo, { size, ink, tileRadius, scheme }) {
  const b = bounds(logo);
  const k = (size * ink) / Math.max(b.w, b.h);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return toSvg(logo, { width: size, height: size, k, ox: size / 2 - cx * k, oy: size / 2 + cy * k, scheme, tileRadius });
}
// The tile used in tabs: radius 14, ink 40/64 wide.
const ICON = 64;
const iconSvg = (scheme) => squareSvg(mark, { size: ICON, ink: 40 / ICON, tileRadius: 14, scheme });
// iOS rounds the corners itself and wants a full-bleed square with more margin.
const APPLE = 180;
const appleSvg = () => squareSvg(mark, { size: APPLE, ink: 0.5, tileRadius: 0, scheme: only('onDark') });

// ---- Raster ----------------------------------------------------------------
// Rasterize a square SVG of `svgSize` units at 4x the target size, then scale down.
function png(svg, svgSize, size) {
  return sharp(Buffer.from(svg), { density: (72 * 4 * size) / svgSize }).resize(size, size).png().toBuffer();
}

// ICO with PNG-compressed entries (supported by every current browser).
// Sizes must be under 256.
function ico(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size, e); head.writeUInt8(size, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

// ---- Write -----------------------------------------------------------------
const out = (rel, data) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log('wrote', rel);
};

const VARIANTS = [
  { suffix: '', page: MATCH_PAGE, icon: STAND_OUT },
  { suffix: '-dark', page: only('onDark'), icon: only('onDark') },
  { suffix: '-light', page: only('onLight'), icon: only('onLight') },
];
for (const { suffix, page, icon } of VARIANTS) {
  out(`public/brand/formpad-wordmark${suffix}.svg`, tightSvg(word, page));
  out(`public/brand/formpad-mark${suffix}.svg`, tightSvg(mark, page));
  out(`public/brand/formpad-icon${suffix}.svg`, iconSvg(icon));
}
for (const [name, theme] of [['dark', 'onDark'], ['light', 'onLight']]) {
  out(`public/brand/formpad-icon-${name}-512.png`, await png(iconSvg(only(theme)), ICON, 512));
}
out('app/icon.svg', iconSvg(STAND_OUT));
const icoSvg = iconSvg(only('onDark'));
out('app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(icoSvg, ICON, size) })))));
out('app/apple-icon.png', await png(appleSvg(), APPLE, 180));
