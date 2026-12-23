<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { getApi, type Api } from '../../lib/api';
  import { formatNumber, t } from '../../lib/i18n';
  import { addToQueue, inProgress, reorderQueue, restoreToQueue, WIZARD_TTL_MS } from '../../lib/wizard';
  import type { AppState, Request, WizardState } from '../../lib/types';
  import AskCard from '../../ui/AskCard.svelte';
  import Avatar from '../../ui/Avatar.svelte';
  import Icon from '../../ui/Icon.svelte';
  import SiteLinks from '../../ui/SiteLinks.svelte';
  import { lineup, move, toneOf, type Row } from '../../ui/model';
  import { closePanel, closeView, errorText } from '../../ui/nav';

  /** Narrow layout for the browser's side panel, next to Google's sign-in page. */
  let { panel = false, embedded = false, guideWindow = false }: { panel?: boolean; embedded?: boolean; guideWindow?: boolean } = $props();
  const safari = import.meta.env.BROWSER === 'safari';

  let api: Api | null = null;
  let app = $state<AppState | null>(null);
  let loadError = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let pending = $state<Request['type'] | null>(null);
  /** The user cancelled a reorder that had already signed accounts out. */
  let cancelled = $state(false);
  /** Sign-out has taken a while: offer to go on without it. */
  let slowSignOut = $state(false);
  let heading = $state<HTMLElement | null>(null);
  let copied = $state<string | null>(null);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;
  /** Short note for screen readers after a list edit (remove, add back). */
  let announce = $state('');
  /** "Add an account" form, before starting. */
  let adding = $state(false);
  let draft = $state('');
  let addError = $state<string | null>(null);
  let addInput = $state<HTMLInputElement | null>(null);

  const w = $derived(app?.wizard ?? null);
  const rowsByEmail = $derived(new Map((app ? lineup(app) : []).map((r) => [r.email, r])));
  const queueRows = $derived<Row[]>(
    (w?.queue ?? []).map(
      (email, i) =>
        rowsByEmail.get(email) ?? {
          email,
          slot: i + 1,
          account: null,
          meta: {},
          name: email.split('@')[0] ?? email,
          inactive: true,
        },
    ),
  );
  // Before starting: everyone Google lists (signed in or out), and the ones taken off this reorder.
  const everyone = $derived(app ? reorderQueue(app.prefs.order, app.accounts) : []);
  const removedRows = $derived<Row[]>(
    w?.phase === 'confirm'
      ? everyone.filter((e) => !w.queue.includes(e)).flatMap((e) => rowsByEmail.get(e) ?? [])
      : [],
  );
  const currentRow = $derived(w ? queueRows[w.current] : undefined);
  const live = $derived(w?.phase === 'signing-out' || w?.phase === 'signing-in');
  const signingOut = $derived(w?.phase === 'signing-out');

  // Google's order now: signed-in accounts by index.
  const googleNow = $derived(
    (app?.accounts ?? []).filter((a) => !a.signedOut && a.index >= 0).sort((a, b) => a.index - b.index),
  );
  // Accounts that were signed back in (not skipped), in your order. Only these can match Google's.
  const targets = $derived(w ? w.queue.filter((e) => w.completed.includes(e)) : []);
  const firstOff = $derived(targets.findIndex((e, i) => googleNow[i]?.email !== e));
  const matches = $derived(targets.length > 0 && firstOff < 0);

  onMount(() => {
    if (panel) document.body.classList.add('panel');
    let unsub = () => {};
    (async () => {
      try {
        api = await getApi();
        unsub = api.subscribe((s) => (app = s));
        app = await api.send({ type: 'getState' });
      } catch (e) {
        loadError = errorText(e);
      }
    })();
    return () => unsub();
  });

  // While Google is changing under us, nudge the background to look again.
  $effect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      api?.send({ type: 'refresh' }).catch(() => {});
    }, 3000);
    return () => clearInterval(timer);
  });

  // Chrome sync can keep its own account signed in, so sign-out never finishes. After a while, offer a way on.
  $effect(() => {
    slowSignOut = false;
    if (!signingOut) return;
    const timer = setTimeout(() => (slowSignOut = true), 15_000);
    return () => clearTimeout(timer);
  });

  // Move focus to the new step's heading so screen readers hear it.
  let lastKey = '';
  $effect(() => {
    const key = `${w?.phase}:${w?.current}:${cancelled}`;
    if (key !== lastKey && heading) {
      if (lastKey) heading.focus();
      lastKey = key;
    }
  });

  async function act<
    T extends 'wizardBegin' | 'wizardSkip' | 'wizardRetry' | 'wizardContinue' | 'wizardReopen' | 'wizardCancel',
  >(type: T) {
    if (!api || !app) return;
    const began = inProgress(app.wizard);
    pending = type;
    actionError = null;
    try {
      const next = (await api.send({ type } as Extract<Request, { type: T }>)) as WizardState | null;
      app = { ...app, wizard: next };
      if (type === 'wizardCancel') cancelled = began;
    } catch (e) {
      actionError = errorText(e);
    } finally {
      pending = null;
    }
  }

  const close = () => {
    // Embedded close is a wizard cancellation. Never close the user's Google tab via window.close().
    if (embedded) void act('wizardCancel');
    else if (guideWindow) closeView();
    else if (panel) closePanel();
    else closeView();
  };

  // Nothing was signed out yet: drop the reorder and put the panel away (a tab shows neutral copy).
  function notNow() {
    void act('wizardCancel');
    if (panel && !embedded) close();
  }

  async function goToGoogleTab() {
    if (!api) return;
    pending = 'wizardFocusTab';
    actionError = null;
    try {
      await api.send({ type: 'wizardFocusTab' });
    } catch (e) {
      actionError = errorText(e);
    } finally {
      pending = null;
    }
  }

  // Older saved states have no kind; they could only come from a wrong account.
  const errorKind = $derived(w?.errorKind ?? 'wrong-account');
  // The wizard stores no text, only `errorKind` (and, for a wrong account, that account's email in
  // `error`), so the message is worded here in the user's language.
  const errorCopy = $derived.by(() => {
    const email = currentRow?.email ?? '';
    const step = (w?.current ?? 0) + 1;
    // Where Google lists the expected account now (the wizard keeps Google's list in `completed`).
    const position = (w?.completed.indexOf(email) ?? -1) + 1;
    // Only an email Google actually lists counts; older saved states hold an English sentence here.
    const other = w?.error && w.completed.includes(w.error) ? w.error : null;
    const unknown = t('reorder.wrongAccountDetailUnknown', { step, email });
    switch (errorKind) {
      case 'tab-closed':
        return {
          heading: t('reorder.tabClosedHeading'),
          detail: t('reorder.tabClosedDetail', { step }),
          lede: t('reorder.tabClosedLede'),
          retry: t('reorder.tabClosedRetry'),
          tone: 'info',
        };
      case 'expired': {
        const count = Math.round(WIZARD_TTL_MS / 60_000);
        return {
          heading: t('reorder.expiredHeading'),
          detail: !safari && app?.prefs.pinEnabled
            ? t('reorder.expiredDetailPin', { count })
            : t('reorder.expiredDetail', { count }),
          lede: t('reorder.expiredLede'),
          retry: t('reorder.expiredRetry'),
          tone: 'info',
        };
      }
      case 'out-of-order':
        return {
          heading: t('reorder.outOfOrderHeading'),
          detail: position > 0 ? t('reorder.outOfOrderDetail', { email, position, step }) : unknown,
          lede: t('reorder.outOfOrderLede'),
          retry: t('reorder.errorRetry'),
          tone: 'warn',
        };
      default:
        return {
          heading: t('reorder.wrongAccountHeading'),
          detail: other ? t('reorder.wrongAccountDetail', { other, email, step }) : unknown,
          lede: t('reorder.wrongAccountLede'),
          retry: t('reorder.errorRetry'),
          tone: 'warn',
        };
    }
  });

  async function startFresh() {
    if (!api || !app) return;
    const queue = reorderQueue(app.prefs.order, app.accounts);
    pending = 'wizardOpen';
    try {
      const next = await api.send(panel ? { type: 'wizardOpen', queue, panel } : { type: 'wizardOpen', queue });
      app = { ...app, wizard: next };
      cancelled = false;
    } catch (e) {
      actionError = errorText(e);
    } finally {
      pending = null;
    }
  }

  /** Save an edit to the list before starting, then put focus on `focusSel` so keyboard users keep their place. */
  async function editQueue(queue: string[], note: string, focusSel: string) {
    if (!api || !app) return;
    pending = 'wizardQueue';
    actionError = null;
    try {
      const next = await api.send({ type: 'wizardQueue', queue });
      app = { ...app, wizard: next };
      announce = note;
    } catch (e) {
      actionError = errorText(e);
    } finally {
      pending = null;
    }
    await tick();
    (document.querySelector(focusSel) as HTMLElement | null)?.focus();
  }

  function removeFromQueue(email: string) {
    if (!w) return;
    void editQueue(w.queue.filter((e) => e !== email), t('reorder.announceRemoved', { email }), `[data-restore="${CSS.escape(email)}"]`);
  }

  async function openAdd() {
    adding = true;
    addError = null;
    await tick();
    addInput?.focus();
  }

  function closeAdd() {
    adding = false;
    draft = '';
    addError = null;
    void tick().then(() => (document.querySelector('[data-open-add]') as HTMLElement | null)?.focus());
  }

  async function addEmail(e: SubmitEvent) {
    e.preventDefault();
    if (!w) return;
    const res = addToQueue(w.queue, draft, everyone);
    if (!res.ok) {
      addError = res.reason === 'duplicate' ? t('reorder.addDuplicate') : t('reorder.addInvalid');
      addInput?.focus();
      return;
    }
    addError = null;
    draft = '';
    const note = res.restored
      ? t('reorder.announceAddedBack', { email: res.email })
      : t('reorder.announceAdded', { email: res.email });
    await editQueue(res.queue, note, '#add-email');
  }

  /** Move a typed-in account up or down the list, keeping focus on the same button. */
  function shift(email: string, by: -1 | 1) {
    if (!w) return;
    const from = w.queue.indexOf(email);
    const to = from + by;
    if (from < 0 || to < 0 || to >= w.queue.length) return;
    const dir = by < 0 ? 'up' : 'down';
    void editQueue(
      move(w.queue, from, to),
      t('reorder.announceMoved', { email, position: to + 1 }),
      `[data-move-${dir}="${CSS.escape(email)}"]`,
    );
  }

  function addBack(email: string) {
    if (!w) return;
    void editQueue(restoreToQueue(w.queue, everyone, email), t('reorder.announceAddedBack', { email }), `[data-remove="${CSS.escape(email)}"]`);
  }

  // Password managers often fill a different email on Google's page; pasting the right one is quickest.
  async function copyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email);
      copied = email;
      clearTimeout(copiedTimer);
      copiedTimer = setTimeout(() => (copied = null), 2000);
    } catch {
      actionError = t('reorder.copyFailed');
    }
  }

  /** One row per step, for the step list: sign out, then each account. */
  const steps = $derived.by(() => {
    if (!w || w.phase === 'confirm' || w.phase === 'done') return [];
    const out: { key: string; label: string; state: 'done' | 'now' | 'todo' | 'skipped' }[] = [
      { key: 'out', label: t('reorder.stepSignOut'), state: w.phase === 'signing-out' ? 'now' : 'done' },
    ];
    queueRows.forEach((r, i) => {
      let state: 'done' | 'now' | 'todo' | 'skipped' = 'todo';
      if (w.phase !== 'signing-out') {
        if (i === w.current) state = 'now';
        else if (i < w.current) state = w.completed.includes(r.email) ? 'done' : 'skipped';
      }
      out.push({ key: r.email, label: r.email, state });
    });
    return out;
  });

  async function turnOnPin() {
    if (!api || !app) return;
    pending = 'savePrefs';
    actionError = null;
    try {
      await api.send({ type: 'savePrefs', patch: { pinEnabled: true } });
    } catch (e) {
      actionError = errorText(e);
    } finally {
      pending = null;
    }
  }

  // One step to sign out, one per account, then done.
  const progress = $derived.by(() => {
    if (!w) return 0;
    const total = w.queue.length + 1;
    if (w.phase === 'confirm') return 0;
    if (w.phase === 'signing-out') return 0.5 / total;
    if (w.phase === 'done') return 1;
    return (1 + w.current) / total;
  });

  // Announced without moving focus (step changes move focus to the heading instead).
  const liveStatus = $derived.by(() => {
    if (copied) return t('reorder.copiedStatus', { email: copied });
    if (announce && w?.phase === 'confirm') return announce;
    if (signingOut && slowSignOut) return t('reorder.slowSignOutStatus');
    return '';
  });

  const prep = [
    t('reorder.prepSignOut'),
    t('reorder.prepCodes'),
    t('reorder.prepPasswordManager'),
    ...(safari ? [] : [t('reorder.prepChromeSync')]),
  ];

  // The email sits in bold inside a translated sentence: split the sentence around a marker
  // instead of building it from pieces or using {@html} (queue emails can be typed by the user).
  const MARK = '\u0000';
  function aroundEmail(text: string): [string, string] {
    const at = text.indexOf(MARK);
    return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + MARK.length)];
  }
  const checkEmail = aroundEmail(t('reorder.howtoCheckEmail', { email: MARK }));
</script>

{#snippet chip(r: Row)}
  <div class="chip">
    <Avatar name={r.name} email={r.email} photo={r.account?.photo} tone={toneOf(r)} size={20} />
    <span>{r.email}</span>
  </div>
{/snippet}

<div class="page" class:panel>
  {#if embedded}<p class="embedded-label">{t('reorder.embeddedLabel')}</p>{/if}
  <main class="card">
    {#if w && w.phase !== 'confirm'}
      <div
        class="progress"
        role="progressbar"
        aria-label={t('reorder.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      >
        <span style:transform="scaleX({progress})"></span>
      </div>
    {/if}

    <img class="logo" src="/icon/32.png" alt="" width="32" height="32" />

    {#if loadError}
      <h1>{t('reorder.loadErrorHeading')}</h1>
      <p class="lede">{loadError}</p>
      <div class="actions">
        <span></span>
        <button type="button" class="btn btn-filled" onclick={() => location.reload()}>{t('reorder.loadRetry')}</button>
      </div>
    {:else if !app}
      <p class="lede" aria-busy="true">{t('reorder.loading')}</p>
    {:else if !w}
      <h1 tabindex="-1" bind:this={heading}>
        {cancelled ? t('reorder.cancelledHeading') : t('reorder.idleHeading')}
      </h1>
      <p class="lede">
        {cancelled ? t('reorder.cancelledLede') : t('reorder.idleLede')}
      </p>
      <div class="actions">
        <button type="button" class="btn btn-text" onclick={close}>{t('reorder.close')}</button>
        <button type="button" class="btn btn-filled" onclick={startFresh} disabled={!!pending}>
          {t('reorder.startWithMyOrder')}
        </button>
      </div>
    {:else if w.phase === 'confirm'}
      <h1 tabindex="-1" bind:this={heading}>{t('reorder.confirmHeading')}</h1>
      <p class="lede">{t('reorder.confirmLede')}</p>
      {#if queueRows.length > 0}
        <ol class="order" aria-label={t('reorder.queueLabel')}>
          {#each queueRows as r, i (r.email)}
            <li>
              <span class="n">{formatNumber(i + 1)}</span>
              <Avatar name={r.name} email={r.email} photo={r.account?.photo} tone={toneOf(r)} size={24} />
              {#if w.added?.includes(r.email)}
                <span class="who">
                  <span class="who-name wrap">{r.email.split('@')[0]}<wbr />@{r.email.split('@').slice(1).join('@')}</span>
                  <span class="who-note">{t('reorder.newNote')}</span>
                </span>
                <span class="moves">
                  <button
                    type="button"
                    class="icon-btn"
                    data-move-up={r.email}
                    aria-label={t('reorder.moveUpLabel', { email: r.email })}
                    onclick={() => shift(r.email, -1)}
                    disabled={!!pending || i === 0}
                  >
                    <Icon name="up" size={18} />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    data-move-down={r.email}
                    aria-label={t('reorder.moveDownLabel', { email: r.email })}
                    onclick={() => shift(r.email, 1)}
                    disabled={!!pending || i === queueRows.length - 1}
                  >
                    <Icon name="down" size={18} />
                  </button>
                </span>
              {:else}
                <span class="who">
                  <span class="who-name">{r.meta.label ?? r.name}</span>
                  <span class="who-email">{r.email}</span>
                  {#if r.account?.signedOut}
                    <span class="who-note">{t('reorder.signedOutNote')}</span>
                  {/if}
                </span>
              {/if}
              <button
                type="button"
                class="btn btn-text row-btn"
                data-remove={r.email}
                aria-label={t('reorder.removeLabel', { email: r.email })}
                onclick={() => removeFromQueue(r.email)}
                disabled={!!pending}
              >
                {t('reorder.remove')}
              </button>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="empty">{t('reorder.empty')}</p>
      {/if}
      {#if adding}
        <form class="add" onsubmit={addEmail} novalidate>
          <label for="add-email">{t('reorder.emailLabel')}</label>
          <div class="add-row">
            <input
              id="add-email"
              class="field"
              type="email"
              autocomplete="off"
              spellcheck="false"
              placeholder={t('reorder.emailPlaceholder')}
              bind:value={draft}
              bind:this={addInput}
              aria-invalid={addError ? 'true' : undefined}
              aria-describedby={addError ? 'add-error' : undefined}
              onkeydown={(e) => e.key === 'Escape' && closeAdd()}
            />
            <button type="submit" class="btn btn-tonal" disabled={!!pending}>{t('reorder.add')}</button>
          </div>
          {#if addError}<p class="add-error" id="add-error">{addError}</p>{/if}
          <button type="button" class="btn btn-text add-done" onclick={closeAdd}>{t('reorder.addDone')}</button>
        </form>
      {:else}
        <button type="button" class="btn btn-text add-open" data-open-add onclick={openAdd} disabled={!!pending}>
          <Icon name="plus" size={18} />
          {t('reorder.addAccount')}
        </button>
      {/if}
      {#if removedRows.length > 0}
        <h2 id="removed-heading">{t('reorder.removedHeading')}</h2>
        <ul class="order removed" aria-labelledby="removed-heading">
          {#each removedRows as r (r.email)}
            <li>
              <Avatar name={r.name} email={r.email} photo={r.account?.photo} tone={toneOf(r)} size={24} dim />
              <span class="who">
                <span class="who-name">{r.meta.label ?? r.name}</span>
                <span class="who-email">{r.email}</span>
              </span>
              <button
                type="button"
                class="btn btn-text row-btn"
                data-restore={r.email}
                aria-label={t('reorder.addBackLabel', { email: r.email })}
                onclick={() => addBack(r.email)}
                disabled={!!pending}
              >
                {t('reorder.addBack')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      <h2>{t('reorder.prepHeading')}</h2>
      <ul class="prep">
        {#each prep as p (p)}
          <li>{p}</li>
        {/each}
      </ul>
      <div class="actions">
        <button type="button" class="btn btn-text" onclick={notNow} disabled={!!pending}>{t('reorder.notNow')}</button>
        <button
          type="button"
          class="btn btn-filled"
          onclick={() => act('wizardBegin')}
          disabled={!!pending || w.queue.length === 0}
        >
          {t('reorder.signOutAndStart')}
        </button>
      </div>
    {:else if w.phase === 'signing-out'}
      <h1 tabindex="-1" bind:this={heading}>{t('reorder.signingOutHeading')}</h1>
      <p class="lede">{t('reorder.signingOutLede')}</p>
      <div class="status">
        <span class="spinner" aria-hidden="true"></span>
        <span>{t('reorder.waitingForGoogle')}</span>
      </div>
      {#if slowSignOut}
        <p class="tip">
          <Icon name="alert" size={18} />
          <span>{t('reorder.slowSignOutTip')}</span>
        </p>
      {/if}
      <div class="actions">
        {#if slowSignOut}
          <button type="button" class="btn btn-text" onclick={() => act('wizardContinue')} disabled={!!pending}>
            {t('reorder.continueAnyway')}
          </button>
        {:else}
          <span></span>
        {/if}
        <button type="button" class="btn btn-filled" onclick={goToGoogleTab} disabled={!!pending}>
          {t('reorder.goToGoogleTab')}
        </button>
      </div>
    {:else if (w.phase === 'signing-in' || w.phase === 'error') && currentRow}
      <p class="step">{t('reorder.stepCount', { step: w.current + 1, total: w.queue.length })}</p>
      {#if w.phase === 'error'}
        <h1 tabindex="-1" bind:this={heading}>{errorCopy.heading}</h1>
        {@render chip(currentRow)}
        <p class="detail" role="alert">{errorCopy.detail}</p>
        <p class="lede left">{errorCopy.lede}</p>
        <div class="actions">
          <button type="button" class="btn btn-text" onclick={() => act('wizardSkip')} disabled={!!pending}>
            {t('reorder.skipAccount')}
          </button>
          <button type="button" class="btn btn-filled" onclick={() => act('wizardRetry')} disabled={!!pending}>
            {errorCopy.retry}
          </button>
        </div>
      {:else}
        <h1 tabindex="-1" bind:this={heading}>{t('reorder.signInAsHeading')}</h1>
        <div class="target">
          <Avatar
            name={currentRow.name}
            email={currentRow.email}
            photo={currentRow.account?.photo}
            tone={toneOf(currentRow)}
            size={32}
          />
          <span class="who">
            <span class="target-email">{currentRow.email}</span>
            {#if currentRow.meta.label}
              <span class="who-email">{currentRow.meta.label}</span>
            {/if}
          </span>
          <button
            type="button"
            class="btn btn-text copy"
            onclick={() => copyEmail(currentRow.email)}
            aria-label={t('reorder.copyLabel', { email: currentRow.email })}
          >
            <Icon name={copied === currentRow.email ? 'check' : 'copy'} size={18} />
            {copied === currentRow.email ? t('reorder.copied') : t('reorder.copy')}
          </button>
        </div>
        <ol class="howto">
          <li>{checkEmail[0]}<strong>{currentRow.email}</strong>{checkEmail[1]}</li>
          <li>{t('reorder.howtoPassword')}</li>
          <li>{t('reorder.howtoNext')}</li>
        </ol>
        <p class="tip">
          <Icon name="key" size={18} />
          <span>{t('reorder.pasteTip')}</span>
        </p>
        <div class="status">
          <span class="spinner" aria-hidden="true"></span>
          <span class="status-text">{t('reorder.waitingForSignIn')}</span>
          <button type="button" class="btn btn-text" onclick={() => act('wizardReopen')} disabled={!!pending}>
            {t('reorder.reopenSignIn')}
          </button>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-text" onclick={() => act('wizardSkip')} disabled={!!pending}>
            {t('reorder.skipAccount')}
          </button>
          <button type="button" class="btn btn-filled" onclick={goToGoogleTab} disabled={!!pending}>
            {t('reorder.goToGoogleTab')}
          </button>
        </div>
      {/if}
    {:else if w.phase === 'done'}
      <h1 tabindex="-1" bind:this={heading}>
        {targets.length === 0
          ? t('reorder.doneNoneHeading')
          : matches
            ? t('reorder.doneMatchHeading')
            : t('reorder.doneAlmostHeading')}
      </h1>
      <p class="lede">
        {#if targets.length === 0}
          {t('reorder.doneNoneLede')}
        {:else if matches}
          {t('reorder.doneMatchLede')}
        {:else}
          <!-- Two whole sentences side by side, each translated on its own. -->
          {firstOff !== 0
            ? t('reorder.doneMisplaced')
            : googleNow[0]
              ? t('reorder.doneFirstOther', { email: googleNow[0].email })
              : t('reorder.doneFirstUnknown')}
          {safari
            ? t('reorder.donePinSafari')
            : app.prefs.pinEnabled
              ? t('reorder.donePinOn')
              : t('reorder.donePinOff')}
        {/if}
      </p>

      <ol class="order" aria-label={t('reorder.compareLabel')}>
        {#each w.queue as email, i (email)}
          {@const j = targets.indexOf(email)}
          {@const g = j < 0 ? undefined : googleNow[j]}
          {@const ok = g?.email === email}
          <li>
            <span class="n">{formatNumber(i + 1)}</span>
            <span class="who">
              <span class="who-name">{email}</span>
              {#if j < 0}
                <span class="who-email">{t('reorder.skipped')}</span>
              {:else if !ok}
                <span class="who-email">{g ? t('reorder.googleNow', { email: g.email }) : t('reorder.googleNowNone')}</span>
              {/if}
            </span>
            {#if j < 0}
              <span class="mark"></span>
            {:else if ok}
              <span class="mark ok"><Icon name="check" size={18} /><span class="sr-only">{t('reorder.matches')}</span></span>
            {:else}
              <span class="mark no"><Icon name="alert" size={18} /><span class="sr-only">{t('reorder.different')}</span></span>
            {/if}
          </li>
        {/each}
      </ol>

      {#if !safari && matches && targets.length === w.queue.length}
        {#key w.startedAt}
          <AskCard startedAt={w.startedAt} />
        {/key}
      {/if}

      <div class="actions">
        {#if !safari && targets.length > 0 && !matches && !app.prefs.pinEnabled}
          <button type="button" class="btn btn-text" onclick={close}>{t('reorder.close')}</button>
          <button type="button" class="btn btn-filled" onclick={turnOnPin} disabled={!!pending}>{t('reorder.turnOnPin')}</button>
        {:else}
          <span></span>
          <button type="button" class="btn btn-filled" onclick={close}>{t('reorder.close')}</button>
        {/if}
      </div>
    {/if}

    {#if steps.length > 0}
      <ol class="steps" aria-label={t('reorder.stepsLabel')}>
        {#each steps as st (st.key)}
          <li class={st.state} aria-current={st.state === 'now' ? 'step' : undefined}>
            <span class="dot" aria-hidden="true">
              {#if st.state === 'done'}<Icon name="check" size={14} />{/if}
            </span>
            <span class="step-label">{st.label}</span>
            {#if st.state === 'skipped'}<span class="who-email">{t('reorder.skipped')}</span>{/if}
          </li>
        {/each}
      </ol>
    {/if}

    {#if actionError}
      <p class="action-error" role="alert">{actionError}</p>
    {/if}
  </main>
  <p class="sr-only" aria-live="polite">{liveStatus}</p>

  {#if w && w.phase !== 'done' && w.phase !== 'confirm'}
    <div class="below">
      <button type="button" class="btn btn-text" onclick={() => act('wizardCancel')} disabled={!!pending}>
        {t('reorder.cancel')}
      </button>
    </div>
  {/if}
  {#if !embedded}<SiteLinks align={panel ? 'start' : 'center'} />{/if}
</div>

<style>
  .embedded-label { margin: 0; padding: 8px 16px; font-size: var(--t-sm); color: var(--on-surface-variant); border-bottom: 1px solid var(--outline-variant); }
  :global(body) {
    background: var(--surface-container);
  }
  .page {
    min-height: 100vh;
    padding: 64px 16px;
  }
  .card {
    position: relative;
    max-width: 450px;
    margin: 0 auto;
    padding: 40px 40px 32px;
    border-radius: var(--r-xl);
    background: var(--surface);
    overflow: hidden;
    text-align: center;
  }

  .progress {
    position: absolute;
    inset: 0 0 auto;
    height: 4px;
    background: var(--surface-container-highest);
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--primary);
    transform-origin: left center;
    transition: transform 200ms var(--ease);
  }

  .logo {
    display: block;
    margin: 0 auto 16px;
    border-radius: 6px;
  }
  .step {
    margin: 0 0 8px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }
  h1 {
    margin: 0 0 8px;
    font-size: var(--t-xl);
    font-weight: 400;
    line-height: 32px;
    text-wrap: balance;
  }
  h1:focus {
    outline: none;
  }
  .lede {
    margin: 0 0 24px;
    font-size: var(--t-lg);
    line-height: 24px;
    text-wrap: pretty;
  }
  .lede.left,
  .detail,
  .order,
  .prep,
  h2,
  .status,
  .action-error {
    text-align: left;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    margin: 0 0 24px;
    padding: 4px 12px 4px 4px;
    border: 1px solid var(--outline-variant);
    border-radius: 16px;
    font-weight: 500;
  }
  .chip span:last-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  h1 + .chip {
    margin-top: 8px;
  }
  .detail {
    margin: 0 0 8px;
    font-size: var(--t-lg);
    line-height: 24px;
  }

  .order {
    list-style: none;
    margin: 0 0 24px;
    padding: 0;
    border: 1px solid var(--outline-variant);
    border-radius: var(--r-md);
  }
  .order li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 8px 16px;
  }
  .order li + li {
    border-top: 1px solid var(--outline-variant);
  }
  .n {
    flex: none;
    width: 12px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .who {
    flex: 1;
    display: grid;
    min-width: 0;
  }
  .who-name,
  .who-email {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .who-email {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }
  .who-note {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }
  .row-btn {
    flex: none;
    margin-right: -12px;
  }
  .removed .who-name {
    color: var(--on-surface-variant);
  }
  .who-name.wrap {
    white-space: normal;
    overflow-wrap: break-word;
    word-break: normal;
  }
  .panel .order li {
    gap: 8px;
    padding: 8px 12px;
  }
  .panel .row-btn {
    padding: 0 8px;
    margin-right: -8px;
  }
  .moves {
    flex: none;
    display: inline-flex;
  }
  .moves .icon-btn {
    width: 32px;
    height: 32px;
  }
  .moves .icon-btn:disabled {
    opacity: 0.38;
  }
  .add-open {
    display: flex;
    margin: -12px 0 16px -12px;
  }
  .panel .add-open {
    margin-left: -12px;
  }
  .add {
    margin: -8px 0 24px;
    text-align: left;
  }
  .add label {
    display: block;
    margin: 0 0 8px;
    font-size: var(--t-sm);
    font-weight: 500;
  }
  .add-row {
    display: flex;
    gap: 8px;
  }
  .add-row .btn {
    flex: none;
  }
  .add-error {
    margin: 8px 0 0;
    color: var(--error);
    font-size: var(--t-sm);
  }
  .add-done {
    margin: 4px 0 0 -12px;
  }
  .empty {
    margin: 0 0 12px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 20px;
    text-align: left;
  }
  .empty {
    margin-bottom: 24px;
    padding: 12px 16px;
    border: 1px dashed var(--outline-variant);
    border-radius: var(--r-md);
  }
  .mark {
    flex: none;
    display: inline-flex;
  }
  .mark.ok {
    color: var(--primary);
  }
  .mark.no {
    color: var(--on-surface-variant);
  }

  h2 {
    margin: 0 0 8px;
    font-size: var(--t-md);
    font-weight: 500;
  }
  .prep {
    margin: 0 0 24px;
    padding-left: 20px;
    color: var(--on-surface-variant);
  }
  .prep li + li {
    margin-top: 8px;
  }

  .status {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 40px;
    margin: 0 0 24px;
    color: var(--on-surface-variant);
  }
  .status-text {
    flex: 1;
  }
  .status .btn {
    margin-right: -12px;
  }
  .spinner {
    flex: none;
    width: 16px;
    height: 16px;
    border: 2px solid var(--surface-container-highest);
    border-top-color: var(--primary);
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 8px;
  }
  .actions .btn-text {
    margin-left: -12px;
  }
  .action-error {
    margin: 16px 0 0;
    color: var(--error);
    font-size: var(--t-sm);
  }

  .below {
    max-width: 450px;
    margin: 8px auto 0;
    display: flex;
    justify-content: flex-end;
    padding: 0 16px;
  }

  /* Sign-in target: the one email that matters right now. */
  .target {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 8px 0 16px;
    padding: 12px 8px 12px 12px;
    border: 1px solid var(--outline-variant);
    border-radius: var(--r-md);
    text-align: left;
  }
  .target-email {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--t-lg);
    font-weight: 500;
    line-height: 24px;
  }
  .copy {
    flex: none;
    gap: 6px;
  }
  .howto {
    margin: 0 0 16px;
    padding-left: 20px;
    text-align: left;
  }
  .howto li + li {
    margin-top: 6px;
  }
  .howto strong {
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .tip {
    display: flex;
    gap: 8px;
    margin: 0 0 16px;
    padding: 12px;
    border-radius: var(--r-md);
    background: var(--surface-container);
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 20px;
    text-align: left;
  }
  .tip :global(svg) {
    flex: none;
    margin-top: 1px;
  }

  /* Step list: where you are in the whole reorder. */
  .steps {
    list-style: none;
    margin: 24px 0 0;
    padding: 16px 0 0;
    border-top: 1px solid var(--outline-variant);
    text-align: left;
  }
  .steps li {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 32px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
  }
  .steps li.now {
    color: var(--on-surface);
    font-weight: 500;
  }
  .step-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dot {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border: 2px solid var(--outline-variant);
    border-radius: 50%;
  }
  .done .dot {
    border-color: var(--primary);
    background: var(--primary);
    color: var(--on-primary);
  }
  .now .dot {
    border-color: var(--primary);
    box-shadow: inset 0 0 0 4px var(--surface), inset 0 0 0 10px var(--primary);
  }

  @media (max-width: 520px) {
    :global(body) {
      background: var(--surface);
    }
    .page {
      padding: 0;
    }
    .card {
      max-width: none;
      border-radius: 0;
      padding: 32px 24px;
    }
  }

  /* Side panel: narrow column next to Google's page. Left-aligned, no outer card. */
  :global(body.panel) {
    background: var(--surface);
  }
  .page.panel {
    min-height: 0;
    padding: 0;
  }
  .panel .card {
    max-width: none;
    padding: 24px 16px 16px;
    border-radius: 0;
    text-align: left;
  }
  .panel .logo {
    margin: 0 0 12px;
  }
  .panel h1 {
    font-size: var(--t-lg);
    line-height: 28px;
  }
  .panel .lede {
    margin-bottom: 16px;
    font-size: var(--t-md);
    line-height: 20px;
  }
  .panel .actions {
    flex-direction: column-reverse;
    align-items: stretch;
  }
  .panel .actions > span:empty {
    display: none;
  }
  .panel .actions .btn-text {
    margin-left: 0;
  }
  .panel .below {
    max-width: none;
    justify-content: flex-start;
    padding: 0 4px 16px;
  }
</style>
