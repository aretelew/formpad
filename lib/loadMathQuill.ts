// Loads the vendored MathQuill build (lib/mathquill, built from vendor/mathquill
// by `npm run build:mathquill`) on the client and returns its v3 API.
//
// The build is a classic script that sets window.MathQuill and touches the DOM
// when it runs, so it can only be imported in the browser. Its stylesheet is
// imported once in app/layout.tsx.

export type MathQuillAPI = MathQuill.v3.API;
export type MathField = MathQuill.v3.EditableMathQuill;
export type MathFieldConfig = MathQuill.v3.Config;

let api: Promise<MathQuillAPI> | null = null;

export function loadMathQuill(): Promise<MathQuillAPI> {
  api ??= import('@/lib/mathquill/mathquill.js').then(() => {
    const global = (window as unknown as { MathQuill?: MathQuill.MathQuill }).MathQuill;
    if (!global) throw new Error('MathQuill build did not set window.MathQuill');
    return global.getInterface(3);
  });
  return api;
}
