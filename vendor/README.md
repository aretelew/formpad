# Vendored code

## mathquill/

Source of the Desmos MathQuill fork, with the local changes listed below.

- Upstream: https://github.com/desmosinc/mathquill (branch `main`)
- Commit: `bb9974ab637e1dd57673fe8c96a00c85cfc3da37` (2026-08-07)
- License: MPL-2.0 (stated in `mathquill/package.json` and each source file's header;
  full text at https://mozilla.org/MPL/2.0/). Files we modify stay under the MPL.

Build it with `npm run build:mathquill`. That runs `scripts/build-mathquill.mjs`, which
follows the fork's Makefile (full build: intro + sources + outro, transpiled to ES5;
`src/css/main.less` compiled with lessc) and writes the result to `lib/mathquill/`.
The built files are committed so the app doesn't need `make` to run.

How the app uses it:

- `lib/loadMathQuill.ts` imports the build on the client and returns `MathQuill.getInterface(3)`.
- `components/MathField.tsx` is the editable field component (replaces react-mathquill).
- `app/globals.css` imports `lib/mathquill/mathquill.css` into a `mathquill` cascade
  layer, so the app's own (unlayered) MathQuill rules always win without `!important`.
  MathQuill's own `!important` rules still beat ours, so its selection colours are
  wired to CSS custom properties (`--mq-selection-*`) that `globals.css` sets instead
  (see Local changes).
- Types come from `mathquill/src/mathquill.d.ts`, referenced in `types/mathquill.d.ts`.
  `vendor/` is excluded from the app's `tsconfig.json`.

### Local changes

Keep a list here of every change made to files under `mathquill/`, with the reason, so
upstream updates can be merged deliberately.

- `src/css/selections.less`: the selection colours are LESS variables
  (`@selection-background`, `@selection-blur-background`, `@selection-blur-color`), with
  upstream's values as defaults. Upstream hard-codes them with `!important`, so the app
  can't restyle selections from its own CSS; `scripts/build-mathquill.mjs` points them
  at the app's `--mq-selection-*` CSS custom properties.
- `src/services/keystroke.ts`: Mac editing shortcuts. Upstream only maps the Windows/Linux
  `Ctrl-` combos, so on a Mac Cmd/Option-Backspace and Cmd/Option-arrows did nothing.
  Cmd-Backspace/Delete delete to the start/end of the block (like `Ctrl-Backspace/Del`),
  Cmd-Left/Right/Up/Down act as Home/End/`Ctrl-Home`/`Ctrl-End` (with Shift to select).
  Option-Backspace/Delete and Option-Left/Right (with Shift to select) work on words; the
  previously empty `Ctrl-Left/Right` cases do the same. A word is a run of digits, decimal
  points, letters and attached sub/superscripts; any other node counts as one word
  (`isWordNode`, `wordEndInDir`, `moveWordDir`, `selectWordDir`, `deleteWordDir`).
  `ctrlDeleteDir` now shares `deleteToNodeInDir` with word deletion.
- `src/services/mouse.ts`: double-click selects the word under the pointer
  (`selectWordAtCursor` in keystroke.ts), triple-click selects everything. Upstream's
  mousedown calls `preventDefault`, which turns off the browser's own word selection,
  and had nothing in its place.
