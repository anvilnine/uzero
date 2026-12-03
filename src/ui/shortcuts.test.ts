import { describe, expect, it, vi } from 'vitest';
import { openShortcutSettings, readAccountShortcuts, shortcutSettings } from './shortcuts';

const chromeSettings = { kind: 'chromium', url: 'chrome://extensions/shortcuts' } as const;
const firefoxSettings = { kind: 'firefox' } as const;

describe('readAccountShortcuts', () => {
  it('maps reported shortcuts to Uzero account positions in order', async () => {
    const getAll = async () => [
      { name: 'switch-4', description: 'Switch to account 4', shortcut: 'Alt+4' },
      { name: '_execute_action', description: '', shortcut: 'Alt+U' },
      { name: 'switch-2', description: 'Switch to account 2', shortcut: '' },
      { name: 'switch-1', description: 'Switch to account 1', shortcut: 'Ctrl+Shift+M' },
    ];

    expect(await readAccountShortcuts({ getAll })).toEqual([
      { position: 1, key: 'Ctrl+Shift+M' },
      { position: 2, key: '' },
      { position: 3, key: undefined },
      { position: 4, key: 'Alt+4' },
    ]);
  });

  it.each([undefined, {}, { getAll: () => Promise.reject(new Error('Unavailable')) }])(
    'leaves every binding unknown when commands cannot be read (%o)', async (commands) => {
      expect(await readAccountShortcuts(commands)).toEqual([
        { position: 1, key: undefined },
        { position: 2, key: undefined },
        { position: 3, key: undefined },
        { position: 4, key: undefined },
      ]);
    },
  );
});

describe('shortcutSettings', () => {
  it('targets Chrome shortcuts from desktop Chrome', () => {
    expect(shortcutSettings('chrome', 'Chrome/142.0')).toEqual(chromeSettings);
  });

  it.each([['edge', ''], ['chrome', 'Chrome/142.0 Safari/537.36 Edg/142.0']])(
    'targets Edge shortcuts when the %s build runs in Edge', (build, agent) => {
      expect(shortcutSettings(build, agent)).toEqual({ kind: 'chromium', url: 'edge://extensions/shortcuts' });
    },
  );

  it('targets Firefox shortcuts on desktop Firefox', () => {
    expect(shortcutSettings('firefox', 'Firefox/144.0')).toEqual(firefoxSettings);
  });

  it('offers Safari directions from Safari 26 on macOS', () => {
    expect(shortcutSettings('safari', 'Version/26.0 Safari/605.1.15', 'mac')).toEqual({ kind: 'safari' });
  });

  it.each([
    ['safari', 'Version/18.6 Safari/605.1.15', 'mac'],
    ['safari', 'Version/26.0 Safari/605.1.15', 'ios'],
    ['safari', 'Version/26.0 Safari/605.1.15', undefined],
    ['firefox', 'Mozilla/5.0 (Android 16; Mobile; rv:144.0) Firefox/144.0', undefined],
    ['firefox', 'Firefox/144.0', 'android'],
    ['other', '', undefined],
  ])('omits native editing on unsupported platforms (%s, %s, %s)', (build, agent, os) => {
    expect(shortcutSettings(build, agent, os)).toEqual({ kind: 'unsupported' });
  });
});

describe('openShortcutSettings', () => {
  it('opens the Chromium shortcut editor as a tab', async () => {
    const create = vi.fn().mockResolvedValue({ id: 2, url: 'chrome://extensions/shortcuts' });

    expect(await openShortcutSettings(chromeSettings, { tabs: { create } })).toBe(true);
    expect(create).toHaveBeenCalledWith({ url: 'chrome://extensions/shortcuts' });
  });

  it('opens the Firefox editor through the native commands API', async () => {
    const open = vi.fn().mockResolvedValue(undefined);
    const create = vi.fn();

    expect(await openShortcutSettings(firefoxSettings, {
      commands: { openShortcutSettings: open }, tabs: { create },
    })).toBe(true);
    expect(open).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
  });

  it('reports missing and rejected settings APIs so the user gets manual directions', async () => {
    expect(await openShortcutSettings(firefoxSettings, {})).toBe(false);
    expect(await openShortcutSettings(firefoxSettings, {
      commands: { openShortcutSettings: async () => { throw new Error('Unavailable'); } },
    })).toBe(false);
    expect(await openShortcutSettings(chromeSettings, {
      tabs: { create: async () => { throw new Error('Unavailable'); } },
    })).toBe(false);
  });
});
