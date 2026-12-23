// Safari Pin eligibility. safariPinError runs in the background and returns message keys only (the
// background has no language loaded). The other helpers run in UI pages and return translated text.
import { t, type MessageKey } from './i18n';

/**
 * Safari DNR has no normal-window condition. This is a permission snapshot, not a toggle lock.
 * A function, not a constant: pages import this module before their language has loaded.
 */
export function safariPrivateLimitation(): string {
  return t('safari.privateLimitation');
}

/** Only an exact false verifies the supported configuration. Missing/failed APIs are unsafe. Returns a MessageKey. */
export async function safariPinError(extension: { isAllowedIncognitoAccess?: () => Promise<unknown> } | undefined): Promise<MessageKey | null> {
  try {
    const allowed = await extension?.isAllowedIncognitoAccess?.();
    if (allowed === false) return null;
    return allowed === true ? 'safari.pinPausedPrivate' : 'safari.pinPausedUnverified';
  } catch {
    return 'safari.pinPausedUnverified';
  }
}

/** A saved preference is not proof that the corresponding rule update succeeded. */
export function safariPinFeedback(on: boolean, pinError: string | null | undefined, verified: boolean): string {
  if (!verified || pinError === undefined) return t('safari.pinNeedsAttentionReopen');
  if (pinError) return t('safari.pinNeedsAttentionSaved');
  return on ? t('safari.pinOn') : t('safari.pinOff');
}
