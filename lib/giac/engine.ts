// Loads Giac's WebAssembly build (scripts/build-giac.sh) and runs requests in
// it. Giac's one entry point is caseval, which evaluates a command in Giac's
// syntax and returns the answer as text.

export type AngleUnit = 'rad' | 'deg';

/** A command in Giac's syntax, and the unit Giac reads its angles in. */
export type GiacRequest = { angle: AngleUnit; command: string };

/**
 * Why Giac gave no answer to a request:
 * - 'load': it couldn't be loaded (a dropped connection, say);
 * - 'crash': it trapped running the command, as its WebAssembly build does
 *   printing an integer of ~25,000 digits; the same command always does;
 * - 'stuck': it ran past the time it may take (client.ts).
 */
export type GiacFault = 'load' | 'crash' | 'stuck';

/** Giac's answer to a request, or why it gave none. */
export type GiacAnswer = { output: string } | { fault: GiacFault };

/** The worker's reply: Giac's answer, or why it gave none, with the error for the console. */
export type GiacReply = { output: string } | { fault: GiacFault; detail: string };

/** Evaluates a command in Giac's syntax: `solve(x^2=4,x)` → `list[-2,2]`. */
export type Caseval = (command: string) => string;

// The seconds Giac may spend on one command before it stops with
// "GIAC_ERROR: User interrupt". It counts the time while it computes: an
// endless computation ends, and the engine stays usable.
const GIAC_TIMEOUT_SECONDS = 5;

type GiacModule = { cwrap: (name: string, returns: string, args: string[]) => Caseval };
type CreateGiac = (options: object) => Promise<GiacModule>;

/** Loads the build whose giac.mjs is at `url`; giac.wasm sits beside it. */
export async function loadGiac(url: string): Promise<Caseval> {
  const { default: createGiac }: { default: CreateGiac } = await import(/* webpackIgnore: true */ /* @vite-ignore */ url);
  // Giac prints a warning about OpenGL, which it has no use for here.
  const giac = await createGiac({ print: () => {}, printErr: () => {} });
  const caseval = giac.cwrap('caseval', 'string', ['string']);
  caseval(`timeout ${GIAC_TIMEOUT_SECONDS}`);
  // How often, in steps, Giac checks the clock.
  caseval('ckevery 10000');
  return caseval;
}

/** Giac's answer to `request`. The angle unit is a setting of Giac's, so it is set first. */
export function evaluate(caseval: Caseval, { angle, command }: GiacRequest): string {
  caseval(`angle_radian:=${angle === 'rad' ? 1 : 0}`);
  return caseval(command);
}
