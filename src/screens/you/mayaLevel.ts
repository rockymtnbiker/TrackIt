import type { MayaLevel } from '../../lib/settingsApi';

/**
 * Version 2 names for the stored Maya level. The stored values do not change, so build 3 keeps
 * working: 'self' (version 1's "I'm self-motivated") is Off.
 */
export const MAYA_LEVELS: { value: MayaLevel; label: string; sub: string }[] = [
  { value: 'self', label: 'Off', sub: 'Maya stays quiet.' },
  { value: 'occasional', label: 'Occasional', sub: 'A short note when it helps. Recommended.' },
  { value: 'lots', label: 'Lots', sub: 'Frequent notes and check-ins.' },
];

export function mayaLevelLabel(level: MayaLevel): string {
  return MAYA_LEVELS.find((item) => item.value === level)?.label ?? 'Occasional';
}
