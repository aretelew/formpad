// Giac's answer to evalf(solve(…)), read as the real roots it lists.

/** What solve() shows: the real roots, or a failure. */
export type SolveResult = { roots: number[] } | { error: string };

/**
 * Reads `list[2.0,3.0]` or `[]` as roots. Anything else is a failure: an error
 * from Giac (`GIAC_ERROR: Unable to isolate function floor`), or a list with
 * something that isn't a number, such as `list[v_x]` for x = x, true of every x.
 */
export function readRoots(output: string): SolveResult {
  const text = output.trim();
  if (text.startsWith('GIAC_ERROR')) return { error: text.replace(/^GIAC_ERROR:\s*/, '') };
  const match = /^(?:list)?\[([^]*)\]$/.exec(text);
  if (!match) return { error: `unexpected answer: ${text}` };
  if (!match[1].trim()) return { roots: [] };
  const roots = match[1].split(',').map((item) => item.trim());
  if (!roots.every((root) => /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(root))) {
    return { error: `not a number: ${text}` };
  }
  return { roots: tidy(roots.map(Number)) };
}

// Giac's numeric solver leaves noise from rounding: in degrees,
// sin(x) + cos(x) = 1 gives 4.86e-13 for 0 and -359.999999999 for −360.
// A root tiny next to the largest is 0, and roots that agree to 10
// significant digits are one root. A root alone keeps its value: x = 10^-12
// is no noise.
function tidy(roots: number[]): number[] {
  const scale = Math.max(...roots.map(Math.abs));
  const snapped = roots.map((root) => (Math.abs(root) < scale * 1e-10 ? 0 : root));
  const sorted = snapped.sort((a, b) => a - b);
  return sorted.filter((root, i) => i === 0 || Number(root.toPrecision(10)) !== Number(sorted[i - 1].toPrecision(10)));
}
