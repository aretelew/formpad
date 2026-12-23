// A derivative of order n is written dⁿ/dxⁿ, with n after the d at the top and
// after the variable at the bottom. The Compute Engine takes d⁵/d⁵x for a
// fraction of letters, in which d⁵ cancels, and in d²/dx³ goes by the top order
// alone. Neither is likely what was meant.

// Each part takes the spaces after it, so that there is one way to match them.
const ORDER = String.raw`(?:\^\{([^{}]*)\}\s*)?`;
const D = String.raw`(?:d|\\partial)\s*${ORDER}`;
const VARIABLE = String.raw`(?:[a-zA-Z]|\\[a-zA-Z]+(?![a-zA-Z]))\s*(?:_\{[^{}]*\}\s*)?`;

/** The d at the top, but not a variable's: d₁. */
const TOP = new RegExp(`^${D}(?!_)`);
/** dx², or one of those at the bottom of a mixed derivative: dy dx². */
const DIFFERENTIAL = `${D}${VARIABLE}${ORDER}`;
const BOTTOM = new RegExp(`^(?:${DIFFERENTIAL})+$`);

function isMisformed(top: string, bottom: string): boolean {
  const d = TOP.exec(top);
  if (!d || !BOTTOM.test(bottom)) return false;
  const order = d[1] ?? '1';
  const parts = [...bottom.matchAll(new RegExp(DIFFERENTIAL, 'g'))].map(([, misplaced, own = '1']) => ({ misplaced, own }));
  // d²/d²x; but d/(d²x) may well be letters, which ∂ never is.
  if (parts.some((part) => part.misplaced)) {
    return parts.length === 1 && (parts[0].misplaced === order || bottom.startsWith('\\partial'));
  }
  if (parts.length === 1) return parts[0].own !== order;
  // Orders in letters, ∂ⁿ/∂y∂xᵐ, can't be added up.
  const total = parts.reduce((sum, { own }) => sum + Number(own), 0);
  return !Number.isNaN(total) && String(total) !== order;
}

/** The content of the `{…}` that opens at `open`. */
function groupAt(latex: string, open: number): string {
  let depth = 0;
  for (let i = open; i < latex.length; i++) {
    if (latex[i] === '{') depth++;
    else if (latex[i] === '}' && --depth === 0) return latex.slice(open + 1, i);
  }
  return latex.slice(open + 1);
}

/** Whether `latex` has a derivative with an order in the wrong place, d²/d²x, or two that don't match, d²/dx³. */
export function hasMisformedDerivative(latex: string): boolean {
  return [...latex.matchAll(/(?<=\\frac)\{/g)].some(({ index }) => {
    const top = groupAt(latex, index);
    return isMisformed(top, groupAt(latex, index + top.length + 2));
  });
}
