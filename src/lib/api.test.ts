import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { getApi } from './api';
import { DEFAULT_PREFS, type AppState } from './types';

const pinned: AppState = {
  prefs: { ...DEFAULT_PREFS, pinEnabled: true },
  accounts: [], status: { kind: 'ok', at: 1 }, wizard: null,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fakeBrowser.reset();
});

it('reads the latest Pin setting once after writes during a popup refresh', async () => {
  vi.stubGlobal('browser', fakeBrowser);
  const api = await getApi();
  const read = vi.spyOn(api, 'send').mockResolvedValue(pinned);
  const accept = vi.fn();
  let resume = () => {};
  const after = new Promise<void>((resolve) => { resume = resolve; });
  const stop = api.subscribe(accept, { after, onError: vi.fn() });
  try {
    await fakeBrowser.storage.local.set({ prefs: { pinEnabled: false } });
    await fakeBrowser.storage.local.set({ prefs: pinned.prefs });
    expect(read).not.toHaveBeenCalled();
    resume();
    await vi.waitFor(() => expect(accept).toHaveBeenCalledWith(pinned));
    expect(read).toHaveBeenCalledExactlyOnceWith({ type: 'getState' });
  } finally {
    stop();
    resume();
  }
});

it('keeps listening after a transport failure and discards a read from a closed popup', async () => {
  vi.stubGlobal('browser', fakeBrowser);
  const api = await getApi();
  const accept = vi.fn();
  const onError = vi.fn();
  let finish = (_: AppState) => {};
  const pending = new Promise<AppState>((resolve) => { finish = resolve; });
  const read = vi.spyOn(api, 'send')
    .mockRejectedValueOnce(new Error('errors.noResponse'))
    .mockResolvedValueOnce(pinned)
    .mockReturnValueOnce(pending);
  const stop = api.subscribe(accept, { after: Promise.resolve(), onError });
  try {
    await fakeBrowser.storage.local.set({ prefs: { pinEnabled: false } });
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
    await fakeBrowser.storage.local.set({ prefs: pinned.prefs });
    await vi.waitFor(() => expect(accept).toHaveBeenCalledWith(pinned));
    await fakeBrowser.storage.local.set({ prefs: { pinEnabled: false } });
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3));
  } finally {
    stop();
  }
  finish({ ...pinned, prefs: DEFAULT_PREFS });
  await pending;
  expect(accept).toHaveBeenCalledOnce();
});
