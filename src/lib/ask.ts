import { t, type MessageKey } from './i18n';
import type { Account, WizardState } from './types';

/**
 * Store review pages, through short links on uzero.app. The real targets live in the site's
 * public/_redirects, so they can change without an extension update.
 * TODO: until the listings are live these land on the uzero.app home page.
 * An empty value hides the button.
 */
export const REVIEW_URLS: Record<Store, string> = {
  chrome: 'https://uzero.app/review/chrome',
  edge: 'https://uzero.app/review/edge',
  firefox: 'https://uzero.app/review/firefox',
};

/**
 * Feedback form, through a short link on uzero.app (see the site's public/_redirects).
 * TODO: lands on uzero.app/support/ until the forms.zonily.cloud form exists.
 */
export const FEEDBACK_URL = 'https://uzero.app/feedback';

export const SITE_URL = 'https://uzero.app/';

/** Default share text in the UI language. A function, so it is read after initI18n(). */
export function defaultShareText(): string {
  return t('ask.shareText');
}

export type Store = 'chrome' | 'edge' | 'firefox';

export interface AskState {
  /** 1-5 once the user picked a rating. They are never asked again after that. */
  rating?: number;
  /** Times the user pressed "Not now". */
  dismissals: number;
  /** Last "Not now", ms since epoch. */
  dismissedAt?: number;
  shown?: boolean;
}

export const ASK_KEY = 'uzero:ask';
export const EMPTY_ASK: AskState = { dismissals: 0 };

export function sanitizeAsk(input: unknown): AskState {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: AskState = {
    dismissals: Number.isInteger(raw.dismissals) && (raw.dismissals as number) > 0 ? Math.min(raw.dismissals as number, 99) : 0,
  };
  if (Number.isInteger(raw.rating) && (raw.rating as number) >= 1 && (raw.rating as number) <= 5) out.rating = raw.rating as number;
  if (typeof raw.dismissedAt === 'number' && Number.isFinite(raw.dismissedAt)) out.dismissedAt = raw.dismissedAt;
  if (raw.shown === true) out.shown = true;
  return out;
}

export function shouldAsk(s: AskState): boolean {
  return s.rating === undefined && s.dismissals === 0 && s.dismissedAt === undefined && s.shown !== true;
}

export function isFullReorder(w: WizardState | null): w is WizardState {
  return w?.phase === 'done' && w.queue.length > 0 && w.completed.length === w.queue.length &&
    w.queue.every((email) => w.completed.includes(email));
}

export function hasFullReorderMatch(w: WizardState | null, accounts: readonly Account[]): boolean {
  if (!isFullReorder(w)) return false;
  const order = accounts.filter((a) => !a.signedOut).sort((a, b) => a.index - b.index);
  return w.queue.every((email, i) => order[i]?.email === email);
}

export function rate(s: AskState, rating: number): AskState {
  return sanitizeAsk({ ...s, rating });
}

export function dismiss(s: AskState, now: number): AskState {
  return { ...s, dismissals: s.dismissals + 1, dismissedAt: now };
}

export function showUpdatesInvite(rating: number): boolean {
  return rating === 4 || rating === 5;
}

/** Which store this build came from. Edge runs the Chrome build, so check the user agent. */
export function detectStore(browserName: string, userAgent: string): Store | null {
  if (browserName === 'firefox') return 'firefox';
  if (browserName === 'edge') return 'edge';
  if (browserName === 'chrome') return /\bEdg\//.test(userAgent) ? 'edge' : 'chrome';
  return null;
}

/** Store proper names. UI text uses reviewLabel(), a whole translated sentence per store. */
export const STORE_NAMES: Record<Store, string> = {
  chrome: 'Chrome Web Store',
  edge: 'Edge Add-ons',
  firefox: 'Firefox Add-ons',
};

const REVIEW_KEYS: Record<Store, MessageKey> = {
  chrome: 'ask.reviewChrome',
  edge: 'ask.reviewEdge',
  firefox: 'ask.reviewFirefox',
};

/** Button text for the store review link, e.g. "Review on the Chrome Web Store". */
export function reviewLabel(store: Store): string {
  return t(REVIEW_KEYS[store]);
}

export interface ShareLink {
  id: 'x' | 'bluesky' | 'linkedin' | 'reddit';
  label: string;
  href: string;
}

export function shareLinks(url = SITE_URL, text = defaultShareText()): ShareLink[] {
  const e = encodeURIComponent;
  return [
    { id: 'x', label: 'X', href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}` },
    { id: 'bluesky', label: 'Bluesky', href: `https://bsky.app/intent/compose?text=${e(`${text} ${url}`)}` },
    { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}` },
    { id: 'reddit', label: 'Reddit', href: `https://www.reddit.com/submit?url=${e(url)}&title=${e(text)}` },
  ];
}

// ---- storage -----------------------------------------------------------------
// Extension pages use browser.storage.local. The design preview (plain tab) falls back to localStorage.

function hasExtStorage(): boolean {
  return typeof browser !== 'undefined' && !!browser.runtime?.id && !!browser.storage?.local;
}

export async function loadAsk(): Promise<AskState> {
  try {
    if (hasExtStorage()) {
      const got = await browser.storage.local.get(ASK_KEY);
      return sanitizeAsk(got[ASK_KEY]);
    }
    return sanitizeAsk(JSON.parse(localStorage.getItem(ASK_KEY) ?? 'null'));
  } catch {
    return { ...EMPTY_ASK };
  }
}

export async function saveAsk(s: AskState): Promise<void> {
  try {
    if (hasExtStorage()) await browser.storage.local.set({ [ASK_KEY]: s });
    else localStorage.setItem(ASK_KEY, JSON.stringify(s));
  } catch {
    // The prompt impression is recorded before this best-effort write.
  }
}
