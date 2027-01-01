import { afterEach, expect, it, vi } from 'vitest';
import { MARK_RETURNING_SCRIPT } from './firstVisit';

afterEach(() => vi.unstubAllGlobals());

function marks(storage: object | undefined): boolean | undefined {
  let marked: boolean | undefined;
  vi.stubGlobal('document', { documentElement: { toggleAttribute: (_: string, on: boolean) => { marked = on; } } });
  vi.stubGlobal('localStorage', storage);
  new Function(MARK_RETURNING_SCRIPT)();
  return marked;
}

it('marks a browser that has sheets, however they were saved', () => {
  expect(marks({ 'formpad.sheet.1': '{}' })).toBe(true);
  expect(marks({ 'formpad.sheets': '{}' })).toBe(true);
});

it('leaves a first visit unmarked, settings or not, and one with storage blocked', () => {
  expect(marks({})).toBe(false);
  expect(marks({ 'formpad.theme': '"dark"' })).toBe(false);
  expect(marks(undefined)).toBe(false);
});
