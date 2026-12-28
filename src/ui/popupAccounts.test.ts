import { describe, expect, it } from 'vitest';
import { accountView, requestFailure } from './popupAccounts';
import type { FetchStatus } from '../lib/types';

const failed: FetchStatus = { kind: 'error', message: 'errors.googleAnswered', params: { status: '503' }, at: 1 };

describe('account lookup in the popup', () => {
  it('offers a retry after a failed first lookup and keeps any remembered rows visible', () => {
    expect(accountView(failed, 0, false, null)).toEqual({ kind: 'failed', reason: 'Google answered 503', busy: false });
    expect(accountView(failed, 1, false, null)).toEqual({ kind: 'list', reason: 'Google answered 503', busy: false });
  });

  it('only suggests signing in after a successful empty lookup', () => {
    expect(accountView({ kind: 'ok', at: 2 }, 0, false, null).kind).toBe('empty');
    expect(accountView({ kind: 'idle' }, 0, false, null).kind).toBe('loading');
    expect(accountView({ kind: 'loading' }, 0, false, null).kind).toBe('loading');
    expect(accountView(failed, 0, true, null)).toEqual({ kind: 'loading', reason: null, busy: true });
    expect(accountView(failed, 1, true, null)).toEqual({ kind: 'list', reason: null, busy: true });
  });

  it('distinguishes a missing Safari tab, a private window and denied site access', () => {
    const noTab = { ...failed, message: 'errors.noGoogleTab' };
    expect(accountView(noTab, 0, false, null).reason).toContain('Open any Google page');
    const denied = { ...failed, message: 'errors.googleAccessDenied' };
    expect(accountView(denied, 0, false, null).reason).toContain('Allow Uzero');
    const blocked = requestFailure(new Error('errors.privateWindow'));
    expect(accountView(undefined, 0, false, blocked).reason).toContain('private windows');
  });

  it('keeps browser details, unrelated keys and untrusted HTTP values out of both views', () => {
    for (const error of [
      { ...failed, message: 'private detail' },
      { ...failed, message: '' },
      { ...failed, message: 'popup.signIn' },
      { ...failed, params: { status: '403 private detail' } },
    ]) {
      for (const count of [0, 1]) {
        expect(accountView(error, count, false, null).reason).toBe('No response from Google');
      }
    }
    const guide = { ...failed, message: 'status.safariGuideFailed', params: { detail: 'private detail' } };
    expect(accountView(guide, 1, false, null).reason).not.toContain('private detail');
    const problem = requestFailure(new Error('private detail'));
    expect(accountView({ kind: 'ok', at: 1 }, 0, false, problem)).toEqual({
      kind: 'failed', reason: 'No response from Uzero.', busy: false,
    });
    expect(accountView({ kind: 'loading' }, 1, false, problem).kind).toBe('list');
  });
});
