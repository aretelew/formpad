import type { Metadata } from 'next';
// MathQuill's stylesheet first, so the app's own rules in globals.css come after it.
import '@/lib/mathquill/mathquill.css';
import './globals.css';
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: 'AI Scientific Calculator',
  description: 'Scientific calculator with AI explanations',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn("dark font-sans", geist.variable)}>
      <body>{children}</body>
    </html>
  );
}
