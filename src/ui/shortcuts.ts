import { detectStore } from '../lib/ask';

type BrowserCommand = { name?: string; shortcut?: string };

type CommandsApi = {
  getAll?: () => Promise<readonly BrowserCommand[]>;
  openShortcutSettings?: () => Promise<void>;
};

export type ShortcutBrowser = {
  commands?: CommandsApi;
  tabs?: { create?: (options: { url: string }) => Promise<unknown> };
};

export type AccountShortcut = { position: number; key: string | undefined };

type ShortcutSettings =
  | { kind: 'chromium'; url: string }
  | { kind: 'firefox' | 'safari' | 'unsupported' };

export async function readAccountShortcuts(commands?: CommandsApi): Promise<AccountShortcut[]> {
  let reported: readonly BrowserCommand[] | undefined;
  try {
    reported = await commands?.getAll?.();
  } catch {
    // A failed read leaves bindings unknown.
  }
  return [1, 2, 3, 4].map((position) => {
    const shortcut = reported?.find(({ name }) => name === `switch-${position}`)?.shortcut;
    return { position, key: typeof shortcut === 'string' ? shortcut : undefined };
  });
}

export function shortcutSettings(browserName: string, userAgent: string, os?: string): ShortcutSettings {
  if (os === 'ios' || os === 'android' || /\bAndroid\b/.test(userAgent)) return { kind: 'unsupported' };
  const store = detectStore(browserName, userAgent);
  if (store === 'chrome' || store === 'edge') return { kind: 'chromium', url: `${store}://extensions/shortcuts` };
  if (store === 'firefox') return { kind: 'firefox' };
  if (browserName === 'safari' && os === 'mac') {
    const majorVersion = Number(userAgent.match(/\bVersion\/(\d+)/)?.[1]);
    if (majorVersion >= 26) return { kind: 'safari' };
  }
  return { kind: 'unsupported' };
}

export async function openShortcutSettings(settings: ShortcutSettings, extension?: ShortcutBrowser): Promise<boolean> {
  try {
    if (settings.kind === 'chromium' && extension?.tabs?.create) {
      await extension.tabs.create({ url: settings.url });
      return true;
    }
    if (settings.kind === 'firefox' && extension?.commands?.openShortcutSettings) {
      await extension.commands.openShortcutSettings();
      return true;
    }
  } catch {
    // The card shows the manual directions if opening the editor fails.
  }
  return false;
}
