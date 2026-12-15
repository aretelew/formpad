// Numeric definite integrals and limits of a plain number function. The
// Compute Engine estimates integrals by random sampling (∫₀¹x² dx comes out
// as 0.3334±0.0001) and takes limits in radians whatever the angle mode, so
// we do both ourselves.

// 10-point Gauss–Legendre nodes and weights on [−1, 1]: exact for
// polynomials up to degree 19 on each panel.
const NODES = [
  -0.9739065285171717, -0.8650633666889845, -0.6794095682990244, -0.4333953941292472, -0.1488743389816312,
  0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717,
];
const WEIGHTS = [
  0.0666713443086881, 0.1494513491505806, 0.219086362515982, 0.2692667193099963, 0.2955242247147529,
  0.2955242247147529, 0.2692667193099963, 0.219086362515982, 0.1494513491505806, 0.0666713443086881,
];
const PANELS = 10;

function gaussLegendre(f: (x: number) => number, a: number, b: number, panels: number): number {
  const width = (b - a) / panels;
  let sum = 0;
  for (let p = 0; p < panels; p++) {
    const mid = a + (p + 0.5) * width;
    for (let i = 0; i < NODES.length; i++) sum += WEIGHTS[i] * f(mid + (NODES[i] * width) / 2);
  }
  return (sum * width) / 2;
}

/**
 * ∫ f over finite [a, b]. Done twice, the second time split at an uneven
 * point (so a pole in the middle can't cancel out by symmetry); a smooth f
 * gives the same answer both times. If they disagree, f blows up or jumps
 * inside the range, and the integral is NaN rather than a guess.
 */
function onFinite(f: (x: number) => number, a: number, b: number, panels = PANELS): number {
  const coarse = gaussLegendre(f, a, b, panels);
  const split = a + 0.618 * (b - a);
  const fine = gaussLegendre(f, a, split, panels) + gaussLegendre(f, split, b, panels);
  if (!Number.isFinite(fine) || Math.abs(fine - coarse) > 1e-9 * Math.max(1, Math.abs(fine))) return NaN;
  return fine;
}

/**
 * ∫ f from a to b. An infinite bound is mapped onto a finite range
 * (x = a + t/(1−t) for t in [0, 1)), whose end the nodes never touch, with
 * more panels, since the mapped function changes fast near t = 1; the whole
 * line is split at 0.
 */
export function integrate(f: (x: number) => number, a: number, b: number): number {
  if (a === b) return 0;
  if (a > b) return -integrate(f, b, a);
  if (Number.isFinite(a) && Number.isFinite(b)) return onFinite(f, a, b);
  if (Number.isFinite(a)) return onFinite((t) => f(a + t / (1 - t)) / (1 - t) ** 2, 0, 1, 3 * PANELS);
  if (Number.isFinite(b)) return onFinite((t) => f(b - t / (1 - t)) / (1 - t) ** 2, 0, 1, 3 * PANELS);
  return integrate(f, -Infinity, 0) + integrate(f, 0, Infinity);
}

// Agreement needed between two estimates of a limit, relative to its size.
const LIMIT_AGREEMENT = 1e-7;

function agree(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= LIMIT_AGREEMENT * Math.max(1, Math.abs(y));
}

/**
 * The limit of f as x → a, or NaN if there is none (the sides differ, or f
 * keeps oscillating). For finite a, f is averaged either side at a step h,
 * whose error goes as h², and Richardson extrapolation from h and h/2
 * cancels that term. At ±∞ the error goes as 1/x, 1/x², …; extrapolating
 * twice, from x, 2x and 4x, cancels the first two while x stays small enough
 * for rounding not to grow ((1+1/x)^x loses digits as x grows). Two such
 * estimates, at different steps, must agree.
 */
export function limit(f: (x: number) => number, a: number): number {
  if (Number.isFinite(a)) {
    if (!agree(f(a + 1e-9), f(a - 1e-9))) return NaN;
    const mean = (h: number) => (f(a + h) + f(a - h)) / 2;
    const extrapolated = (h: number) => (4 * mean(h / 2) - mean(h)) / 3;
    const [coarse, fine] = [extrapolated(1e-2), extrapolated(1e-3)];
    return agree(coarse, fine) ? fine : NaN;
  }
  const at = (x: number) => f(Math.sign(a) * x);
  const once = (x: number) => 2 * at(2 * x) - at(x);
  const extrapolated = (x: number) => (4 * once(2 * x) - once(x)) / 3;
  const [coarse, fine] = [extrapolated(1e3), extrapolated(1e4)];
  return agree(coarse, fine) ? fine : NaN;
}
