// Loads Giac's WebAssembly build (scripts/build-giac.sh) and gives its one
// entry point: caseval, which evaluates a command in Giac's syntax and returns
// the answer as text.

/** Evaluates `command` in Giac's syntax: `solve(x^2=4,x)` → `list[-2,2]`. */
export type Caseval = (command: string) => string;

// The seconds Giac may spend on one command before it stops with
// "GIAC_ERROR: User interrupt". It counts the time while it computes: an
// endless computation ends, and the worker stays usable.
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
