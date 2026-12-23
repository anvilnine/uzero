// Account label rules: pure, storage-free, shared by the background (store.ts) and the UI.
import type { CustomColor, LabelColor, PresetColor } from './types';

export const LABEL_MAX = 24;

/** Label colors, in the order the UI offers them. */
export const LABEL_COLORS: readonly PresetColor[] = [
  'slate', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink',
];
const COLORS: ReadonlySet<string> = new Set(LABEL_COLORS);

export function isPresetColor(v: unknown): v is PresetColor {
  return typeof v === 'string' && COLORS.has(v);
}

export function isCustomColor(v: unknown): v is CustomColor {
  return typeof v === 'string' && v.length === 7 && /^#[0-9a-f]{6}$/i.test(v);
}

export function isLabelColor(v: unknown): v is LabelColor {
  return isPresetColor(v) || isCustomColor(v);
}

export function sanitizeLabelColor(v: unknown): LabelColor | undefined {
  if (isPresetColor(v)) return v;
  if (isCustomColor(v)) return v.toLowerCase() as CustomColor;
}

// Control chars plus zero-width and bidi overrides (they can spoof how a label reads).
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;

/** Drop control characters and cap at 24 chars, without trimming (for a label still being typed). */
export function cleanLabel(input: string): string {
  return [...input.replace(CONTROL_RE, '')].slice(0, LABEL_MAX).join('');
}

/** Trim, drop control characters, cap at 24 chars. */
export function sanitizeLabel(input: unknown): string {
  if (typeof input !== 'string') return '';
  return [...input.replace(CONTROL_RE, '').trim()]
    .slice(0, LABEL_MAX)
    .join('')
    .trim();
}
