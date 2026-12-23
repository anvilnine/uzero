import { mount } from 'svelte';
import '../../ui/tokens.css';
import { initI18n, t, watchLanguage } from '../../lib/i18n';
import App from './App.svelte';

// A public iframe must pass tab/parent authorization before mounting or subscribing to state.
async function start() {
  const embedded = window.top !== window;
  const guide = new URLSearchParams(location.search).get('guide');
  if (embedded) {
    if (import.meta.env.BROWSER !== 'safari' || guide !== 'overlay') return;
    try {
      const res = await browser.runtime.sendMessage({ type: 'safariGuideAuthorize' });
      if (res?.ok !== true || res.data?.authorized !== true) return;
    } catch { return; }
  }
  await initI18n();
  watchLanguage();
  // index.html holds the English title; the tab (and Safari's guide window) shows it in the user's language.
  document.title = t('reorder.pageTitle');
  mount(App, { target: document.getElementById('app')!, props: { panel: guide === 'window' || embedded, embedded, guideWindow: guide === 'window' } });
}
void start();
