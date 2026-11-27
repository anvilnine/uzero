// Small navigation helpers that also work in the plain-browser design preview.
import en from '../../i18n/en/app.json';
import { t, type MessageKey } from '../lib/i18n';
import type { FetchStatus, MessageParams } from '../lib/types';

function ext(): typeof browser | null {
  return typeof browser !== 'undefined' && browser.runtime?.id ? browser : null;
}

export function openOptions(hash = ''): void {
  const b = ext();
  if (b && !hash) {
    void b.runtime.openOptionsPage();
    return;
  }
  const url = b ? b.runtime.getURL(`/options.html${hash}` as '/options.html') : `options.html${hash}`;
  window.open(url, '_blank', 'noopener');
}

export interface PanelApis {
  sidePanel?: { open(o: { windowId: number }): Promise<void> };
  sidebarAction?: { open(): Promise<void>; close?(): Promise<void> };
}

/**
 * Open Uzero's side panel (Chrome) or sidebar (Firefox) next to the page.
 * Both need a user gesture, so call it first thing in a click handler, before any await:
 * the browser call happens right away, and the promise only reports how it went.
 * Resolves false when the browser has neither, no window id is known yet (Chrome), or it refused.
 */
export function openSidePanel(windowId: number | undefined): Promise<boolean> {
  return openPanelVia(ext() as PanelApis | null, windowId);
}

/** openSidePanel with the browser APIs passed in (tests). */
export function openPanelVia(b: PanelApis | null, windowId: number | undefined): Promise<boolean> {
  try {
    let opening: Promise<void> | undefined;
    if (b?.sidePanel && windowId !== undefined) opening = b.sidePanel.open({ windowId });
    else if (b?.sidebarAction) opening = b.sidebarAction.open();
    if (opening) return opening.then(() => true, () => false);
  } catch {
    /* no gesture, or not allowed here */
  }
  return Promise.resolve(false);
}

export function closeView(): void {
  window.close();
}

/** Close the side panel. Firefox ignores window.close() in a sidebar, so use its own API there. */
export function closePanel(): void {
  const b = ext() as PanelApis | null;
  const close = b?.sidebarAction?.close;
  if (!close) {
    window.close();
    return;
  }
  close.call(b!.sidebarAction).catch(() => window.close());
}

export const reducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const isKey = (s: string): s is MessageKey => Object.hasOwn(en, s);

/**
 * Text the background sent or stored (see StoredMessage in lib/types): a message key is shown in
 * the current language, anything else (a raw browser error, English saved by an older version) as is.
 */
export function messageText(message: string, params?: MessageParams): string {
  return isKey(message) ? t(message, params) : message;
}

/** The account-refresh error line, or null when the last refresh did not fail. */
export function statusText(status: FetchStatus | null | undefined): string | null {
  if (status?.kind !== 'error') return null;
  // 1.3.1 showed no banner for an error with no message. Keep that.
  return status.message ? messageText(status.message, status.params) : null;
}

/** Safari's Pin error line (AppState.pinError + pinErrorParams), or null when there is none. */
export function pinErrorText(pinError: string | null | undefined, params?: MessageParams): string | null {
  return pinError ? messageText(pinError, params) : null;
}

/** An error for display. KeyedErrors, and background errors that carried a key, are translated. */
export function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e ?? '');
  if (!m) return t('errors.generic');
  const params = e instanceof Error ? (e as { params?: MessageParams }).params : undefined;
  return messageText(m, params);
}
