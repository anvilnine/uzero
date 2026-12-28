import { browser } from 'wxt/browser';
import { KeyedError } from './types';

/** A failed fetch alone does not tell us whether the browser withheld site access. */
export async function accountRequestError(url: string): Promise<KeyedError> {
  try {
    const access = await browser.permissions.contains({ origins: [`${new URL(url).origin}/*`] });
    if (access === false) return new KeyedError('errors.googleAccessDenied');
  } catch {
    // Some browsers cannot check site access. Never request a grant during a refresh.
  }
  return new KeyedError('errors.googleNoAnswer');
}
