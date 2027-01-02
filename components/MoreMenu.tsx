'use client';

// The menu at the right end of the top bar: the theme, which is light, dark or
// the device's own, and the legal pages.

import Link from 'next/link';
import { Menu } from '@base-ui/react/menu';
import { Check, Ellipsis, FileText, Monitor, Moon, Shield, Sun, type LucideIcon } from 'lucide-react';
import { DEFAULT_THEME, parseTheme, THEME_KEY, THEMES, type Theme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { MENU_ITEM, MENU_POPUP } from './menuStyles';
import { usePreference } from './usePreference';

const CHOICES: Record<Theme, { label: string; Icon: LucideIcon }> = {
  system: { label: 'System', Icon: Monitor },
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
};

const PAGES = [
  { href: '/terms', label: 'Terms', Icon: FileText },
  { href: '/privacy', label: 'Privacy', Icon: Shield },
];

const ITEM = cn(MENU_ITEM, 'data-[highlighted]:bg-secondary');

export default function MoreMenu({ className }: { className?: string }) {
  const [theme, setTheme] = usePreference(THEME_KEY, parseTheme, DEFAULT_THEME);
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="More" title="More" className={className}>
        <Ellipsis size={17} aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-40">
          <Menu.Popup className={MENU_POPUP}>
            <Menu.Group>
              <Menu.GroupLabel className="px-2 pt-1 pb-0.5 text-[11px] text-muted-foreground">Theme</Menu.GroupLabel>
              <Menu.RadioGroup value={theme} onValueChange={setTheme}>
                {THEMES.map((value) => {
                  const { label, Icon } = CHOICES[value];
                  return (
                    <Menu.RadioItem key={value} value={value} closeOnClick className={ITEM}>
                      <Icon size={14} aria-hidden className="text-muted-foreground" />
                      <span className="flex-1">{label}</span>
                      <Menu.RadioItemIndicator><Check size={14} aria-hidden /></Menu.RadioItemIndicator>
                    </Menu.RadioItem>
                  );
                })}
              </Menu.RadioGroup>
            </Menu.Group>
            <Menu.Separator className="-mx-1 my-1.5 h-px bg-foreground/20" />
            {PAGES.map(({ href, label, Icon }) => (
              <Menu.Item key={href} render={<Link href={href} />} className={ITEM}>
                <Icon size={14} aria-hidden className="text-muted-foreground" /> {label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
