import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THEME, MARK_THEME_SCRIPT, markTheme, parseTheme, THEME_KEY } from './theme';

/** A page on a device set to dark or light: its <html> class. */
function page(deviceIsDark: boolean, saved: string | null | Error) {
  const root = { dark: true };
  vi.stubGlobal('document', { documentElement: { classList: { toggle: (_: string, on: boolean) => { root.dark = on; } } } });
  vi.stubGlobal('matchMedia', () => ({ matches: deviceIsDark }));
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => {
      if (saved instanceof Error) throw saved;
      return key === THEME_KEY ? saved : null;
    },
  });
  return root;
}
const runScript = () => new Function(MARK_THEME_SCRIPT)();

afterEach(() => vi.unstubAllGlobals());

describe('the theme', () => {
  it('reads only the themes there are', () => {
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('sepia')).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });

  // The script can't share markTheme's code, so check that they agree.
  const saves = [null, '"system"', '"light"', '"dark"', '"sepia"', '{broken'];
  it.each(saves.flatMap((saved) => [true, false].map((dark) => [saved, dark] as const)))(
    'is the same from the head script as from markTheme: %s, device dark: %s', (saved, deviceIsDark) => {
      let theme = DEFAULT_THEME;
      try { theme = parseTheme(JSON.parse(saved ?? 'null')) ?? DEFAULT_THEME; } catch { /* the default */ }
      const root = page(deviceIsDark, saved);
      markTheme(theme);
      const expected = root.dark;
      root.dark = !expected;
      runScript();
      expect(root.dark).toBe(expected);
      expect(expected).toBe(theme === 'system' ? deviceIsDark : theme === 'dark');
    });

  it("follows the device where storage is blocked", () => {
    const root = page(false, new Error('blocked'));
    runScript();
    expect(root.dark).toBe(false);
  });
});
