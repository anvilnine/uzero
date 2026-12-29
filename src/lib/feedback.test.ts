import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { formLink, lookupReportLink } from './feedback';

const BASE = 'https://forms.zonily.cloud/form/abc123';

describe('formLink', () => {
  it('returns an empty string while the form URL is blank', () => {
    expect(formLink('', { env: 'prod', source: 'options' })).toBe('');
  });

  it('adds the hidden fields from the feedback-forms contract', () => {
    const u = new URL(formLink(BASE, { env: 'prod', source: 'options', version: '1.2.0', locale: 'en-US' }));
    expect(u.origin + u.pathname).toBe(BASE);
    expect(Object.fromEntries(u.searchParams)).toEqual({
      app: 'uzero',
      env: 'prod',
      source: 'options',
      version: '1.2.0',
      locale: 'en-US',
    });
  });

  it('leaves out optional fields that are missing and never sends user fields', () => {
    const u = new URL(formLink(BASE, { env: 'dev', source: 'options' }));
    expect([...u.searchParams.keys()]).toEqual(['app', 'env', 'source']);
  });
});

describe('lookupReportLink', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports the browser family and reason without sending the browser string, locale or account', () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ manifest_version: 3, name: 'Uzero', version: '1.5.0' });
    vi.stubGlobal('navigator', { language: 'en-US', userAgent: 'Mock Edg/123.4 profile/42' });
    const link = new URL(lookupReportLink('errors.googleAnswered', 'chrome'));
    expect(link.origin + link.pathname).toBe('https://uzero.app/feedback');
    expect([...link.searchParams]).toEqual([
      ['app', 'uzero'], ['env', 'dev'], ['source', 'popup-edge-http'], ['version', '1.5.0'],
    ]);
    const raw = 'https://accounts.invalid/?user=cedar.demo@uzero.app';
    expect(lookupReportLink(raw, 'firefox')).toBe('https://uzero.app/feedback?app=uzero&env=dev&source=popup-firefox-lookup&version=1.5.0');
    expect(lookupReportLink('errors.googleNoAnswer', raw)).toBe('');
  });

  it('skips private windows and errors outside the account lookup', () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ manifest_version: 3, name: 'Uzero', version: '1.5.0' });
    expect(lookupReportLink('errors.noGoogleTab', 'safari')).toContain('source=popup-safari-no-tab');
    expect(lookupReportLink('errors.privateWindow', 'safari')).toBe('');
    expect(lookupReportLink('errors.openNormalWindow', 'safari')).toBe('');
    expect(lookupReportLink('status.safariGuideFailed', 'safari')).toBe('');
  });

  it('skips reporting if the extension disconnected or returned an invalid version', () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest')
      .mockImplementationOnce(() => { throw new Error('context invalidated'); })
      .mockReturnValueOnce({ manifest_version: 3, name: 'Uzero', version: '1?profile=42' });
    expect(lookupReportLink('errors.noResponse', 'firefox')).toBe('');
    expect(lookupReportLink('errors.noResponse', 'firefox')).toBe('');
  });
});
