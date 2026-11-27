import { mount } from 'svelte';
import '../../ui/tokens.css';
import { initI18n, watchLanguage } from '../../lib/i18n';
import App from './App.svelte';

if (import.meta.env.BROWSER === 'safari') {
  // Safari measures popovers before assigning a viewport. iPhone uses a full-width sheet.
  document.documentElement.classList.add(screen.width >= 600 ? 'safari-popover' : 'safari-sheet');
}

// Strings load before the first paint, so a page never flashes English.
await initI18n();
watchLanguage();

export default mount(App, { target: document.getElementById('app')! });
