import type { Metadata } from 'next';
import EngineCompare from './EngineCompare';
import { FONT_OPTIONS } from './shared';

// Engine lab: compare math input engines side by side. Not linked from the app.

export const metadata: Metadata = { title: 'Engine lab · Math input' };

export default function EngineLab() {
  return <EngineCompare fonts={FONT_OPTIONS.map(({ id, label }) => ({ id, label }))} />;
}
