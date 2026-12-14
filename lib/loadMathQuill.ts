// Loads the vendored MathQuill build (lib/mathquill, built from vendor/mathquill
// by `npm run build:mathquill`) on the client and returns its v3 API.
//
// The build is a classic script that sets window.MathQuill and touches the DOM
// when it runs, so it can only be imported in the browser. Its stylesheet is
// imported once in app/layout.tsx.

export type MathQuillAPI = MathQuill.v3.API;
export type MathQuillField = MathQuill.v3.EditableMathQuill;
export type MathQuillConfig = MathQuill.v3.Config;
export type MathQuillHandlers = MathQuill.v3.HandlerOptions;
export type MathQuillCursorContext = MathQuill.v3.CursorContext;

let api: Promise<MathQuillAPI> | null = null;

export function loadMathQuill(): Promise<MathQuillAPI> {
  api ??= import('@/lib/mathquill/mathquill.js').then(() => {
    if (!window.MathQuill) throw new Error('MathQuill build did not set window.MathQuill');
    return window.MathQuill.getInterface(3);
  });
  return api;
}
