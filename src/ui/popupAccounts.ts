import { t } from '../lib/i18n';
import type { FetchStatus } from '../lib/types';
import { statusText } from './nav';

export type RequestFailure = 'errors.privateWindow' | 'errors.openFromToolbar' | 'errors.noResponse';

/** The background did not return a state. Browser exceptions can contain private details. */
export function requestFailure(e: unknown): RequestFailure {
  if (e instanceof Error && (e.message === 'errors.privateWindow' || e.message === 'errors.openFromToolbar')) {
    return e.message;
  }
  return 'errors.noResponse';
}

function lookupReason(status: FetchStatus | undefined): string | null {
  if (status?.kind !== 'error') return null;
  switch (status.message) {
    case 'errors.googleAnswered': {
      const code = status.params?.status;
      if ((typeof code === 'string' || typeof code === 'number') && /^[45]\d{2}$/.test(String(code))) {
        return t('errors.googleAnswered', { status: String(code) });
      }
      break;
    }
    case 'errors.googleAccessDenied':
    case 'errors.invalidAccountList':
    case 'errors.noGoogleTab':
    case 'errors.privateWindow':
    case 'errors.googleNoAnswer':
      return statusText(status);
    case 'status.safariGuideFailed':
      return t('status.safariGuideFailed', { detail: t('errors.generic').replace(/[.。]$/, '') });
  }
  return t('errors.googleNoAnswer');
}

export function accountView(status: FetchStatus | undefined, rows: number, fetching: boolean, failure: RequestFailure | null) {
  const busy = fetching || (!failure && status?.kind === 'loading');
  const reason = busy ? null : failure ? t(failure) : lookupReason(status);
  if (rows > 0) return { kind: 'list', reason, busy };
  if (reason) return { kind: 'failed', reason, busy };
  if (!busy && status?.kind === 'ok') return { kind: 'empty', reason: null, busy };
  return { kind: 'loading', reason: null, busy: true };
}
