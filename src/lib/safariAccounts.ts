// Safari only. Safari never applies DNR header rules to the extension's own requests, so a
// ListAccounts fetch from the background always answers 403. The same fetch run inside a Google
// page answers 200. So read the list through a Google tab the user already has open.
// Never opens a tab: refreshes are triggered by tab loads, and a tab we open would trigger another.
import { browser } from 'wxt/browser';
import { LIST_ACCOUNTS_URL, parseListAccounts } from './accounts';
import { accountRequestError } from './accountAccess';
import { KeyedError, type Account } from './types';

const GOOGLE_TAB = /^https:\/\/([a-z0-9-]+\.)*(google\.com|youtube\.com)\//;

export class NoGoogleTabError extends KeyedError {
  constructor() {
    super('errors.noGoogleTab');
  }
}

/** Google tabs, accounts.google.com first: it is same-origin with ListAccounts. */
async function googleTabs() {
  const tabs = await browser.tabs.query({});
  const google = tabs.filter((t) => t.incognito === false && t.id !== undefined && t.url && GOOGLE_TAB.test(t.url) && t.status === 'complete');
  google.sort((a, b) => Number(new URL(b.url!).host === 'accounts.google.com') - Number(new URL(a.url!).host === 'accounts.google.com'));
  return google.map((t) => ({ tabId: t.id!, origin: new URL(t.url!).origin }));
}

export async function fetchAccountsViaTab(): Promise<Account[]> {
  const tabs = await googleTabs();
  if (!tabs.length) throw new NoGoogleTabError();
  let lastError = new KeyedError('errors.googleNoAnswer');
  for (const { tabId, origin } of tabs.slice(0, 3)) {
    try {
      const [res] = await browser.scripting.executeScript({
        target: { tabId },
        func: async (url: string) => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 10_000);
          try {
            const r = await fetch(url, { method: 'POST', credentials: 'include', cache: 'no-store', signal: ctrl.signal });
            return { status: r.status, body: r.ok ? await r.text() : '' };
          } catch {
            return { status: 0, body: '' };
          } finally {
            clearTimeout(timer);
          }
        },
        args: [LIST_ACCOUNTS_URL],
      });
      const out = res?.result as { status: number; body: string } | undefined;
      if (out?.status === 200) return parseListAccounts(out.body, true);
      if (!out) lastError = await accountRequestError(origin);
      else if (Number.isInteger(out.status) && out.status >= 400 && out.status <= 599) {
        lastError = new KeyedError('errors.googleAnswered', { status: String(out.status) });
      } else lastError = new KeyedError('errors.googleNoAnswer');
    } catch (e) {
      lastError = e instanceof KeyedError ? e : await accountRequestError(origin);
    }
  }
  throw lastError;
}

export function isGoogleTabUrl(url: string | undefined): boolean {
  return !!url && GOOGLE_TAB.test(url);
}
