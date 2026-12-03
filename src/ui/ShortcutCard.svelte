<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n';
  import {
    openShortcutSettings, readAccountShortcuts, shortcutSettings, type AccountShortcut, type ShortcutBrowser,
  } from './shortcuts';

  const extension: (ShortcutBrowser & Pick<typeof browser, 'runtime' | 'tabs'>) | undefined =
    typeof browser === 'undefined' ? undefined : browser;
  let platform = $state<string>();
  const settings = $derived(shortcutSettings(import.meta.env.BROWSER, navigator.userAgent, platform));
  const canOpen = $derived(
    (settings.kind === 'chromium' && typeof extension?.tabs?.create === 'function')
    || (settings.kind === 'firefox' && typeof extension?.commands?.openShortcutSettings === 'function'),
  );
  let bindings = $state<AccountShortcut[]>([]);
  let opening = $state(false);
  let openFailed = $state(false);
  let readId = 0;

  onMount(() => {
    void refreshBindings();
    void extension?.runtime?.getPlatformInfo?.().then(({ os }) => (platform = os), () => {});

    const tabs = extension?.tabs;
    if (!tabs?.onActivated) return;
    let tabId: number | undefined;
    void tabs.getCurrent?.().then((tab) => (tabId = tab?.id), () => {});
    function onActivated({ tabId: activeTabId }: { tabId: number }) {
      if (activeTabId === tabId) void refreshBindings();
    }
    tabs.onActivated.addListener(onActivated);
    return () => tabs.onActivated.removeListener(onActivated);
  });

  async function refreshBindings() {
    const id = ++readId;
    const current = await readAccountShortcuts(extension?.commands);
    if (id === readId) bindings = current;
  }

  function refreshWhenVisible() {
    if (document.visibilityState === 'visible') void refreshBindings();
  }

  async function manageShortcuts() {
    opening = true;
    openFailed = false;
    openFailed = !(await openShortcutSettings(settings, extension));
    opening = false;
  }
</script>

<svelte:window onfocus={refreshWhenVisible} />
<svelte:document onvisibilitychange={refreshWhenVisible} />

<section class="card" aria-labelledby="h-shortcuts">
  <div class="card-head">
    <h2 id="h-shortcuts">{t('shortcuts.heading')}</h2>
  </div>
  <dl>
    {#each bindings as { position, key } (position)}
      <div class="binding">
        <dt>{t('manifest.switchCommand', { n: position })}</dt>
        <dd>
          {#if key}
            <kbd dir="ltr">{key}</kbd>
          {:else}
            {t(key === '' ? 'shortcuts.unassigned' : 'shortcuts.unknown')}
          {/if}
        </dd>
      </div>
    {/each}
  </dl>
  <div class="pad">
    {#if bindings.some(({ key }) => key === '')}
      <p>{t('shortcuts.warning')}</p>
    {/if}
    {#if canOpen}
      <button type="button" class="btn btn-outlined" onclick={manageShortcuts} disabled={opening}>
        {t('shortcuts.manage')}
      </button>
    {/if}
    <div aria-live="polite">
      {#if openFailed}
        <p>{t('shortcuts.openFailed')}</p>
      {/if}
      {#if settings.kind === 'safari'}
        <p>{t('shortcuts.safariSettings')}</p>
      {:else if settings.kind === 'unsupported'}
        <p>{t('shortcuts.unsupported')}</p>
      {:else if !canOpen || openFailed}
        {#if settings.kind === 'chromium'}
          <p>{t('shortcuts.chromiumSettings', { url: settings.url })}</p>
        {:else}
          <p>{t('shortcuts.firefoxSettings')}</p>
        {/if}
      {/if}
    </div>
  </div>
</section>

<style>
  .card {
    margin-bottom: 16px;
    border-radius: var(--r-xl);
    background: var(--surface-container);
    padding: 8px 0;
  }
  .card-head {
    padding: 16px 24px 12px;
  }
  h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 400;
    line-height: 28px;
  }
  dl {
    margin: 0;
  }
  .binding {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 6px 16px;
    padding: 10px 24px;
    border-top: 1px solid var(--outline-variant);
  }
  dd {
    margin: 0;
    color: var(--on-surface-variant);
  }
  kbd {
    padding: 2px 6px;
    border: 1px solid var(--outline-variant);
    border-radius: 4px;
    color: var(--on-surface);
  }
  .pad {
    padding: 8px 24px 16px;
  }
  p {
    margin: 0;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 20px;
    overflow-wrap: anywhere;
  }
  p + .btn,
  .btn + div > p,
  p + p {
    margin-top: 8px;
  }
  @media (max-width: 680px) {
    .card-head,
    .binding,
    .pad {
      padding-inline: 16px;
    }
  }
</style>
