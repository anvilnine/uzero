import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { overlayLifecycle } from '@/lib/safariOverlay';

// Dynamically injected by the background only into the verified current normal wizard tab.
// No page fields, credentials, account state or page-world messages are read here.
// Strings: the background sends the frame title (safariGuideTitle). Importing lib/i18n here would
// bundle every language into this script.
export default defineContentScript({
  matches: ['https://accounts.google.com/*'],
  include: ['safari'],
  registration: 'runtime',
  noScriptStartedPostMessage: true,
  runAt: 'document_idle',
  main(ctx) {
    if (window.top !== window || location.origin !== 'https://accounts.google.com') return;
    const scope = globalThis as typeof globalThis & { __uzeroGuide?: { check(): Promise<void> } };
    if (scope.__uzeroGuide) { void scope.__uzeroGuide.check(); return; }
    let frame: HTMLIFrameElement | undefined;
    let title: string | undefined;
    const lifecycle = overlayLifecycle(
      async () => {
        const res = await browser.runtime.sendMessage({ type: 'safariGuideAuthorize' });
        return res?.ok === true && res.data?.authorized === true;
      },
      () => {
        frame = document.createElement('iframe');
        frame.src = browser.runtime.getURL('/reorder.html') + '?guide=overlay';
        // Until the background sends the translated title, name the frame after the product.
        frame.title = title || 'Uzero';
        frame.allow = 'clipboard-write';
        frame.style.cssText = 'position:fixed;right:12px;bottom:12px;width:min(340px,calc(100vw - 24px));height:min(560px,45vh);border:1px solid #747775;border-radius:12px;z-index:2147483647;box-shadow:0 4px 20px #0003;background:#fff;color-scheme:light dark;';
        document.documentElement.append(frame);
      },
      () => { frame?.remove(); frame = undefined; },
    );
    scope.__uzeroGuide = lifecycle;
    const timer = setInterval(() => void lifecycle.check(), 1000);
    const stop = () => {
      lifecycle.stop(); clearInterval(timer); delete scope.__uzeroGuide;
      browser.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('pagehide', stop);
    };
    const onMessage = (msg: unknown, sender: { id?: string; url?: string }) => {
      // Only extension-origin/background messages can tear down or label this presentation.
      if (sender.id !== browser.runtime.id || (sender.url && !sender.url.startsWith(browser.runtime.getURL('/')))) return;
      const m = msg as { type?: unknown; title?: unknown } | null;
      if (m?.type === 'safariGuideRemove') stop();
      else if (m?.type === 'safariGuideTitle' && typeof m.title === 'string' && m.title) {
        title = m.title;
        if (frame) frame.title = title;
      }
    };
    browser.runtime.onMessage.addListener(onMessage);
    window.addEventListener('pagehide', stop, { once: true });
    ctx.onInvalidated(stop);
    void lifecycle.check();
  },
});
