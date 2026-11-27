import { mount } from 'svelte';
import '../../ui/tokens.css';
import { initI18n, watchLanguage } from '../../lib/i18n';
import App from './App.svelte';

// Strings load before the first paint, so a page never flashes English.
await initI18n();
watchLanguage();

export default mount(App, { target: document.getElementById('app')! });
