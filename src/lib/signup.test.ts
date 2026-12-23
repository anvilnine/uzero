import { describe, expect, it, vi } from 'vitest';
import { ISSUES_URL, SUPPORT_EMAIL_URL } from './feedback';
import { SIGNUP_ENDPOINT, SIGNUP_HOST, UPDATES_URL, submitUpdatesSignup } from './signup';

const address = 'mira.signup@uzero.app';
const allowed = async () => true;

describe('Uzero updates signup', () => {
  it.each(['', 'mira', 'mira@a', 'mira@two addresses.test', 'a'.repeat(254) + '@uzero.app'])(
    'validates before asking for access',
    async (invalid) => {
      const permission = vi.fn();
      const send = vi.fn();
      expect(await submitUpdatesSignup(invalid, false, 'chrome', permission, send)).toBe('invalid');
      expect(permission).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('keeps the address local if permission is denied, unsupported or unavailable', async () => {
    const send = vi.fn();
    const denied = vi.fn(async () => false);
    const unavailable = vi.fn(async () => { throw new Error('Permission request failed'); });
    expect(await submitUpdatesSignup(address, false, 'edge', denied, send)).toBe('fallback');
    expect(await submitUpdatesSignup(address, true, 'chrome', unavailable, send)).toBe('fallback');
    expect(await submitUpdatesSignup(address, true, 'firefox', undefined, send)).toBe('fallback');
    expect(await submitUpdatesSignup(address, true, 'safari', denied, send)).toBe('fallback');
    expect(denied).toHaveBeenCalledExactlyOnceWith({ origins: [SIGNUP_HOST] });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([[false, 'new'], [true, 'already']] as const)('sends the explicit newsletter choice %s', async (newsletter, status) => {
    const request = vi.fn(allowed);
    const send = vi.fn(async () => Response.json({ ok: true, status }));
    expect(await submitUpdatesSignup(` ${address} `, newsletter, 'chrome', request, send)).toBe(status);
    expect(request).toHaveBeenCalledExactlyOnceWith({ origins: [SIGNUP_HOST] });
    expect(request.mock.invocationCallOrder[0]).toBeLessThan(send.mock.invocationCallOrder[0]!);
    expect(send).toHaveBeenCalledExactlyOnceWith(SIGNUP_ENDPOINT, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: address, newsletter, source: 'extension' }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    }));
  });

  it('requests data collection opt-in along with host access on Firefox', async () => {
    const request = vi.fn(allowed);
    const send = vi.fn(async () => Response.json({ ok: true, status: 'new' }));
    expect(await submitUpdatesSignup(address, false, 'firefox', request, send)).toBe('new');
    expect(request).toHaveBeenCalledExactlyOnceWith({
      origins: [SIGNUP_HOST],
      data_collection: ['personallyIdentifyingInfo'],
    });
  });

  it('shows input validation when the server declines the address', async () => {
    const send = async () => Response.json({ ok: false, error: 'invalid_email' }, { status: 400 });
    expect(await submitUpdatesSignup(address, false, 'edge', allowed, send)).toBe('invalid');
  });

  it.each([
    () => Response.json({ ok: false, error: 'rate_limit' }, { status: 429 }),
    () => Response.json({ ok: true }),
    () => new Response('not JSON'),
    () => { throw new TypeError('Network error'); },
  ])('returns a generic retry state on an unsuccessful response', async (respond) => {
    expect(await submitUpdatesSignup(address, false, 'edge', allowed, async () => respond())).toBe('error');
  });

  it('uses the published signup and support destinations', () => {
    expect(SIGNUP_HOST).toBe('https://join.anvilnine.com/*');
    expect(SIGNUP_ENDPOINT).toBe('https://join.anvilnine.com/join/uzero-updates');
    expect(UPDATES_URL).toBe('https://uzero.app/updates/');
    expect(ISSUES_URL).toBe('https://github.com/anvilnine/uzero/issues');
    expect(SUPPORT_EMAIL_URL).toBe('mailto:hello@anvilnine.com');
  });
});
