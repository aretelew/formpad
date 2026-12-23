import { describe, expect, it } from 'vitest';
import { rootsToLatex } from './rootsToLatex';

describe('rootsToLatex', () => {
  it.each([
    ['√9', '\\sqrt{9}'],
    ['√2.25+1', '\\sqrt{2.25}+1'],
    ['2√x', '2\\sqrt{x}'],
    ['√π', '\\sqrt{π}'],
    ['√∞', '\\sqrt{∞}'],
    ['√(9+7)', '\\sqrt{9+7}'],
    ['√(1+√(4))', '\\sqrt{1+\\sqrt{4}}'],
    ['(√4)+1', '(\\sqrt{4})+1'],
    ['√√16', '\\sqrt{\\sqrt{16}}'],
    ['√+1', '\\sqrt{}+1'],
    ['√(2', '\\sqrt{}(2'],
  ])('%s → %s', (text, latex) => {
    expect(rootsToLatex(text)).toBe(latex);
  });
});
