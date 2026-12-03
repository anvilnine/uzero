import { mount } from 'svelte';
import '../../ui/tokens.css';
import { initI18n, watchLanguage } from '../../lib/i18n';
import App from '../reorder/App.svelte';

// Same reorder steps as reorder.html, laid out for a narrow panel next to Google's sign-in page.
await initI18n();
watchLanguage();

export default mount(App, { target: document.getElementById('app')!, props: { panel: true } });
