import { Geist, STIX_Two_Text } from 'next/font/google';

// Shared options for the engine comparison lab (/lab/engines).

const geist = Geist({ subsets: ['latin'] });
const stix = STIX_Two_Text({ subsets: ['latin'], style: ['normal', 'italic'] });

export const FONT_OPTIONS = [
  { id: 'default', label: 'Engine default', family: null },
  { id: 'times', label: 'Times', family: 'Symbola, "Times New Roman", serif' },
  { id: 'stix', label: 'STIX Two', family: stix.style.fontFamily },
  { id: 'geist', label: 'Geist', family: geist.style.fontFamily },
] as const;

export type FontId = (typeof FONT_OPTIONS)[number]['id'];

export function fontFamily(id: string | undefined): string | null {
  return FONT_OPTIONS.find((f) => f.id === id)?.family ?? null;
}

export const DEFAULT_TEX = String.raw`\sqrt{x}+\sqrt[3]{x}+\sqrt[n]{a^2+b^2}`;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function readParams(searchParams: SearchParams) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return {
    font: fontFamily(one(sp.font)),
    tex: one(sp.tex) ?? DEFAULT_TEX,
  };
}
