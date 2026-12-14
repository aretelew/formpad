# Vendored code

## mathquill/

Source of the Desmos MathQuill fork, copied in unmodified.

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
- `app/layout.tsx` imports `lib/mathquill/mathquill.css` before `globals.css`, so the
  app's own MathQuill rules in `globals.css` come after it and win on equal specificity.
- Types come from `mathquill/src/mathquill.d.ts`, referenced in `types/mathquill.d.ts`.
  `vendor/` is excluded from the app's `tsconfig.json`.

### Local changes

Keep a list here of every change made to files under `mathquill/`, with the reason, so
upstream updates can be merged deliberately.

- (none yet)
