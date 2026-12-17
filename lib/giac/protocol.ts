// Messages between the page and the Giac worker.

/** Runs `commands` in order; the reply holds the last one's answer. */
export type GiacRequest = { id: number; commands: string[] };

/** The answer as Giac wrote it, or why there is none (Giac didn't load). */
export type GiacReply = { id: number; output: string } | { id: number; failed: string };
