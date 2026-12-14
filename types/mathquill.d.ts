// Public types of the vendored MathQuill fork (declares the global `MathQuill` namespace).
/// <reference path="../vendor/mathquill/src/mathquill.d.ts" />

// The build output is a classic script (no exports) that sets window.MathQuill.
declare module '@/lib/mathquill/mathquill.js';
