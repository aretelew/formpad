// Where the calculator sits in the window: a column, so the rows, the keypad's
// bar and its keys line up on wide monitors instead of stretching across them.

/** The column's width. The keys sit 6px inside it. */
export const COLUMN_W = 1100;
/** The narrowest margin worth keeping on either side of the column. */
export const MIN_MARGIN = 96;

export type Column = {
  /** Space to the column's left and right, from the window's edges. */
  left: number;
  right: number;
  /** No room for the column with its margins: the calculator fills the pane. */
  fills: boolean;
};

/**
 * The column is centered on the window, so it stays put when the sidebar opens
 * into the left margin; once the sidebar would come within MIN_MARGIN of it,
 * it moves right to keep that margin. When it can't keep both margins, the
 * calculator fills the pane: everything right of `paneLeft`.
 */
export function placeColumn(windowWidth: number, paneLeft: number): Column {
  const left = Math.max((windowWidth - COLUMN_W) / 2, paneLeft + MIN_MARGIN);
  const right = windowWidth - left - COLUMN_W;
  return right >= MIN_MARGIN ? { left, right, fills: false } : { left: paneLeft, right: 0, fills: true };
}
