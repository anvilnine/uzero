import { describe, expect, it, vi } from 'vitest';
import { errorText, messageText, openPanelVia, pinErrorText, statusText } from './nav';
import { KeyedError } from '../lib/types';

describe('openPanelVia', () => {
  it('opens Chrome’s side panel for the window', async () => {
    const open = vi.fn(async () => undefined);
    expect(await openPanelVia({ sidePanel: { open } }, 3)).toBe(true);
    expect(open).toHaveBeenCalledWith({ windowId: 3 });
  });

  it('opens Firefox’s sidebar', async () => {
    const open = vi.fn(async () => undefined);
    expect(await openPanelVia({ sidebarAction: { open } }, undefined)).toBe(true);
    expect(open).toHaveBeenCalledOnce();
  });

  it('calls the browser right away, before the caller awaits anything', () => {
    const open = vi.fn(() => new Promise<void>(() => {}));
    void openPanelVia({ sidePanel: { open } }, 1);
    expect(open).toHaveBeenCalledOnce();
  });

  it('reports false when the browser refuses, so the caller can open a tab instead', async () => {
    expect(await openPanelVia({ sidePanel: { open: () => Promise.reject(new Error('no gesture')) } }, 1)).toBe(false);
    expect(
      await openPanelVia({
        sidebarAction: {
          open: () => {
            throw new Error('not allowed');
          },
        },
      }, undefined),
    ).toBe(false);
  });

  it('reports false without a panel API or (Chrome) a window id', async () => {
    expect(await openPanelVia(null, 1)).toBe(false);
    expect(await openPanelVia({}, 1)).toBe(false);
    expect(await openPanelVia({ sidePanel: { open: async () => undefined } }, undefined)).toBe(false);
  });
});

describe('stored background text', () => {
  it('translates message keys with their params', () => {
    expect(messageText('errors.googleAnswered', { status: '403' })).toBe('Google answered 403');
    expect(statusText({ kind: 'error', message: 'status.safariGuideFailed', params: { detail: 'boom' }, at: 1 })).toBe(
      'Safari guide: boom. Reopen the reorder from Uzero.',
    );
    expect(pinErrorText('safari.pinRulesFailedPaused', { detail: 'DNR rejected' })).toContain(
      'Pin could not update its link rules: DNR rejected. Pin is paused.',
    );
  });

  it('shows English saved by an older version, and raw browser errors, as they are', () => {
    const old = 'Safari guide: tab gone. Reopen the reorder from Uzero.';
    expect(statusText({ kind: 'error', message: old, at: 1 })).toBe(old);
    expect(statusText({ kind: 'error', message: 'Failed to fetch', at: 1 })).toBe('Failed to fetch');
    expect(pinErrorText('Pin is paused because Allow in Private Browsing is on.')).toBe(
      'Pin is paused because Allow in Private Browsing is on.',
    );
  });

  it('has nothing to show without an error', () => {
    expect(statusText({ kind: 'ok', at: 1 })).toBeNull();
    expect(statusText(undefined)).toBeNull();
    expect(pinErrorText(null)).toBeNull();
    // Same as 1.3.1: an error with no message shows no banner.
    expect(statusText({ kind: 'error', message: '', at: 1 })).toBeNull();
  });

  it('translates errors that carry a key, including ones rebuilt from a background envelope', () => {
    expect(errorText(new KeyedError('errors.noReorder'))).toBe('No reorder in progress.');
    expect(errorText(Object.assign(new Error('errors.googleAnswered'), { params: { status: '500' } }))).toBe('Google answered 500');
    expect(errorText(new Error('Forbidden sender'))).toBe('Forbidden sender');
    expect(errorText(new Error(''))).toBe('Something went wrong.');
  });
});
