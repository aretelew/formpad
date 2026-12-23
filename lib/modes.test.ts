import { describe, expect, it } from 'vitest';
import { DEFAULT_MODES, parseModes } from './modes';

describe('parseModes', () => {
  it('reads back what was saved', () => {
    expect(parseModes({ ...DEFAULT_MODES, numbers: 'COMPLEX' })).toEqual({ ...DEFAULT_MODES, numbers: 'COMPLEX' });
  });

  it('keeps modes saved before there was a choice of numbers', () => {
    expect(parseModes({ angle: 'RAD', numberFormat: 'EXACT' })).toEqual({ angle: 'RAD', numberFormat: 'EXACT', numbers: 'REAL' });
  });

  it('is null for anything else', () => {
    for (const saved of [null, 'RAD', {}, { ...DEFAULT_MODES, angle: 'GRAD' }, { ...DEFAULT_MODES, numbers: 'QUATERNION' }]) {
      expect(parseModes(saved)).toBeNull();
    }
  });
});
