// UI strings. The one source is i18n/<tag>/app.json at the repo root. English is bundled; every other
// language loads on demand. Pages call initI18n() before they mount, then use t() synchronously.
// The manifest and the Safari container app read the same files through scripts/i18n.mjs.
import en from '../../i18n/en/app.json';
import { AUTO, LOCALES, SOURCE_LOCALE, TAGS, languageItem, matchLocale, resolveLanguage } from './i18nCore';

export { AUTO, LOCALES, SOURCE_LOCALE, languageItem, matchLocale, resolveLanguage, type LocaleInfo } from './i18nCore';

export type MessageKey = keyof typeof en;
type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
type Message = string | Plural;
type Catalog = Record<string, Message>;
export type Params = Record<string, string | number>;

// Vite splits each language into its own chunk. Keys are paths like ../../i18n/de/app.json.
const loaders = import.meta.glob<{ default: Catalog }>(['../../i18n/*/app.json', '!../../i18n/en/app.json']);

let lang = SOURCE_LOCALE;
let catalog: Catalog = en as Catalog;
let rules = new Intl.PluralRules(SOURCE_LOCALE);

/** The language strings are shown in now. */
export function currentLanguage(): string {
  return lang;
}

/** Load the strings for a tag. Unknown tags and load failures leave English in place. */
export async function useLanguage(tag: string): Promise<void> {
  let next: Catalog = en as Catalog;
  if (tag !== SOURCE_LOCALE) {
    const load = loaders[`../../i18n/${tag}/app.json`];
    try {
      if (load) next = { ...(en as Catalog), ...(await load()).default };
      else tag = SOURCE_LOCALE;
    } catch {
      tag = SOURCE_LOCALE;
      next = en as Catalog;
    }
  }
  lang = tag;
  catalog = next;
  rules = new Intl.PluralRules(tag);
  if (typeof document !== 'undefined') document.documentElement.lang = tag;
}

/** Read the saved preference and load that language. Call before mounting a page. */
export async function initI18n(): Promise<string> {
  let pref: string = AUTO;
  if (hasExtension()) {
    try {
      pref = (await languageItem().getValue()) ?? AUTO;
    } catch {
      /* storage unavailable: follow the browser */
    }
  }
  await useLanguage(resolveLanguage(pref));
  return lang;
}

/** Save the preference. Open pages reload through watchLanguage. */
export async function saveLanguage(pref: string): Promise<void> {
  await languageItem().setValue(pref === AUTO || TAGS.has(pref) ? pref : AUTO);
}

/** Reload the page when the language changes in another page. */
export function watchLanguage(): () => void {
  if (!hasExtension()) return () => {};
  try {
    return languageItem().watch(() => location.reload());
  } catch {
    return () => {};
  }
}

/** False in the plain-browser design preview, where there is no extension storage. */
function hasExtension(): boolean {
  return typeof browser !== 'undefined' && !!browser.runtime?.id;
}

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => {
    const v = params[name];
    if (v === undefined) return m;
    return typeof v === 'number' ? formatNumber(v) : v;
  });
}

/** Number in the current language's format. */
export function formatNumber(n: number): string {
  try {
    return new Intl.NumberFormat(lang).format(n);
  } catch {
    return String(n);
  }
}

/**
 * The string for `key` in the current language, with {name} placeholders filled.
 * Plural messages pick their form from params.count.
 */
export function t(key: MessageKey, params?: Params): string {
  const msg = catalog[key] ?? (en as Catalog)[key];
  if (msg === undefined) return key;
  if (typeof msg === 'string') return fill(msg, params);
  const count = typeof params?.count === 'number' ? params.count : 0;
  const form = rules.select(count);
  return fill(msg[form] ?? msg.other, params);
}

/** Upper case with the current language's rules (Turkish dotted i). */
export function upper(text: string): string {
  return text.toLocaleUpperCase(lang);
}
