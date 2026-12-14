// Public types of the vendored MathQuill fork (declares the global `MathQuill` namespace).
/// <reference path="../vendor/mathquill/src/mathquill.d.ts" />

interface Window {
  /** Set by lib/mathquill/mathquill.js when it runs. */
  MathQuill?: MathQuill.MathQuill;
}

// The build output is a classic script (no exports) that sets window.MathQuill.
declare module '@/lib/mathquill/mathquill.js';
