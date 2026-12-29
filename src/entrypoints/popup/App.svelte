<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { flip } from 'svelte/animate';
  import { getApi, type Api } from '../../lib/api';
  import { safariPinFeedback, safariPrivateLimitation } from '../../lib/safariPin';
  import { pinEmail } from '../../lib/accounts';
  import { inProgress, reorderQueue } from '../../lib/wizard';
  import type { AppState, LabelColor, ServiceInfo } from '../../lib/types';
  import Avatar from '../../ui/Avatar.svelte';
  import Icon from '../../ui/Icon.svelte';
  import Toggle from '../../ui/Toggle.svelte';
  import SiteLinks from '../../ui/SiteLinks.svelte';
  import AccountSheet from './AccountSheet.svelte';
  import { loadStats, pinLine } from '../../lib/stats';
  import {
    canOfferPin,
    cleanLabel,
    lineup,
    move,
    readCache,
    sameOrder,
    samePinOrder,
    toneOf,
    toneStyle,
    writeCache,
    type Row,
  } from '../../ui/model';
  import {
    closeView,
    errorText,
    messageText,
    openOptions,
    openSidePanel,
    pinErrorText,
    reducedMotion,
    statusText,
  } from '../../ui/nav';
  import { formatNumber, t } from '../../lib/i18n';

  // ---- State ---------------------------------------------------------------
  let api: Api | null = null;
  let app = $state<AppState | null>(readCache());
  let fatal = $state<string | null>(null);
  let pinVerified = $state(true);
  let savingPin = $state(false);
  let busy = $state(true);
  let tab = $state<{ serviceId: string | null; email: string | null } | null>(null);
  let services = $state<ServiceInfo[]>([]);
  let sheetFor = $state<string | null>(null);
  let toast = $state('');
  let announce = $state('');
  let offeringPin = $state(false);
  let orderRevision = 0;
  let accountsRead = false;
  let pendingOrders = $state(0);
  let orderUnknown = $state(false);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  /** This popup's window. Chrome's side panel needs it, and must open before any await. */
  let windowId: number | undefined;

  const rows = $derived(app ? lineup(app) : []);
  // Same rule as the pin redirects: the first signed-in account in your order.
  const first = $derived.by(() => {
    const email = app ? pinEmail(app.prefs, app.accounts) : undefined;
    return rows.find((r) => r.email === email);
  });
  // A reorder that was started and not finished: offer to resume it instead of starting another.
  const reorder = $derived.by(() => {
    const w = app?.wizard ?? null;
    if (!w || !inProgress(w)) return null;
    return { expired: w.phase === 'error' && w.errorKind === 'expired', queue: w.queue };
  });
  const sheetRow = $derived(rows.find((r) => r.email === sheetFor) ?? null);
  const tabService = $derived(
    tab?.serviceId ? (services.find((s) => s.id === tab!.serviceId)?.name ?? 'Google') : null,
  );
  const canSwitch = $derived(!!tab?.serviceId);
  const statusError = $derived(statusText(app?.status));
  const pinAttention = $derived(import.meta.env.BROWSER === 'safari' && (!pinVerified || app?.pinError !== null)
    ? safariPinFeedback(app?.prefs.pinEnabled ?? false, app?.pinError, pinVerified) : null);
  const activeCount = $derived(rows.filter((r) => !r.inactive).length);
  // Does Google's own /u/N order already match the user's order?
  const inSync = $derived(
    rows.filter((r) => !r.inactive).every((r, i) => r.account?.index === i),
  );

  /** Latest state that arrived mid-drag; applied on pointerup. */
  let queued: AppState | null = null;

  function accept(s: AppState) {
    if (dragging) {
      queued = s; // never yank the list from under the pointer
      return;
    }
    queued = null;
    app = s;
    orderUnknown = false;
    if (offeringPin && !canOfferPin(s)) offeringPin = false;
    pinVerified = true;
    fatal = null;
    writeCache(s);
  }

  let pinCount = $state<string | null>(null);

  onMount(() => {
    let unsub = () => {};
    void loadStats().then((s) => (pinCount = pinLine(s)));
    if (typeof browser !== 'undefined' && browser.windows) {
      browser.windows.getCurrent().then((w) => (windowId = w.id), () => {});
    }
    (async () => {
      api = await getApi();
      unsub = api.subscribe(accept);
      api
        .send({ type: 'activeTabService' })
        .then((t) => (tab = t))
        .catch(() => (tab = { serviceId: null, email: null }));
      api
        .send({ type: 'listServices' })
        .then((s) => (services = s))
        .catch(() => {});
      try {
        accept(await api.send({ type: 'getState' }));
      } catch (e) {
        if (!app) fatal = errorText(e);
      }
      await refresh();
    })();
    return () => {
      orderRevision++;
      unsub();
    };
  });

  async function refresh() {
    if (!api) return;
    busy = true;
    accountsRead = false;
    offeringPin = false;
    orderRevision++;
    try {
      const result = await api.send({ type: 'refresh' });
      accept(result);
      accountsRead = result.status.kind === 'ok' && (import.meta.env.BROWSER !== 'safari' || result.accountsRead === true);
    } catch (e) {
      if (!app) fatal = errorText(e);
      else say(errorText(e));
    } finally {
      busy = false;
    }
  }

  function say(msg: string) {
    toast = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ''), 3200);
  }

  async function save(patch: Partial<AppState['prefs']>, optimistic = true) {
    if (!app || !api) return;
    if (optimistic) {
      app = { ...app, prefs: { ...app.prefs, ...patch } };
      if (!patch.order) writeCache(app);
    }
    if (import.meta.env.BROWSER === 'safari') pinVerified = false;
    try {
      const stored = await api.send({ type: 'savePrefs', patch });
      if (import.meta.env.BROWSER === 'safari') accept(await api.send({ type: 'getState' }));
      return stored;
    } catch (e) {
      if (import.meta.env.BROWSER === 'safari') {
        pinVerified = false;
        offeringPin = false;
      }
      say(errorText(e));
      return false;
    }
  }

  /** Reconcile a failed move or verify the visible order just before turning Pin on. */
  async function readPinState(revision: number) {
    if (!api || !app) return;
    const shown = app;
    try {
      const stored = await api.send({ type: 'getState' });
      if (!app || revision !== orderRevision) return;
      // A storage notification may have delivered a newer state during this read.
      if (app === shown) accept(stored);
      return stored;
    } catch (e) {
      if (!app || revision !== orderRevision) return;
      orderUnknown = true;
      offeringPin = false;
      if (import.meta.env.BROWSER === 'safari') pinVerified = false;
      say(errorText(e));
    }
  }

  async function setOrder(order: string[], moved: string) {
    const revision = ++orderRevision;
    const eligible = accountsRead && !savingPin && !app?.prefs.pinEnabled && !reorder;
    pendingOrders++;
    try {
      const saved = await save({ order });
      if (revision !== orderRevision || !app) return;
      if (!saved || !sameOrder(order, saved.order) || !sameOrder(order, app.prefs.order)) {
        orderUnknown = true;
        if (!dragging) offeringPin = false;
        await readPinState(revision);
        return;
      }
      orderUnknown = false;
      if (drag || pendingOrders > 1 || !listEl?.isConnected) return;
      // The storage listener can lag behind the save, including service overrides.
      if (!eligible || !canOfferPin(app) || !canOfferPin({ ...app, prefs: saved })) {
        offeringPin = false;
        return;
      }
      if (offeringPin || !rows.some((r) => r.email === moved && !r.inactive)) return;

      // One flag per browser profile. If it cannot be saved, skip the offer.
      try {
        const key = 'uzero:pin-offered';
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, '1');
        offeringPin = true;
      } catch {
        // A blocked store must not turn this into a repeated prompt.
      }
    } finally {
      pendingOrders--;
    }
  }

  /** Screen reader line after a move. A labeled account names its label and email. */
  function movedText(r: Row) {
    const params = { email: r.email, position: r.slot, total: rows.length };
    return r.meta.label ? t('popup.movedLabeled', { ...params, label: r.meta.label }) : t('popup.moved', params);
  }

  async function moveBy(email: string, delta: -1 | 1) {
    if (savingPin) return;
    const order = rows.map((r) => r.email);
    const from = order.indexOf(email);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    const hadFocus = !!listEl?.contains(document.activeElement);
    void setOrder(move(order, from, to), email);
    await tick();
    if (hadFocus) {
      // Keyed rows can be re-inserted on reorder; keep focus on the moved one.
      const items = listEl?.querySelectorAll<HTMLElement>('.row-main');
      items?.[to]?.focus();
    }
    const r = rows.find((x) => x.email === email);
    if (r) announce = movedText(r);
  }

  async function switchTo(r: Row) {
    if (suppressClick) return;
    if (!api) return;
    if (r.inactive) {
      say(t('popup.accountSignedOut'));
      return;
    }
    if (!canSwitch) {
      say(t('popup.openGoogleFirst'));
      return;
    }
    if (tab?.email === r.email) {
      say(t('popup.alreadyThisTab', { email: r.email }));
      return;
    }
    try {
      const res = await api.send({ type: 'switchActiveTab', email: r.email });
      if (res.ok) closeView();
      else say(res.reason ? messageText(res.reason) : t('popup.cantSwitch'));
    } catch (e) {
      say(errorText(e));
    }
  }

  async function togglePin(on: boolean) {
    if (pinBusy || drag || !app || !api) return;
    const revision = ++orderRevision;
    const shown = app;
    const fromOffer = offeringPin;
    savingPin = true;
    announce = '';
    try {
      if (on) {
        const stored = await readPinState(revision);
        if (!stored || !app || revision !== orderRevision) return;
        if (stored.prefs.pinEnabled || app.prefs.pinEnabled ||
            !samePinOrder(shown, stored) || !samePinOrder(shown, app) ||
            (fromOffer && (!offeringPin || !canOfferPin(stored) || !canOfferPin(app)))) {
          offeringPin = false;
          return;
        }
      }
      const saved = await save({ pinEnabled: on }, false);
      if (import.meta.env.BROWSER === 'safari') {
        announce = safariPinFeedback(app?.prefs.pinEnabled ?? on, app?.pinError, !!saved && pinVerified);
      } else if (saved) {
        announce = on ? t('popup.pinIsOn') : t('popup.pinIsOff');
      }
      return saved;
    } finally {
      savingPin = false;
    }
  }

  async function answerPinOffer(enable: boolean) {
    if (savingPin) return;
    const saved = enable && await togglePin(true);
    if (!enable || saved) offeringPin = false;
    await tick();
    if (document.activeElement === document.body) {
      document.querySelector<HTMLButtonElement>('.pin [role="switch"], .pin-offer .btn-filled')?.focus();
    }
  }

  async function makeItReal() {
    if (!api || !app) return;
    // The steps sit next to Google's sign-in page in the side panel, when the browser has one.
    // Opened before any await (it needs this click); if it fails, the reorder tab opens instead.
    const opening = import.meta.env.BROWSER === 'safari' ? Promise.resolve(false) : openSidePanel(windowId);
    try {
      // While a reorder runs, the background keeps it and just brings its page back.
      const queue = reorder?.queue ?? reorderQueue(app.prefs.order, app.accounts);
      const panel = await opening;
      await api.send(panel ? { type: 'wizardOpen', queue, panel } : { type: 'wizardOpen', queue });
      closeView();
    } catch (e) {
      say(errorText(e));
    }
  }

  async function cancelReorder() {
    if (!api || !app) return;
    try {
      await api.send({ type: 'wizardCancel' });
      app = { ...app, wizard: null };
      announce = t('popup.reorderCancelled');
    } catch (e) {
      say(errorText(e));
    }
  }

  function setMeta(email: string, patch: { label?: string; color?: LabelColor }) {
    if (!app) return;
    const prev = app.prefs.meta[email] ?? {};
    const next = { ...prev, ...patch };
    if (patch.label !== undefined) {
      // Not trimmed here: the sheet trims on commit, so a space typed mid-word survives the debounce.
      const l = cleanLabel(patch.label);
      if (l.trim()) next.label = l;
      else delete next.label;
    }
    void save({ meta: { ...app.prefs.meta, [email]: next } });
  }

  async function openService(serviceId: string, email: string) {
    if (!api) return;
    try {
      await api.send({ type: 'openService', serviceId, email });
      closeView();
    } catch (e) {
      say(errorText(e));
    }
  }

  // ---- Keyboard ------------------------------------------------------------
  let listEl = $state<HTMLOListElement | null>(null);

  function onRowKey(e: KeyboardEvent, r: Row) {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      void moveBy(r.email, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const keys: Record<string, number> = { ArrowUp: r.slot - 2, ArrowDown: r.slot, Home: 0, End: rows.length - 1 };
    const target = keys[e.key];
    if (target === undefined) return;
    e.preventDefault();
    const el = listEl?.querySelectorAll<HTMLElement>('.row-main')[target];
    el?.focus();
  }

  // ---- Pointer drag --------------------------------------------------------
  let dragging = $state<string | null>(null);
  const pinBusy = $derived(savingPin || !!dragging || pendingOrders > 0 || (orderUnknown && !app?.prefs.pinEnabled));
  let lift = $state(0);
  let suppressClick = false;
  let drag: {
    email: string;
    el: HTMLElement;
    pointerId: number;
    order: string[];
    startY: number;
    startTop: number;
    startScroll: number;
    y: number;
  } | null = null;
  let scroller = $state<HTMLElement | null>(null);

  function onPointerDown(e: PointerEvent, r: Row) {
    if (savingPin || e.button !== 0 || (e.target as HTMLElement).closest('.row-menu')) return;
    const el = e.currentTarget as HTMLElement;
    drag = {
      email: r.email,
      el,
      pointerId: e.pointerId,
      order: rows.map((row) => row.email),
      startY: e.clientY,
      startTop: el.offsetTop,
      startScroll: scroller?.scrollTop ?? 0,
      y: e.clientY,
    };
  }

  async function onPointerMove(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.y = e.clientY;
    if (!dragging) {
      if (Math.abs(e.clientY - drag.startY) < 5) return;
      dragging = drag.email;
      suppressClick = true;
      drag.el.setPointerCapture(e.pointerId);
    }
    autoScroll(e.clientY);
    await place();
  }

  async function place() {
    if (!drag) return;
    const scrollDelta = (scroller?.scrollTop ?? 0) - drag.startScroll;
    const top = drag.startTop + (drag.y - drag.startY) + scrollDelta;
    const step = drag.el.offsetHeight;
    const order = rows.map((r) => r.email);
    const from = order.indexOf(drag.email);
    const to = Math.max(0, Math.min(order.length - 1, Math.round(top / step)));
    if (from >= 0 && to !== from && app) {
      app = { ...app, prefs: { ...app.prefs, order: move(order, from, to) } };
      await tick();
    }
    if (drag) lift = top - drag.el.offsetTop;
  }

  function autoScroll(y: number) {
    if (!scroller) return;
    const box = scroller.getBoundingClientRect();
    if (y < box.top + 24) scroller.scrollTop -= 8;
    else if (y > box.bottom - 24) scroller.scrollTop += 8;
  }

  function onPointerUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { email, order: before } = drag;
    const wasDragging = !!dragging;
    drag = null;
    dragging = null;
    lift = 0;
    if (wasDragging && app) {
      const order = rows.map((row) => row.email);
      // The click that follows this pointerup belongs to the drag.
      setTimeout(() => (suppressClick = false), 0);
      if (e.type === 'pointercancel' || order.every((email, i) => email === before[i])) {
        if (queued) accept(queued);
        else app = { ...app, prefs: { ...app.prefs, order: before } };
        return;
      }
      if (queued) {
        // Catch up on what changed during the drag, keeping the order the user just dropped.
        const q = queued;
        queued = null;
        app = { ...q, prefs: { ...q.prefs, order } };
        fatal = null;
      }
      void setOrder(order, email);
      const r = rows.find((x) => x.email === email);
      if (r) announce = movedText(r);
    }
  }

  function flipFor(email: string) {
    return { duration: dragging === email || reducedMotion() ? 0 : 200 };
  }
</script>


<svelte:window onpointermove={onPointerMove} onpointerup={onPointerUp} onpointercancel={onPointerUp} />

<div class="popup" class:is-dragging={!!dragging} class:sheet-open={!!sheetRow} class:offering={offeringPin}>
  <header class="top">
    <div class="brand">
      <img src="/icon/32.png" alt="" width="20" height="20" />
      <h1>Uzero</h1>
    </div>
    <div class="tools">
      <button
        type="button"
        class="icon-btn"
        class:spin={busy}
        aria-label={t('popup.refresh')}
        title={t('popup.refresh')}
        onclick={refresh}
        disabled={busy}
      >
        <Icon name="refresh" size={20} />
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label={t('popup.settings')}
        title={t('popup.settings')}
        onclick={() => openOptions()}
      >
        <Icon name="settings" size={20} />
      </button>
    </div>
  </header>

  {#if import.meta.env.BROWSER === 'safari'}
    <aside class="safari-note" aria-label={t('popup.safariNote')}>
      <p>{safariPrivateLimitation()}</p>
      {#if app?.pinError}<p role="status">{pinErrorText(app.pinError, app.pinErrorParams)}</p>{/if}
    </aside>
  {/if}

  {#if fatal && !app}
    <div class="state">
      <h2>{t('popup.loadFailed')}</h2>
      <p>{fatal}</p>
      <button type="button" class="btn btn-filled" onclick={refresh} disabled={busy}>
        {t('popup.tryAgain')}
      </button>
    </div>
  {:else if !app || (rows.length === 0 && busy)}
    <div class="card list skeleton-list" aria-busy="true" aria-label={t('popup.loading')}>
      {#each [0, 1, 2] as i (i)}
        <div class="row skeleton">
          <span class="bone av"></span>
          <span class="lines"><span class="bone l1"></span><span class="bone l2"></span></span>
        </div>
      {/each}
    </div>
  {:else if rows.length === 0}
    <div class="state">
      <h2>{t('popup.noAccounts')}</h2>
      <p>{t('popup.noAccountsHint')}</p>
      <a class="btn btn-filled" href="https://accounts.google.com/" target="_blank" rel="noreferrer">
        {t('popup.signIn')}
      </a>
    </div>
  {:else}
    {#if offeringPin}
      <section class="card pin-offer" aria-labelledby="pin-question">
        <p id="pin-question">{t('popup.pinOffer')}</p>
        <div class="foot-actions">
          <button type="button" class="btn btn-text" onclick={() => answerPinOffer(false)} disabled={savingPin}>
            {t('ask.notNow')}
          </button>
          <button type="button" class="btn btn-filled" onclick={() => answerPinOffer(true)} disabled={pinBusy}>
            {t('popup.enablePin')}
          </button>
        </div>
      </section>
    {:else}
      <section class="card pin">
        <div class="pin-text">
          <span class="pin-title" id="pin-title">{t('popup.pinTitle')}</span>
          <span class="pin-desc" id="pin-desc">
            {#if pinAttention}
              {pinAttention}
            {:else if app.prefs.pinEnabled && first}
              {t('popup.pinOnDesc', { name: first.meta.label ?? first.name })}
              {#if pinCount}<span class="pin-count">{pinCount}</span>{/if}
            {:else}
              {t('popup.pinOffDesc')}
            {/if}
          </span>
        </div>
        <Toggle
          checked={app.prefs.pinEnabled}
          disabled={pinBusy}
          label={t('popup.pinTitle')}
          describedby="pin-desc"
          onchange={togglePin}
        />
      </section>
    {/if}

    {#if statusError}
      <div class="banner" role="status">
        <span>{t('popup.refreshFailed', { error: statusError })}</span>
        <button type="button" class="btn btn-text" onclick={refresh} disabled={busy}>{t('popup.retry')}</button>
      </div>
    {/if}

    <p class="caption" id="row-hint">
      {#if canSwitch}
        {t('popup.captionSwitch', { service: tabService ?? 'Google' })}
      {:else}
        {t('popup.captionNoTab')}
      {/if}
    </p>

    <div class="scroller" bind:this={scroller}>
      <ol class="card list" bind:this={listEl} aria-label={t('popup.listLabel')}>
        {#each rows as r (r.email)}
          {@const tone = toneOf(r)}
          <li
            class="row-wrap"
            class:dragging={dragging === r.email}
            style:--lift="{dragging === r.email ? lift : 0}px"
            animate:flip={flipFor(r.email)}
            onpointerdown={(e) => onPointerDown(e, r)}
          >
            <div class="row" class:inactive={r.inactive}>
              <button
                type="button"
                class="row-main"
                aria-disabled={!canSwitch || r.inactive}
                aria-describedby={rows.length > 1 ? 'row-hint row-keys' : 'row-hint'}
                aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                onclick={() => switchTo(r)}
                onkeydown={(e) => onRowKey(e, r)}
              >
                <span class="slot" aria-hidden="true">
                  <span class="num">{formatNumber(r.slot)}</span>
                  <span class="grip"><Icon name="grip" size={16} /></span>
                </span>
                <span class="sr-only">{t('popup.rowNumber', { number: r.slot })}</span>
                <span class="av">
                  <Avatar
                    name={r.name}
                    email={r.email}
                    photo={r.account?.photo}
                    {tone}
                    dim={r.inactive}
                  />
                  {#if tab?.email === r.email}
                    <span class="here-dot" title={t('popup.hereTitle')}></span>
                    <span class="sr-only">{t('popup.hereSr')}</span>
                  {/if}
                </span>
                <span class="text">
                  <span class="line1">
                    <span class="name">{r.name}</span>
                    {#if r.meta.label}
                      <span class="label"><span class="dot" style:--tone={toneStyle(tone)}></span>{r.meta.label}</span>
                    {/if}
                    {#if first?.email === r.email}<span class="default">{t('popup.default')}</span>{/if}
                  </span>
                  <span class="line2">
                    <span class="email">{r.email}</span>
                    {#if r.inactive}
                      <span class="extra">· {t('popup.signedOut')}</span>
                    {:else if r.account && r.account.index !== r.slot - 1}
                      <span class="extra" title={t('popup.googleIndexTitle', { index: String(r.account.index) })}
                        >· {t('popup.googlePosition', { position: r.account.index + 1 })}</span
                      >
                    {/if}
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="icon-btn row-menu"
                aria-label={t('popup.rowOptions', { email: r.email })}
                aria-haspopup="dialog"
                onclick={() => (sheetFor = r.email)}
              >
                <Icon name="more" size={20} />
              </button>
            </div>
          </li>
        {/each}
      </ol>
      {#if rows.length > 1}
        <p class="keys" id="row-keys">{t('popup.keys')}</p>
      {/if}
    </div>

    <footer class="foot">
      {#if reorder}
        <p>
          {#if reorder.expired}
            {app.prefs.pinEnabled
              ? pinAttention
                ? t('popup.reorderPausedPinAttention')
                : t('popup.reorderPausedPinBack')
              : t('popup.reorderPaused')}
          {:else}
            {t('popup.reorderInProgress')}
          {/if}
        </p>
        <div class="foot-actions">
          <button type="button" class="btn btn-text" onclick={cancelReorder}>{t('popup.cancel')}</button>
          <button type="button" class="btn btn-tonal" onclick={makeItReal}>{t('popup.resume')}</button>
        </div>
      {:else}
        <p>
          {#if inSync}
            {t('popup.inSync')}
          {:else}
            {t('popup.outOfSync')}
          {/if}
        </p>
        <button
          type="button"
          class="btn"
          class:btn-tonal={!inSync}
          class:btn-text={inSync}
          onclick={makeItReal}
          disabled={activeCount === 0}
        >
          {t('popup.reorder')}
        </button>
      {/if}
    </footer>
  {/if}
  <SiteLinks />

  <div class="toast" class:show={!!toast} role="status" aria-live="polite">{toast}</div>
  <div class="sr-only" aria-live="assertive">{announce}</div>
  <div class="sr-only" aria-live="polite">{offeringPin ? t('popup.pinOffer') : ''}</div>
</div>

{#if sheetRow}
  <AccountSheet
    row={sheetRow}
    total={rows.length}
    {services}
    onclose={() => (sheetFor = null)}
    onopen={(id) => openService(id, sheetRow.email)}
    onlabel={(label) => setMeta(sheetRow.email, { label })}
    oncolor={(color) => setMeta(sheetRow.email, { color })}
    onmove={(d) => moveBy(sheetRow.email, d)}
  />
{/if}

<style>
  :global(body) {
    width: 360px;
    max-width: 100%;
    overflow: hidden;
    background: var(--surface-container);
  }

  .popup {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 360px;
    max-height: min(560px, 100dvh);
    min-height: 240px;
    padding-bottom: 8px;
    background: var(--surface-container);
  }
  :global(html.safari-popover) {
    width: 360px;
  }
  :global(.safari-popover) .popup {
    max-height: 560px;
  }
  :global(.safari-sheet body), :global(.safari-sheet) .popup {
    width: 100%;
    max-width: none;
  }
  .sheet-open {
    min-height: 500px;
  }
  .is-dragging {
    cursor: grabbing;
    user-select: none;
  }

  .card {
    background: var(--surface);
    border-radius: var(--r-lg);
  }

  /* Header ------------------------------------------------------------- */
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 8px 4px 16px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .brand img {
    display: block;
    border-radius: 4px;
  }
  h1 {
    margin: 0;
    font-size: var(--t-lg);
    font-weight: 400;
    line-height: 24px;
  }
  .tools {
    display: flex;
  }
  .spin :global(svg) {
    animation: spin 900ms linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .safari-note {
    margin: 0 16px 12px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--on-surface-variant);
  }
  .safari-note p { margin: 0 0 8px; }

  /* Pin ---------------------------------------------------------------- */
  .pin {
    display: flex;
    align-items: center;
    gap: 16px;
    margin: 4px 8px 0;
    padding: 12px 16px;
  }
  .offering {
    overflow-y: auto;
  }
  .offering .scroller {
    min-height: 64px;
  }
  .pin-offer {
    margin: 4px 8px 0;
    padding: 12px 12px 8px;
  }
  .pin-offer p {
    margin: 0 4px 8px;
  }
  .pin-offer + .caption {
    margin-top: 8px;
  }
  .pin-offer .foot-actions {
    justify-content: flex-end;
    flex-wrap: wrap;
  }
  .pin-offer .btn {
    padding: 0 12px;
  }
  .pin-text {
    flex: 1;
    display: grid;
    min-width: 0;
  }
  .pin-title {
    font-weight: 500;
  }
  .pin-desc {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }
  .pin-count {
    display: block;
    margin-top: 2px;
  }

  .banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 8px 8px 0;
    padding: 4px 4px 4px 16px;
    border-radius: var(--r-lg);
    background: var(--surface-container-high);
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }

  .caption {
    margin: 16px 16px 8px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }

  /* List --------------------------------------------------------------- */
  .scroller {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0 8px;
    scrollbar-width: thin;
  }
  .list {
    position: relative;
    list-style: none;
    margin: 0;
    padding: 4px;
  }
  .row-wrap {
    position: relative;
    transform: translateY(var(--lift));
    touch-action: none;
  }
  .row-wrap.dragging {
    z-index: 2;
  }
  .row-wrap.dragging .row {
    background: var(--surface);
    box-shadow: var(--shadow-menu);
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    height: 56px;
    border-radius: var(--r-md);
    transition: background-color var(--dur) var(--ease), box-shadow var(--dur) var(--ease);
  }
  .row:hover {
    background: var(--hover);
  }
  .is-dragging .row:hover {
    background: none;
  }
  .row-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 100%;
    padding: 0 4px 0 8px;
    border: 0;
    background: none;
    text-align: left;
    border-radius: var(--r-md);
    cursor: pointer;
  }
  .is-dragging .row-main {
    cursor: grabbing;
  }
  .row-main[aria-disabled='true'] {
    cursor: grab;
  }
  .row-main:focus-visible {
    outline-offset: -2px;
  }

  .slot {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 24px;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }
  .num,
  .grip {
    grid-area: 1 / 1;
    display: grid;
    place-items: center;
    transition: opacity var(--dur) var(--ease);
  }
  .grip {
    opacity: 0;
  }
  .row:hover .grip,
  .row:focus-within .grip,
  .dragging .grip {
    opacity: 1;
  }
  .row:hover .num,
  .row:focus-within .num,
  .dragging .num {
    opacity: 0;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .line1,
  .line2 {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .line2 {
    gap: 4px;
  }
  .name {
    min-width: 0;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    max-width: 8.5em;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .label .dot {
    width: 6px;
    height: 6px;
  }
  .default {
    flex: none;
    margin-left: auto;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
  }
  .email,
  .extra {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
    white-space: nowrap;
  }
  .email {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .extra {
    flex: none;
  }
  .av {
    position: relative;
    display: inline-flex;
    flex: none;
  }
  .here-dot {
    position: absolute;
    right: -1px;
    bottom: -1px;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--primary);
    box-shadow: 0 0 0 2px var(--surface);
  }
  .inactive .name {
    color: var(--on-surface-variant);
    font-weight: 400;
  }
  .row-menu {
    flex: none;
  }

  .keys {
    margin: 8px 8px 0;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }

  /* Skeleton ----------------------------------------------------------- */
  .skeleton-list {
    margin: 8px;
  }
  .skeleton {
    gap: 12px;
    padding: 0 12px;
  }
  .bone {
    display: block;
    background: var(--surface-container-high);
    border-radius: 4px;
    animation: pulse 1.6s ease-in-out infinite;
  }
  .bone.av {
    width: 32px;
    height: 32px;
    border-radius: 50%;
  }
  .lines {
    display: grid;
    gap: 6px;
    flex: 1;
  }
  .bone.l1 {
    width: 40%;
    height: 10px;
  }
  .bone.l2 {
    width: 64%;
    height: 8px;
  }
  @keyframes pulse {
    50% {
      opacity: 0.5;
    }
  }

  /* States ------------------------------------------------------------- */
  .state {
    display: grid;
    justify-items: center;
    gap: 8px;
    margin: 8px;
    padding: 32px 24px;
    border-radius: var(--r-lg);
    background: var(--surface);
    text-align: center;
  }
  .state h2 {
    margin: 0;
    font-size: var(--t-lg);
    font-weight: 400;
    line-height: 24px;
  }
  .state p {
    margin: 0 0 12px;
    color: var(--on-surface-variant);
    max-width: 30ch;
    text-wrap: balance;
  }

  /* Footer ------------------------------------------------------------- */
  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 8px 0 16px;
  }
  .foot p {
    flex: 1 1 14ch;
    margin: 0;
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
  }
  .foot .btn {
    flex: none;
    padding: 0 16px;
  }
  .foot-actions {
    display: flex;
    flex: none;
    gap: 4px;
  }

  .toast {
    position: absolute;
    left: 8px;
    right: 8px;
    bottom: 64px;
    padding: 14px 16px;
    border-radius: 4px;
    background: var(--inverse-surface);
    color: var(--inverse-on-surface);
    font-size: var(--t-md);
    box-shadow: var(--shadow-menu);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur) var(--ease);
  }
  .toast.show {
    opacity: 1;
  }
</style>
