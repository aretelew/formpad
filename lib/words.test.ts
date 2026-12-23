import { describe, expect, test } from 'vitest';
import { findWords, joinWords, leadingWord } from './words';

describe('leadingWord', () => {
  test('reads a function in a word as its letters', () => {
    expect(leadingWord('speed=5')).toBe('speed');
    expect(leadingWord(String.raw`\cos t=5`)).toBe('cost');
    expect(leadingWord(String.raw`dis\tan ce=5`)).toBe('distance');
    expect(leadingWord(String.raw`\operatorname{ans}wer=5`)).toBe('answer');
    expect(leadingWord('speed_{1}=5')).toBe('speed');
  });

  test('leaves short names, functions and equations', () => {
    for (const latex of ['ab=5', String.raw`\operatorname{total}=5`, 'total=5', String.raw`\sin x=0.5`, 'xyz=5', String.raw`2speed=5`, '']) {
      expect(leadingWord(latex)).toBeNull();
    }
  });
});

test('findWords is quick in a long run of letters', () => {
  const letters = Array(4000).fill('a');
  const start = performance.now();
  expect(findWords(letters, new Set())).toEqual([]);
  expect(findWords([...letters, ...'speed'], new Set(['speed']))).toHaveLength(1);
  expect(performance.now() - start).toBeLessThan(500);
});

describe('joinWords', () => {
  const join = (latex: string, ...words: string[]) => joinWords(latex, new Set(words));

  test('makes each word one name, the longest first', () => {
    expect(join(String.raw`2speedx+\frac{speed}{t}`, 'speed')).toBe(String.raw`2\mathit{speed}x+\frac{\mathit{speed}}{t}`);
    expect(join('speeds', 'speed', 'speeds')).toBe(String.raw`\mathit{speeds}`);
    expect(join(String.raw`\cos t+\cos\left(t\right)`, 'cost')).toBe(String.raw`\mathit{cost}+\cos\left(t\right)`);
  });

  test('leaves the names in subscripts and commands', () => {
    expect(join('v_{speed}', 'speed')).toBe('v_{speed}');
    expect(join(String.raw`\begin{bmatrix}mat\end{bmatrix}`, 'mat')).toBe(String.raw`\begin{bmatrix}\mathit{mat}\end{bmatrix}`);
    expect(join(String.raw`\int_{speed}^{1}x`, 'speed')).toBe(String.raw`\int_{\mathit{speed}}^{1}x`);
  });

  test('spells the functions in a subscript', () => {
    expect(join(String.raw`v_{\max}+\theta_{\min}+v_{\cos t}`)).toBe(String.raw`v_{max}+\theta_{min}+v_{cost}`);
    expect(join(String.raw`\int_{\cos t}^{1}x`)).toBe(String.raw`\int_{\cos t}^{1}x`);
  });
});
