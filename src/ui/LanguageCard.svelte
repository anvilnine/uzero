<script lang="ts">
  // Language choice, the AI translation notice and the mistranslation report link.
  import { onMount } from 'svelte';
  import { AUTO, LOCALES, currentLanguage, languageItem, resolveLanguage, saveLanguage, t } from '../lib/i18n';
  import { browserLanguages } from '../lib/i18nCore';
  import { mistranslationLink } from '../lib/feedback';

  let { where }: { where: string } = $props();

  let pref = $state(AUTO);
  const lang = currentLanguage();
  const browserTag = resolveLanguage(AUTO, browserLanguages());
  const browserName = LOCALES.find((l) => l.tag === browserTag)?.name ?? 'English';
  const BROWSER_NAMES: Record<string, string> = { chrome: 'Chrome', firefox: 'Firefox', edge: 'Edge', safari: 'Safari' };

  const reportUrl = $derived(mistranslationLink({
    language: lang,
    where,
    version: typeof browser !== 'undefined' ? browser.runtime?.getManifest?.().version : undefined,
    browser: BROWSER_NAMES[import.meta.env.BROWSER] ?? import.meta.env.BROWSER,
  }));

  onMount(() => {
    if (typeof browser !== 'undefined' && browser.runtime?.id) void languageItem().getValue().then((v) => (pref = v ?? AUTO), () => {});
  });

  async function pick(value: string) {
    pref = value;
    await saveLanguage(value);
    // Every open Uzero page reloads in the new language (watchLanguage), this one included.
    location.reload();
  }
</script>

<section class="card" aria-labelledby="h-language">
  <div class="card-head">
    <h2 id="h-language">{t('language.heading')}</h2>
  </div>
  <div class="pad">
    <label class="lang">
      <span class="sr-only">{t('language.label')}</span>
      <select class="field" value={pref} onchange={(e) => void pick((e.currentTarget as HTMLSelectElement).value)}>
        <option value={AUTO}>{t('language.auto', { language: browserName })}</option>
        {#each LOCALES as l (l.tag)}
          <option value={l.tag} lang={l.tag}>{l.name}</option>
        {/each}
      </select>
    </label>
    <p class="notice">{t('language.aiNotice')}</p>
    <p class="report">
      <a href={reportUrl} target="_blank" rel="noreferrer">{t('language.report')}</a>
      <span class="hint">{t('language.reportHint')}</span>
    </p>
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
    padding: 16px 24px 4px;
  }
  h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 400;
    line-height: 28px;
  }
  .pad {
    padding: 8px 24px 16px;
  }
  .lang {
    display: block;
    max-width: 320px;
  }
  .notice {
    margin: 12px 0 4px;
    max-width: 62ch;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 18px;
  }
  .report {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
  }
  .report a {
    color: var(--primary);
    font-weight: 500;
  }
  .hint {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
  }
</style>
