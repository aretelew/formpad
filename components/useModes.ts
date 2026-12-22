'use client';

// The number format, angle unit and number system: a preference, the same in every sheet.

import { DEFAULT_MODES, parseModes } from '@/lib/modes';
import { usePreference } from './usePreference';

export const useModes = () => usePreference('formpad.modes', parseModes, DEFAULT_MODES);
