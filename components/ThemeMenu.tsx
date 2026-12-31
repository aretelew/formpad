'use client';

// The theme, at the right end of the top bar and in the legal pages' footer: a sun or a moon, for the theme
// that shows, and a menu to choose light, dark or the device's own.

import { Menu } from '@base-ui/react/menu';
import { Check, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { DEFAULT_THEME, parseTheme, THEME_KEY, THEMES, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { MENU_ITEM, MENU_POPUP } from './menuStyles';
import { usePreference } from './usePreference';

const CHOICES: Record<Theme, { label: string; Icon: LucideIcon }> = {
  system: { label: 'System', Icon: Monitor },
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
};

export default function ThemeMenu({ className }: { className?: string }) {
  const [theme, setTheme] = usePreference(THEME_KEY, parseTheme, DEFAULT_THEME);
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Theme" title="Theme" className={className}>
        {/* Chosen in CSS: the server can't know which theme shows. */}
        <Sun size={17} aria-hidden className="dark:hidden" />
        <Moon size={17} aria-hidden className="hidden dark:block" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-40">
          <Menu.Popup className={MENU_POPUP}>
            <Menu.RadioGroup value={theme} onValueChange={setTheme}>
              {THEMES.map((value) => {
                const { label, Icon } = CHOICES[value];
                return (
                  <Menu.RadioItem key={value} value={value} closeOnClick
                    className={cn(MENU_ITEM, 'data-[highlighted]:bg-secondary')}>
                    <Icon size={14} aria-hidden className="text-muted-foreground" />
                    <span className="flex-1">{label}</span>
                    <Menu.RadioItemIndicator><Check size={14} aria-hidden /></Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                );
              })}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
