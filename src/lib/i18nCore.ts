// Language choice without any string table, safe to import from the background worker.
// Classic-script bundles (the Safari background, content scripts) inline every lazy import, so they
// must never import i18n.ts. They use this file and manifestMessage() instead.
import { storage } from 'wxt/utils/storage';
import LOCALE_LIST from '../../i18n/locales.json';

export interface LocaleInfo {
  /** BCP 47 tag, also the folder name under i18n/. */
  tag: string;
  /** The language's name in that language. */
  name: string;
  /** Folder name under _locales/ (Chrome, Edge, Firefox, Safari). */
  chrome: string;
  /** .lproj folder name for the Safari container app. */
  apple: string;
}

export const LOCALES: readonly LocaleInfo[] = LOCALE_LIST;
export const SOURCE_LOCALE = 'en';
export const AUTO = 'auto';
export const TAGS = new Set(LOCALES.map((l) => l.tag));

let item: ReturnType<typeof storage.defineItem<string>> | undefined;
/**
 * 'auto' follows the browser language. Anything else is a tag from LOCALES. Defined on first use:
 * WXT reads storage as soon as an item is defined, which throws in the plain-browser design preview.
 */
export function languageItem() {
  return (item ??= storage.defineItem<string>('local:language', { fallback: AUTO }));
}

/**
 * Map the browser's language list to a shipped tag. Exact tag first, then script and region rules
 * for Chinese and Portuguese, then the base language. Falls back to English.
 */
export function matchLocale(wanted: readonly string[]): string {
  for (const raw of wanted) {
    if (!raw) continue;
    const w = raw.replace(/_/g, '-');
    const exact = [...TAGS].find((t) => t.toLowerCase() === w.toLowerCase());
    if (exact) return exact;
    const [base = '', ...rest] = w.toLowerCase().split('-');
    if (base === 'zh') {
      const traditional = rest.some((p) => p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo');
      return traditional ? 'zh-Hant' : 'zh-Hans';
    }
    if (base === 'pt') return 'pt-BR';
    if (TAGS.has(base)) return base;
  }
  return SOURCE_LOCALE;
}

/** The browser's languages, UI language first. resolveLanguage('auto') picks from this list. */
export function browserLanguages(): string[] {
  const out: string[] = [];
  try {
    const ui = typeof browser !== 'undefined' ? browser.i18n?.getUILanguage?.() : undefined;
    if (ui) out.push(ui);
  } catch {
    /* design preview: no extension APIs */
  }
  if (typeof navigator !== 'undefined') out.push(...(navigator.languages ?? []), navigator.language);
  return out.filter(Boolean);
}

/** The tag a stored preference resolves to. */
export function resolveLanguage(pref: string | null | undefined, wanted: readonly string[] = browserLanguages()): string {
  return pref && pref !== AUTO && TAGS.has(pref) ? pref : matchLocale(wanted);
}

/**
 * A message from the shipped _locales/<folder>/messages.json in the user's chosen language,
 * falling back to English. Only the manifest.* and guide.frameTitle keys are there
 * (see chromeLocales in scripts/i18n.mjs).
 */
export async function manifestMessage(name: string): Promise<string> {
  let pref: string = AUTO;
  try {
    pref = (await languageItem().getValue()) ?? AUTO;
  } catch {
    /* no storage */
  }
  const folders = [LOCALES.find((l) => l.tag === resolveLanguage(pref))?.chrome, 'en'];
  for (const folder of folders) {
    if (!folder) continue;
    try {
      const res = await fetch(browser.runtime.getURL(`/_locales/${folder}/messages.json` as '/'));
      const data = (await res.json()) as Record<string, { message?: string }>;
      const msg = data[name]?.message;
      if (msg) return msg;
    } catch {
      /* try the next folder */
    }
  }
  return '';
}
