// UI client -> background messages.
// In a plain browser tab (design preview, no extension runtime) the mock is used; it is only
// bundled in non-production builds (`pnpm build:preview`, `pnpm dev`).
import { KeyedError, type AppState, type Envelope, type Request, type Response } from './types';
import { STATS_KEY } from './stats';

type Listener = (state: AppState) => void;

interface SubscriptionOptions {
  /** Record writes immediately, then read the latest state once the popup finishes refreshing. */
  after: Promise<void>;
  onError: (error: unknown) => void;
}

export interface Api {
  send<T extends Request['type']>(req: Extract<Request, { type: T }>): Promise<Response<T>>;
  /** Fires whenever prefs, accounts, status or wizard change in storage. */
  subscribe(fn: Listener, options?: SubscriptionOptions): () => void;
}

function inExtension(): boolean {
  return typeof browser !== 'undefined' && !!browser.runtime?.id;
}

const real: Api = {
  async send(req) {
    const res = (await browser.runtime.sendMessage(req)) as Envelope<any> | undefined;
    if (!res) throw new KeyedError('errors.noResponse');
    // The error is a MessageKey or raw text; ui/nav errorText shows either.
    if (!res.ok) throw Object.assign(new Error(res.error), res.params ? { params: res.params } : {});
    return res.data;
  },
  subscribe(fn, options) {
    // A burst of storage writes (refresh writes accounts, prefs, status...) becomes one getState,
    // and a slow answer never overwrites a newer one.
    let scheduled = false;
    let closed = false;
    let seq = 0;
    let applied = 0;
    const pull = async () => {
      if (options) await options.after;
      if (closed) return;
      scheduled = false;
      const mine = ++seq;
      try {
        const state = await real.send({ type: 'getState' });
        if (closed || mine < applied) return;
        applied = mine;
        fn(state);
      } catch (e) {
        if (!closed && mine >= applied) options?.onError(e);
      }
    };
    const onChange = (changes: Record<string, unknown>) => {
      // Stats change on every pinned link and are not part of AppState.
      if (Object.keys(changes).every((k) => k === STATS_KEY)) return;
      if (scheduled || closed) return;
      scheduled = true;
      queueMicrotask(() => void pull());
    };
    browser.storage.onChanged.addListener(onChange);
    return () => {
      closed = true;
      browser.storage.onChanged.removeListener(onChange);
    };
  },
};

let cached: Promise<Api> | null = null;

export function getApi(): Promise<Api> {
  if (!cached) {
    if (inExtension()) cached = Promise.resolve(real);
    else if (import.meta.env.MODE !== 'production') cached = import('./api.mock').then((m) => m.mockApi);
    else cached = Promise.reject(new KeyedError('errors.openFromToolbar'));
  }
  return cached;
}
