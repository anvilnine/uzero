import { mount } from 'svelte';
import '../../ui/tokens.css';
import App from './App.svelte';

if (import.meta.env.BROWSER === 'safari') {
  // Safari measures popovers before assigning a viewport. iPhone uses a full-width sheet.
  document.documentElement.classList.add(screen.width >= 600 ? 'safari-popover' : 'safari-sheet');
}

export default mount(App, { target: document.getElementById('app')! });
