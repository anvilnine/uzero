<script lang="ts">
  import { onMount } from 'svelte';
  import { getApi, type Api } from '../../lib/api';
  import { safariPinFeedback, safariPrivateLimitation } from '../../lib/safariPin';
  import { pinEmail } from '../../lib/accounts';
  import type { AppState, LabelColor, Prefs, ServiceInfo } from '../../lib/types';
  import { isCustomColor, isPresetColor } from '../../lib/labels';
  import Avatar from '../../ui/Avatar.svelte';
  import ColorPicker from '../../ui/ColorPicker.svelte';
  import Toggle from '../../ui/Toggle.svelte';
  import SiteLinks from '../../ui/SiteLinks.svelte';
  import ShortcutCard from '../../ui/ShortcutCard.svelte';
  import { COLOR_NAMES, LABEL_COLORS, LABEL_MAX, cleanLabel, lineup, toneOf, toneStyle } from '../../ui/model';
  import { errorText, pinErrorText } from '../../ui/nav';
  import { filterPinServices } from '../../ui/pinSearch';
  import { currentLanguage, formatNumber, t } from '../../lib/i18n';
  import { exportPrefs, parsePrefs } from '../../ui/prefsFile';
  import { FEATURE_REQUEST_URL, formLink, pageContext } from '../../lib/feedback';
  import { FEEDBACK_URL, REVIEW_URLS, STORE_NAMES, detectStore, loadAsk, rate, route, saveAsk, type AskState } from '../../lib/ask';
  import Stars from '../../ui/Stars.svelte';
  import LanguageCard from '../../ui/LanguageCard.svelte';

  // No stars in Safari: Apple wants apps to use its own review prompt.
  const safariBuild = import.meta.env.BROWSER === 'safari';
  const featureUrl = formLink(FEATURE_REQUEST_URL, pageContext('options'));
  const feedbackUrl = formLink(FEEDBACK_URL, pageContext('options')) || 'https://uzero.app/support/';
  const store = detectStore(import.meta.env.BROWSER, typeof navigator === 'undefined' ? '' : navigator.userAgent);
  const reviewUrl = store ? REVIEW_URLS[store] : '';
  // Same rating the reorder screen asks for. Here it is always reachable and can be changed.
  let ask = $state<AskState | null>(null);
  const stars = $derived(ask?.rating ?? 0);
  const path = $derived(stars ? route(stars) : null);

  async function pickStars(n: number) {
    ask = rate(ask ?? (await loadAsk()), n);
    await saveAsk(ask);
  }
  import { EMPTY_STATS, loadStats, saveStats, statRows, type Stats } from '../../lib/stats';

  let api: Api | null = null;
  let app = $state<AppState | null>(null);
  let services = $state<ServiceInfo[]>([]);
  let pinQuery = $state('');
  let loadError = $state<string | null>(null);
  let pinVerified = $state(true);
  let savingPin = $state(false);
  let pinSaveError = $state('');
  let notice = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  const labelTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** What's typed in a label field that has focus. Shown instead of the saved (trimmed) label. */
  let drafts = $state<Record<string, string>>({});
  let stats = $state<Stats>({ ...EMPTY_STATS });
  const locale = currentLanguage();
  const statList = $derived(statRows(stats, locale));

  const pinAttention = $derived(import.meta.env.BROWSER === 'safari' && (!pinVerified || app?.pinError !== null)
    ? safariPinFeedback(app?.prefs.pinEnabled ?? false, app?.pinError, pinVerified) : null);
  const pinServices = $derived(app ? filterPinServices(services, app.prefs, app.accounts, pinQuery) : []);
  const noPinMatches = $derived(pinQuery.trim().length > 0 && pinServices.length === 0);
  const rows = $derived(app ? lineup(app) : []);
  const active = $derived(rows.filter((r) => !r.inactive));
  // Same rule as the pin redirects: the first signed-in account in your order.
  const first = $derived.by(() => {
    const email = app ? pinEmail(app.prefs, app.accounts) : undefined;
    return rows.find((r) => r.email === email);
  });

  onMount(() => {
    void loadAsk().then((a) => (ask = a));
    let unsub = () => {};
    void loadStats().then((s) => (stats = s));
    (async () => {
      try {
        api = await getApi();
        unsub = api.subscribe((s) => { app = s; pinVerified = true; });
        const [s, list] = await Promise.all([
          api.send({ type: 'getState' }),
          api.send({ type: 'listServices' }),
        ]);
        app = s;
        services = list;
      } catch (e) {
        loadError = errorText(e);
      }
    })();
    return () => unsub();
  });

  async function resetStats() {
    if (!confirm(t('options.resetStatsConfirm'))) return;
    stats = { ...EMPTY_STATS };
    await saveStats(stats);
  }

  async function save(patch: Partial<Prefs>, optimistic = true): Promise<boolean> {
    if (!app || !api) return false;
    if (optimistic) app = { ...app, prefs: { ...app.prefs, ...patch } };
    if (import.meta.env.BROWSER === 'safari') pinVerified = false;
    try {
      await api.send({ type: 'savePrefs', patch });
      if (import.meta.env.BROWSER === 'safari') {
        app = await api.send({ type: 'getState' });
        pinVerified = true;
      }
      return true;
    } catch (e) {
      if (import.meta.env.BROWSER === 'safari') pinVerified = false;
      const text = errorText(e);
      if ('pinEnabled' in patch) pinSaveError = text;
      else notice = { kind: 'error', text };
      return false;
    }
  }

  async function togglePin(enabled: boolean) {
    savingPin = true;
    pinSaveError = '';
    try {
      await save({ pinEnabled: enabled }, false);
    } finally {
      savingPin = false;
    }
  }

  function setMeta(email: string, patch: { label?: string; color?: LabelColor }) {
    if (!app) return;
    const next = { ...(app.prefs.meta[email] ?? {}), ...patch };
    if (patch.label !== undefined) {
      const l = cleanLabel(patch.label).trim();
      if (l) next.label = l;
      else delete next.label;
    }
    void save({ meta: { ...app.prefs.meta, [email]: next } });
  }

  function onLabel(email: string, value: string) {
    drafts[email] = value;
    clearTimeout(labelTimers.get(email));
    labelTimers.set(
      email,
      setTimeout(() => setMeta(email, { label: value }), 400),
    );
  }

  /** Blur: save now, then show the saved (trimmed) label again. */
  function commitLabel(email: string) {
    const value = drafts[email];
    if (value === undefined) return;
    clearTimeout(labelTimers.get(email));
    labelTimers.delete(email);
    delete drafts[email];
    if (cleanLabel(value).trim() !== (app?.prefs.meta[email]?.label ?? '')) setMeta(email, { label: value });
  }

  function toggleService(id: string, on: boolean) {
    if (!app) return;
    const set = new Set(app.prefs.disabledServices);
    if (on) set.delete(id);
    else set.add(id);
    void save({ disabledServices: [...set] });
  }

  function setServiceDefault(id: string, email: string) {
    if (!app) return;
    const next = { ...app.prefs.serviceDefaults };
    if (email) next[id] = email;
    else delete next[id];
    void save({ serviceDefaults: next });
  }

  function download() {
    if (!app) return;
    const blob = new Blob([exportPrefs(app.prefs)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uzero-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice = { kind: 'ok', text: t('backup.exported') };
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 200_000) {
      notice = { kind: 'error', text: t('backup.tooLarge') };
      return;
    }
    const res = parsePrefs(await file.text());
    if (!res.ok) {
      notice = { kind: 'error', text: res.error };
      return;
    }
    // Importing never turns Pin on (or off): that stays the user's call on this computer.
    const { pinEnabled: _keep, ...imported } = res.prefs;
    if (!(await save(imported, false))) return;
    const done = t('backup.imported', { count: res.prefs.order.length });
    // Two whole sentences, each translated on its own.
    notice = { kind: 'ok', text: res.skipped ? `${done} ${t('backup.skipped', { count: res.skipped })}` : done };
  }

  function short(email: string) {
    const r = rows.find((x) => x.email === email);
    return r?.meta.label ? t('options.labelWithEmail', { label: r.meta.label, email }) : email;
  }
</script>

<header class="appbar">
  <img src="/icon/32.png" alt="" width="24" height="24" />
  <span>Uzero</span>
</header>

<main class="page">
  <h1>{t('options.title')}</h1>

  {#if import.meta.env.BROWSER === 'safari'}
    <aside class="card pad small" aria-label={t('safari.limitationLabel')}>
      <p>{safariPrivateLimitation()}</p>
      {#if app?.pinError}<p class="error" role="status">{pinErrorText(app.pinError, app.pinErrorParams)}</p>{/if}
    </aside>
  {/if}

  <LanguageCard where="Settings" />

  {#if loadError}
    <div class="card pad" role="alert">
      <p class="error">{t('options.loadError', { detail: loadError })}</p>
    </div>
  {:else if !app}
    <p class="muted center" aria-busy="true">{t('options.loading')}</p>
  {:else}
    <section class="card" aria-labelledby="h-accounts">
      <div class="card-head">
        <h2 id="h-accounts">{t('options.accountsHeading')}</h2>
        <p>{t('options.accountsIntro')}</p>
      </div>

      {#if rows.length === 0}
        <p class="pad muted">{t('options.noAccounts')}</p>
      {:else}
        <ol class="accounts">
          {#each rows as r (r.email)}
            {@const tone = toneOf(r)}
            <li class="acct" class:inactive={r.inactive}>
              <span class="slot" aria-hidden="true">{formatNumber(r.slot)}</span>
              <Avatar
                name={r.name}
                email={r.email}
                photo={r.account?.photo}
                {tone}
                dim={r.inactive}
              />
              <div class="who">
                <span class="name">{r.name}</span>
                <span class="email">{r.inactive ? t('options.emailSignedOut', { email: r.email }) : r.email}</span>
              </div>
              <label class="label-field">
                <span class="sr-only">{t('options.labelFor', { email: r.email })}</span>
                <input
                  class="field"
                  type="text"
                  value={drafts[r.email] ?? r.meta.label ?? ''}
                  maxlength={LABEL_MAX}
                  placeholder={t('options.labelPlaceholder')}
                  oninput={(e) => onLabel(r.email, (e.currentTarget as HTMLInputElement).value)}
                  onblur={() => commitLabel(r.email)}
                />
              </label>
              <div class="color-field" style:--tone={toneStyle(tone)}>
                <label>
                  <span class="sr-only">{t('options.colorFor', { email: r.email })}</span>
                  <span class="dot" aria-hidden="true"></span>
                  <select
                    class="field"
                    value={tone}
                    onchange={(e) => {
                      const color = e.currentTarget.value;
                      if (isPresetColor(color)) setMeta(r.email, { color });
                    }}
                  >
                    {#if isCustomColor(tone)}<option value={tone} disabled>{t('colors.custom')}</option>{/if}
                    {#each LABEL_COLORS as c (c)}
                      <option value={c}>{COLOR_NAMES[c]}</option>
                    {/each}
                  </select>
                </label>
                <ColorPicker
                  value={tone}
                  label={t('options.customColorFor', { email: r.email })}
                  onchange={(color) => setMeta(r.email, { color })}
                />
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </section>

    <section class="card" aria-labelledby="h-pin">
      <div class="card-head">
        <h2 id="h-pin">{t('options.pinHeading')}</h2>
        <p>
          {first ? t('options.pinIntroWithDefault', { account: short(first.email) }) : t('options.pinIntro')}
        </p>
      </div>

      <div class="pin-row">
        <div>
          <span class="strong" id="pin-l">{t('options.pinDefault')}</span>
          <span class="muted small" id="pin-d">
            {pinAttention ?? (app.prefs.pinEnabled ? t('options.pinOnHint') : t('options.pinOffHint'))}
          </span>
          <span class="error small" id="pin-save-error" role="status">{pinSaveError}</span>
        </div>
        <Toggle
          checked={app.prefs.pinEnabled}
          disabled={savingPin}
          label={t('options.pinDefault')}
          describedby="pin-d pin-save-error"
          onchange={togglePin}
        />
      </div>

      <div class="pin-search">
        <label class="small">
          {t('options.pinSearch')}
          <input class="field" type="search" bind:value={pinQuery} autocomplete="off" spellcheck={false} />
        </label>
        <p class="pin-search-status muted small" role="status">{noPinMatches ? t('options.pinSearchEmpty') : ''}</p>
      </div>

      <table class="services" class:off={!app.prefs.pinEnabled} hidden={noPinMatches}>
        <thead>
          <tr>
            <th scope="col">{t('options.colApp')}</th>
            <th scope="col">{t('options.colOpensAs')}</th>
            <th scope="col" class="r">{t('options.colPin')}</th>
          </tr>
        </thead>
        <tbody>
          {#each pinServices as s (s.id)}
            {@const on = !app.prefs.disabledServices.includes(s.id)}
            {@const picked = app.prefs.serviceDefaults[s.id]}
            <tr class:disabled={!on}>
              <th scope="row">{s.name}</th>
              <td>
                <select
                  class="field"
                  aria-label={t('options.serviceOpensAs', { service: s.name })}
                  value={app.prefs.serviceDefaults[s.id] ?? ''}
                  disabled={!on}
                  onchange={(e) => setServiceDefault(s.id, (e.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="">{first ? t('options.defaultOptionWith', { account: first.meta.label ?? first.email }) : t('options.defaultOption')}</option>
                  {#each active as r (r.email)}
                    <option value={r.email}>{r.meta.label ? t('options.accountOption', { label: r.meta.label, email: r.email }) : r.email}</option>
                  {/each}
                  {#if picked && !active.some((r) => r.email === picked)}
                    <option value={picked}>{t('options.signedOutOption', { email: picked })}</option>
                  {/if}
                </select>
              </td>
              <td class="r">
                <Toggle checked={on} label={t('options.pinService', { service: s.name })} onchange={(v) => toggleService(s.id, v)} />
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>

    {#if import.meta.env.BROWSER === 'safari'}
      <section class="card" aria-labelledby="h-guide">
        <div class="card-head">
          <h2 id="h-guide">{t('safari.guideHeading')}</h2>
          <p>{t('safari.guideIntro')}</p>
        </div>
        <div class="pad">
          <label>
            {t('safari.guideLocation')}
            <select
              value={app.prefs.safariGuideMode}
              onchange={(e) => void save({ safariGuideMode: e.currentTarget.value === 'overlay' ? 'overlay' : 'window' })}
            >
              <option value="window">{t('safari.guideWindow')}</option>
              <option value="overlay">{t('safari.guideOverlay')}</option>
            </select>
          </label>
        </div>
      </section>
    {/if}

    <ShortcutCard />

    <section class="card stats" aria-labelledby="h-stats">
      <div class="card-head">
        <h2 id="h-stats">{t('options.statsHeading')}</h2>
        <p>{t('options.statsIntro')}</p>
      </div>
      {#if statList.length}
        <dl>
          {#each statList as row (row.id)}
            <div>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          {/each}
        </dl>
        <div class="actions">
          <button type="button" class="btn btn-text" onclick={resetStats}>{t('options.statsReset')}</button>
        </div>
      {:else}
        <p class="pad muted empty">{t('options.statsEmpty')}</p>
      {/if}
    </section>

    <section class="card" aria-labelledby="h-backup">
      <div class="card-head">
        <h2 id="h-backup">{t('backup.heading')}</h2>
        <p>{t('backup.intro')}</p>
      </div>
      <div class="actions">
        <button type="button" class="btn btn-outlined" onclick={download}>{t('backup.export')}</button>
        <button type="button" class="btn btn-outlined" onclick={() => fileInput?.click()}>
          {t('backup.import')}
        </button>
        <input
          bind:this={fileInput}
          class="sr-only"
          type="file"
          accept="application/json,.json"
          tabindex="-1"
          aria-hidden="true"
          onchange={onFile}
        />
      </div>
      {#if notice}
        <p class="notice" class:error={notice.kind === 'error'} role="status">{notice.text}</p>
      {/if}
    </section>

    <section class="card" aria-labelledby="h-feedback">
      <div class="card-head">
        <h2 id="h-feedback">{t('options.feedbackHeading')}</h2>
        <p>{stars && !safariBuild ? t('options.feedbackRated', { stars }) : t('options.feedbackAsk')}</p>
      </div>
      {#if !safariBuild}
        <div class="rate">
          <Stars value={stars} label={t('options.rateUzero')} onpick={pickStars} />
        </div>
      {/if}
      <div class="actions">
        {#if path === 'review' && reviewUrl}
          <a class="btn btn-filled" href={reviewUrl} target="_blank" rel="noreferrer">{t('options.writeReview')}</a>
          <a class="btn btn-outlined" href={feedbackUrl} target="_blank" rel="noreferrer">{t('options.sendFeedback')}</a>
        {:else if path === 'feedback'}
          <a class="btn btn-filled" href={feedbackUrl} target="_blank" rel="noreferrer">{t('options.sendFeedback')}</a>
        {:else}
          <a class="btn btn-outlined" href={feedbackUrl} target="_blank" rel="noreferrer">{t('options.sendFeedback')}</a>
        {/if}
        {#if featureUrl}
          <a class="btn btn-outlined" href={featureUrl} target="_blank" rel="noreferrer">{t('options.suggestFeature')}</a>
        {/if}
      </div>
    </section>

    <section class="card how" aria-labelledby="h-how">
      <div class="card-head">
        <h2 id="h-how">{t('options.howHeading')}</h2>
      </div>
      <dl>
        <div>
          <dt>{t('options.howOrderTerm')}</dt>
          <dd>{t('options.howOrder')}</dd>
        </div>
        <div>
          <dt>{t('options.howSwitchTerm')}</dt>
          <dd>{t('options.howSwitch')}</dd>
        </div>
        <div>
          <dt>{t('options.howPinTerm')}</dt>
          <dd>{t('options.howPin')}</dd>
        </div>
        <div>
          <dt>{t('options.howReorderTerm')}</dt>
          <dd>{t('options.howReorder', { first: '/u/0', second: '/u/1' })}</dd>
        </div>
        <div>
          <dt>{t('options.howPrivacyTerm')}</dt>
          <dd>{t('options.howPrivacy')}</dd>
        </div>
      </dl>
    </section>
  {/if}
  <SiteLinks />
</main>

<style>
  .appbar {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 64px;
    padding: 0 24px;
    font-size: 18px;
    line-height: 24px;
    color: var(--on-surface-variant);
  }
  .appbar img {
    display: block;
    border-radius: 6px;
  }

  .page {
    max-width: 720px;
    margin: 0 auto;
    padding: 8px 24px 80px;
  }
  h1 {
    margin: 16px 0 32px;
    font-size: 28px;
    font-weight: 400;
    line-height: 36px;
    text-align: center;
  }

  .card {
    margin-bottom: 16px;
    border-radius: var(--r-xl);
    background: var(--surface-container);
    padding: 8px 0;
  }
  .pad {
    padding: 16px 24px;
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
  .card-head p {
    margin: 4px 0 0;
    color: var(--on-surface-variant);
    max-width: 62ch;
  }
  .muted {
    color: var(--on-surface-variant);
  }
  .center {
    text-align: center;
  }
  .small {
    font-size: var(--t-sm);
    line-height: 16px;
  }
  .error {
    margin: 0;
    color: var(--error);
  }

  /* Accounts ------------------------------------------------------------ */
  .accounts {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .acct {
    display: grid;
    grid-template-columns: 16px 32px minmax(0, 1fr) 160px 184px;
    align-items: center;
    gap: 16px;
    min-height: 64px;
    padding: 8px 24px;
    border-top: 1px solid var(--outline-variant);
  }
  .slot {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .who {
    display: grid;
    min-width: 0;
  }
  .name {
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .email {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
    line-height: 16px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .inactive .name {
    color: var(--on-surface-variant);
    font-weight: 400;
  }
  .color-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
  }
  .color-field label {
    position: relative;
    display: block;
  }
  .color-field .dot {
    position: absolute;
    left: 12px;
    top: 50%;
    margin-top: -4px;
    pointer-events: none;
  }
  .color-field select {
    padding-left: 30px;
  }

  /* Pin ----------------------------------------------------------------- */
  .pin-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 24px;
    border-top: 1px solid var(--outline-variant);
  }
  .pin-row > div {
    display: grid;
  }
  .strong {
    font-weight: 500;
  }

  .pin-search {
    padding: 4px 24px 12px;
  }
  .pin-search > label {
    display: grid;
    gap: 4px;
  }
  .pin-search-status {
    margin: 0;
  }
  .pin-search-status:not(:empty) {
    margin-top: 12px;
  }

  .services {
    width: 100%;
    border-collapse: collapse;
  }
  .services th,
  .services td {
    padding: 8px 12px;
    text-align: left;
  }
  .services th:first-child {
    padding-left: 24px;
  }
  .services .r {
    padding-right: 24px;
    text-align: right;
    width: 96px;
  }
  .services thead th {
    padding-top: 12px;
    padding-bottom: 4px;
    font-size: var(--t-sm);
    font-weight: 500;
    color: var(--on-surface-variant);
    border-top: 1px solid var(--outline-variant);
  }
  .services tbody th {
    font-weight: 400;
    width: 34%;
  }
  .services tbody tr + tr {
    border-top: 1px solid var(--outline-variant);
  }
  .services tr.disabled th {
    color: var(--on-surface-variant);
  }
  .services select {
    height: 36px;
    border: 0;
    border-radius: var(--r-sm);
    background-color: var(--surface);
  }
  .services.off tbody {
    opacity: 0.6;
  }

  .empty {
    margin: 0;
    padding-top: 0;
  }

  /* Feedback ------------------------------------------------------------ */
  .rate {
    padding: 0 18px 4px;
  }

  /* Backup -------------------------------------------------------------- */
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    padding: 4px 24px 16px;
  }
  .notice {
    margin: 0;
    padding: 0 24px 16px;
    color: var(--on-surface-variant);
  }
  .notice.error {
    color: var(--error);
  }

  /* Activity ------------------------------------------------------------ */
  .stats dl {
    margin: 0;
  }
  .stats dl > div {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 24px;
    border-top: 1px solid var(--outline-variant);
  }
  .stats dd {
    color: var(--on-surface);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .stats .actions {
    padding-top: 8px;
  }

  /* How it works -------------------------------------------------------- */
  .how dl {
    margin: 0;
  }
  .how dl > div {
    display: grid;
    grid-template-columns: 160px 1fr;
    gap: 16px;
    padding: 14px 24px;
    border-top: 1px solid var(--outline-variant);
  }
  dt {
    font-weight: 500;
  }
  dd {
    margin: 0;
    color: var(--on-surface-variant);
    max-width: 60ch;
  }

  @media (max-width: 680px) {
    .page {
      padding: 0 16px 60px;
    }
    .appbar {
      padding: 0 16px;
    }
    .acct {
      grid-template-columns: 16px 32px minmax(0, 1fr);
      padding: 12px 16px;
    }
    .label-field,
    .color-field {
      grid-column: 3;
    }
    .card-head,
    .pin-row,
    .pin-search,
    .how dl > div,
    .stats dl > div {
      padding-left: 16px;
      padding-right: 16px;
    }
    .how dl > div {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }
</style>
