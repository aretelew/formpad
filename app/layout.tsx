import type { Metadata } from 'next';
import './globals.css';
import { Geist } from "next/font/google";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { cn } from "@/lib/utils";
import { MARK_PINNED_SCRIPT } from "@/lib/pinnedSidebar";
import { MARK_RETURNING_SCRIPT } from "@/lib/firstVisit";
import { MARK_THEME_SCRIPT } from "@/lib/theme";
import ThemeKeeper from "@/components/ThemeKeeper";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

// The math font, self-hosted in full: Google Fonts' subsets drop math symbols
// such as ≤ ∞ ∫ ∑, which would then render in a fallback font.
const jetbrainsMono = localFont({
  src: [
    { path: './fonts/JetBrainsMono-Regular.woff2', weight: '400', style: 'normal' },
    { path: './fonts/JetBrainsMono-Italic.woff2', weight: '400', style: 'italic' },
    // The active parameter in signature help (components/SignatureHelp.tsx).
    { path: './fonts/JetBrainsMono-SemiBold.woff2', weight: '600', style: 'normal' },
    // ∑ and ∏, drawn at twice the text size (vendor/mathquill/src/css/math.less).
    { path: './fonts/JetBrainsMono-ExtraLight.woff2', weight: '200', style: 'normal' },
  ],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'formpad | Scientific calculator',
  description: 'A scientific calculator with exact and decimal answers, and sheets that follow you to every device.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The scripts below mark <html> before React sees it.
    <html lang="en" suppressHydrationWarning className={cn("font-sans antialiased", geist.variable, jetbrainsMono.variable)}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MARK_THEME_SCRIPT + MARK_PINNED_SCRIPT + MARK_RETURNING_SCRIPT }} />
      </head>
      <body>
        {children}
        <ThemeKeeper />
        <Analytics />
      </body>
    </html>
  );
}
