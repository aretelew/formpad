// The theme: light, dark, or whichever the device is set to. It is a mark on
// <html>, the class "dark", that CSS reads (the palettes in app/globals.css).
// Like the sidebar's (lib/pinnedSidebar.ts), it's there before anything is
// drawn, so a page never opens in one theme and turns into the other.

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'system';

/** Where it is saved: a JSON string, or nothing until one is chosen. */
export const THEME_KEY = 'formpad.theme';
export const DEVICE_IS_DARK = '(prefers-color-scheme: dark)';

export const parseTheme = (v: unknown): Theme | null => THEMES.find((theme) => theme === v) ?? null;

/** Runs in the page's head, before anything is drawn. components/ThemeKeeper.tsx keeps the mark up to date afterwards. */
export const MARK_THEME_SCRIPT =
  `{let saved;try{saved=JSON.parse(localStorage.getItem('${THEME_KEY}'))}catch{}document.documentElement.classList.toggle('dark',saved==='dark'||(saved!=='light'&&matchMedia('${DEVICE_IS_DARK}').matches))}`;

export function markTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && matchMedia(DEVICE_IS_DARK).matches));
}
