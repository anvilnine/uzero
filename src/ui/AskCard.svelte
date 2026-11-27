<script lang="ts">
  import { onMount } from 'svelte';
  import {
    FEEDBACK_URL,
    REVIEW_URLS,
    SITE_URL,
    detectStore,
    dismiss,
    loadAsk,
    rate,
    reviewLabel,
    route,
    saveAsk,
    shareLinks,
    shouldAsk,
    type AskState,
  } from '../lib/ask';
  import { formLink, pageContext } from '../lib/feedback';
  import Stars from './Stars.svelte';
  import { t } from '../lib/i18n';
  import { EMPTY_STATS, loadStats, shareText } from '../lib/stats';

  /** Shown on the reorder "done" screen when Google's order matches. */
  let ask = $state<AskState | null>(null);
  let asking = $state(false);
  let rating = $state(0);
  let copied = $state(false);

  const store = detectStore(import.meta.env.BROWSER, typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const reviewUrl = store ? REVIEW_URLS[store] : '';
  const feedbackUrl = formLink(FEEDBACK_URL, pageContext('reorder-done'));
  let text = $state(shareText(EMPTY_STATS));
  const shares = $derived(shareLinks(SITE_URL, text));
  const path = $derived(rating ? route(rating) : null);

  onMount(async () => {
    text = shareText(await loadStats());
    ask = await loadAsk();
    asking = shouldAsk(ask, Date.now());
  });

  async function pick(n: number) {
    if (!ask) return;
    rating = n;
    ask = rate(ask, n);
    await saveAsk(ask);
  }

  async function notNow() {
    if (!ask) return;
    ask = dismiss(ask, Date.now());
    asking = false;
    await saveAsk(ask);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${text} ${SITE_URL}`);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      // Clipboard blocked: the share buttons still work.
    }
  }
</script>

{#snippet shareRow()}
  <div class="share" role="group" aria-label={t('ask.shareGroup')}>
    {#each shares as s (s.id)}
      <a class="btn btn-outlined small" href={s.href} target="_blank" rel="noreferrer">{s.label}</a>
    {/each}
    <button type="button" class="btn btn-outlined small" onclick={copyLink}>{copied ? t('ask.copied') : t('ask.copyLink')}</button>
  </div>
{/snippet}

{#if asking && !rating}
  <section class="ask" aria-labelledby="ask-title">
    <h2 id="ask-title">{t('ask.question')}</h2>
    <div class="center"><Stars onpick={pick} /></div>
    <button type="button" class="btn btn-text small" onclick={notNow}>{t('ask.notNow')}</button>
  </section>
{:else if path === 'review'}
  <section class="ask" aria-live="polite">
    <h2>{t('ask.glad')}</h2>
    {#if reviewUrl && store}
      <div class="row">
        <a class="btn btn-filled" href={reviewUrl} target="_blank" rel="noreferrer">{reviewLabel(store)}</a>
      </div>
    {/if}
    <p>{t('ask.shareInvite')}</p>
    {@render shareRow()}
    {#if feedbackUrl}
      <a class="quiet" href={feedbackUrl} target="_blank" rel="noreferrer">{t('ask.feedbackInstead')}</a>
    {/if}
  </section>
{:else if path === 'feedback'}
  <section class="ask" aria-live="polite">
    <h2>{t('ask.sorry')}</h2>
    <div class="row">
      <a class="btn btn-filled" href={feedbackUrl || 'https://uzero.app/support/'} target="_blank" rel="noreferrer">{t('ask.sendFeedback')}</a>
    </div>
  </section>
{:else if ask && ask.rating && ask.rating >= 4}
  <!-- Already rated happy on an earlier reorder: share only, no question. -->
  <section class="ask plain">
    <p>{t('ask.shareInvite')}</p>
    {@render shareRow()}
  </section>
{/if}

<style>
  .ask {
    margin: 0 0 24px;
    padding: 16px;
    border: 1px solid var(--outline-variant);
    border-radius: var(--r-md);
    text-align: center;
  }
  .ask.plain {
    border: 0;
    padding: 0;
  }
  h2 {
    margin: 0 0 8px;
    font-size: var(--t-lg);
    font-weight: 500;
    line-height: 24px;
    text-align: center;
  }
  p {
    margin: 0 0 12px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 20px;
    text-wrap: pretty;
  }
  .center {
    display: flex;
    justify-content: center;
    margin: 0 0 4px;
  }
  .row {
    display: flex;
    justify-content: center;
    margin: 0 0 12px;
  }
  .share {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    margin: 0 0 12px;
  }
  .small {
    min-height: 32px;
    padding: 0 12px;
    font-size: var(--t-sm);
  }
  .quiet {
    font-size: var(--t-sm);
    color: var(--on-surface-variant);
  }
</style>
