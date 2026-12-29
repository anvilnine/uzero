// Links to the Uzero forms on forms.zonily.cloud. The contract (field names, values) is
// docs/feedback-forms.md at the Anvil Nine root. Opening a link is the only thing that leaves the
// browser, and only when the user clicks it. Uzero has no accounts, so no user fields are sent.

import { detectStore, FEEDBACK_URL } from './ask';

export const ISSUES_URL = 'https://github.com/anvilnine/uzero/issues';
export const SUPPORT_EMAIL_URL = 'mailto:hello@anvilnine.com';

/** Feature request form. Set it to '' to hide the link. */
export const FEATURE_REQUEST_URL = 'https://forms.zonily.cloud/form/9T5PLe7c';

export interface FormContext {
  env: 'prod' | 'dev';
  /** The page or section holding the link, e.g. `options`. */
  source: string;
  version?: string;
  locale?: string;
}

/** `base` with the hidden field values added, or '' while `base` is empty. */
export function formLink(base: string, ctx: FormContext): string {
  if (!base) return '';
  const u = new URL(base);
  u.searchParams.set('app', 'uzero');
  u.searchParams.set('env', ctx.env);
  u.searchParams.set('source', ctx.source);
  if (ctx.version) u.searchParams.set('version', ctx.version);
  if (ctx.locale) u.searchParams.set('locale', ctx.locale);
  return u.toString();
}

/** Context for a link on an extension page. Safe to call outside the extension (design preview). */
export function pageContext(source: string): FormContext {
  const manifest = typeof browser !== 'undefined' && browser.runtime?.getManifest ? browser.runtime.getManifest() : undefined;
  return {
    env: import.meta.env.MODE === 'production' ? 'prod' : 'dev',
    source,
    version: manifest?.version,
    locale: typeof navigator === 'undefined' ? undefined : navigator.language,
  };
}

// The form accepts one source slug. Never put an exception, status params or the user agent in it.
const lookupReasons = new Map([
  ['errors.googleAnswered', 'http'],
  ['errors.googleNoAnswer', 'no-reply'],
  ['errors.noGoogleTab', 'no-tab'],
  ['errors.noResponse', 'no-response'],
  ['errors.googleAccessDenied', 'access'],
  ['errors.invalidAccountList', 'invalid-list'],
]);

export function lookupReportLink(reason: string, browserName: string): string {
  if (!reason || reason === 'errors.privateWindow' || reason === 'errors.openNormalWindow' ||
      reason === 'errors.openFromToolbar' || reason === 'status.safariGuideFailed') return '';
  const family = browserName === 'safari' ? 'safari' : detectStore(browserName, globalThis.navigator?.userAgent ?? '');
  if (!family) return '';
  const category = lookupReasons.get(reason) ?? 'lookup';
  try {
    if (typeof browser !== 'undefined' && browser.extension?.inIncognitoContext) return '';
    const { source, env, version } = pageContext(`popup-${family}-${category}`);
    if (!version || !/^\d+(?:\.\d+){0,3}$/.test(version)) return '';
    return formLink(FEEDBACK_URL, { source, env, version });
  } catch {
    // The extension can disconnect during an update. Leave Retry available.
    return '';
  }
}

/** New issue on the public repo, using .github/ISSUE_TEMPLATE/mistranslation.yml. */
export const MISTRANSLATION_URL = 'https://github.com/anvilnine/uzero/issues/new';

export interface MistranslationContext {
  /** Tag of the language shown, e.g. `de`. */
  language: string;
  /** Where the link sits, e.g. `Settings`. English, so the maintainer can read it. */
  where: string;
  version?: string;
  browser?: string;
}

/**
 * Prefilled mistranslation issue. Only the language, place, version and browser go in the URL:
 * never account emails, names or labels.
 */
export function mistranslationLink(ctx: MistranslationContext): string {
  const u = new URL(MISTRANSLATION_URL);
  u.searchParams.set('template', 'mistranslation.yml');
  u.searchParams.set('title', `[${ctx.language}] Mistranslation`);
  u.searchParams.set('language', ctx.language);
  u.searchParams.set('where', ctx.where);
  if (ctx.version) u.searchParams.set('version', ctx.version);
  if (ctx.browser) u.searchParams.set('browser', ctx.browser);
  return u.toString();
}
