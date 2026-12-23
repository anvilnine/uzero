export const SIGNUP_HOST = 'https://join.anvilnine.com/*';
export const SIGNUP_ENDPOINT = 'https://join.anvilnine.com/join/uzero-updates';
export const UPDATES_URL = 'https://uzero.app/updates/';

type SignupPermission = { origins: string[]; data_collection?: string[] };
type PermissionRequest = (request: SignupPermission) => Promise<boolean>;

export type SignupResult = 'invalid' | 'fallback' | 'error' | 'new' | 'already';

export async function submitUpdatesSignup(
  address: string,
  newsletter: boolean,
  browserName: string,
  requestPermission?: PermissionRequest,
  send = fetch,
): Promise<SignupResult> {
  const email = address.trim();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid';

  if (!requestPermission || browserName === 'safari') return 'fallback';
  try {
    const permission = { origins: [SIGNUP_HOST] };
    const granted = await requestPermission(browserName === 'firefox'
      ? { ...permission, data_collection: ['personallyIdentifyingInfo'] }
      : permission);
    if (!granted) return 'fallback';
  } catch {
    return 'fallback';
  }

  try {
    const response = await send(SIGNUP_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, newsletter, source: 'extension' }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 400) return 'invalid';
    if (!response.ok) return 'error';
    const result = await response.json();
    if (result?.ok === true && (result.status === 'new' || result.status === 'already')) return result.status;
  } catch {
    return 'error';
  }
  return 'error';
}
