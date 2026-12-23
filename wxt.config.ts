import { defineConfig } from 'wxt';
import { permissionHosts } from './src/lib/services';
import { SIGNUP_HOST } from './src/lib/signup';
// @ts-expect-error plain ESM script shared with CI, no type declarations
import { chromeLocales, generate as generateI18n } from './scripts/i18n.mjs';

// Strings come from i18n/<tag>/app.json through the _locales folders added below.
const switchCommand = (n: number) => ({
  suggested_key: { default: `Alt+${n}` },
  description: `__MSG_switchCommand${n}__`,
});

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  srcDir: 'src',
  // Safari overlay resources need MV3 host-scoped web_accessible_resources.
  manifestVersion: 3,
  modules: ['@wxt-dev/module-svelte'],
  hooks: {
    // Every build (dev, build, zip, safari-build.sh, release.yml) refreshes the Safari container app
    // strings and ships one _locales/<lang>/messages.json per language from the same table.
    'build:before': () => generateI18n(),
    'build:publicAssets': (_wxt, files) => {
      files.push(...chromeLocales());
    },
  },
  // The Firefox sources zip goes to AMO reviewers. Leave out design files, store art
  // and the Safari app: none of them are part of the Firefox build.
  zip: {
    excludeSources: ['design/**', 'branding/**', 'docs/store/**', 'docs/screenshots/**', 'safari/**'],
  },
  manifest: ({ browser }) => {
    const firefox = browser === 'firefox';
    return {
      name: browser === 'safari' ? '__MSG_extNameSafari__' : '__MSG_extName__',
      short_name: 'Uzero',
      default_locale: 'en',
      // App Store Connect rejects a Safari manifest description over 112 characters (scripts/i18n.mjs checks it).
      description: browser === 'safari' ? '__MSG_extDescriptionSafari__' : '__MSG_extDescription__',
      homepage_url: 'https://uzero.app',
      // Never runs in private windows, so it never sees or changes their Google sessions.
      incognito: 'not_allowed',
      permissions: [
        'storage',
        'declarativeNetRequestWithHostAccess',
        'alarms',
        // Firefox: DNR can't match our moz-extension:// initiator, so Origin is set via webRequest.
        ...(firefox ? ['webRequest', 'webRequestBlocking'] : []),
        ...(browser === 'safari' ? ['scripting', 'tabs'] : []),
      ],
      ...(browser === 'safari' && {
        web_accessible_resources: [{
          resources: ['reorder.html', 'chunks/*', 'assets/*', 'icon/32.png'],
          matches: ['https://accounts.google.com/*'],
        }],
      }),
      // Exactly the hosts Uzero routes or reads, https only (see permissionHosts in services.ts).
      host_permissions: permissionHosts().map((h) => `https://${h}/*`),
      ...(browser !== 'safari' && { optional_host_permissions: [SIGNUP_HOST] }),
      // Chrome allows at most 4 suggested shortcuts.
      commands: {
        'switch-1': switchCommand(1),
        'switch-2': switchCommand(2),
        'switch-3': switchCommand(3),
        'switch-4': switchCommand(4),
      },
      ...(firefox && {
        browser_specific_settings: {
          gecko: {
            id: 'uzero@anvilnine',
            // data_collection_permissions needs Firefox 140+.
            strict_min_version: '140.0',
            data_collection_permissions: { required: ['none'], optional: ['personallyIdentifyingInfo'] },
          },
          // Firefox for Android only supports data_collection_permissions from 142.
          gecko_android: { strict_min_version: '142.0' },
        },
      }),
    };
  },
});
