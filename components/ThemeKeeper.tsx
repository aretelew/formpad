'use client';

// Keeps the theme's mark on <html> (lib/theme.ts) up to date on every page: as
// one is chosen, here or in another tab, and as the device turns light or dark.

import { useEffect } from 'react';
import { DEFAULT_THEME, DEVICE_IS_DARK, markTheme, parseTheme, THEME_KEY } from '@/lib/theme';
import { getPreference, subscribeToPreference } from './usePreference';

export default function ThemeKeeper() {
  useEffect(() => {
    // Read here, not from the hook: while the page hydrates, that gives the fallback, which would flash.
    const mark = () => markTheme(getPreference(THEME_KEY, parseTheme, DEFAULT_THEME));
    mark();
    const unsubscribe = subscribeToPreference(THEME_KEY, mark);
    const device = matchMedia(DEVICE_IS_DARK);
    device.addEventListener('change', mark);
    return () => {
      unsubscribe();
      device.removeEventListener('change', mark);
    };
  }, []);
  return null;
}
