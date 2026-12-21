import { describe, expect, it } from 'vitest';
import { COLUMN_W, MIN_MARGIN, placeColumn } from './column';

describe('placeColumn', () => {
  it('centers the column on the window', () => {
    expect(placeColumn(1920, 0)).toEqual({ left: 410, right: 410, fills: false });
  });

  it("stays centered when the sidebar opens into the margin", () => {
    expect(placeColumn(1920, 248)).toEqual({ left: 410, right: 410, fills: false });
  });

  it('moves right to keep its margin from the sidebar', () => {
    expect(placeColumn(1600, 248)).toEqual({ left: 344, right: 156, fills: false });
  });

  it('fills the pane once a margin would be too narrow', () => {
    expect(placeColumn(1480, 248)).toEqual({ left: 248, right: 0, fills: true });
    expect(placeColumn(1480, 0)).toEqual({ left: 190, right: 190, fills: false });
    expect(placeColumn(1000, 0)).toEqual({ left: 0, right: 0, fills: true });
  });

  it('switches exactly where both margins fit', () => {
    const closed = COLUMN_W + 2 * MIN_MARGIN;
    expect(placeColumn(closed, 0).fills).toBe(false);
    expect(placeColumn(closed - 1, 0).fills).toBe(true);
    const open = 248 + closed;
    expect(placeColumn(open, 248).fills).toBe(false);
    expect(placeColumn(open - 1, 248).fills).toBe(true);
  });
});
