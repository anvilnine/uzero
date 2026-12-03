<script lang="ts">
  import { t, type MessageKey } from '../lib/i18n';
  import { UPDATES_URL, submitUpdatesSignup, type SignupResult } from '../lib/signup';

  const browserName = import.meta.env.BROWSER;
  const requestPermission = browserName !== 'safari' && typeof browser !== 'undefined' &&
    browser.runtime?.id && browser.permissions?.request
    ? browser.permissions.request.bind(browser.permissions)
    : undefined;

  const messages: Record<SignupResult, MessageKey> = {
    invalid: 'signup.invalid',
    fallback: 'signup.permission',
    error: 'signup.error',
    new: 'signup.success',
    already: 'signup.duplicate',
  };
  let pending = $state(false);
  let result = $state<SignupResult | null>(null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;

    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    pending = true;
    result = null;
    result = await submitUpdatesSignup(String(data.get('email') ?? ''), data.has('newsletter'), browserName, requestPermission);
    if (result === 'new' || result === 'already' || result === 'fallback') form.reset();
    pending = false;
  }
</script>

<section class="signup-card" aria-labelledby="h-signup">
  <h2 id="h-signup">{t('signup.title')}</h2>
  <p>{t('signup.description')}</p>
  {#if requestPermission && result !== 'fallback'}
    <form onsubmit={submit} novalidate>
      <label class="email">
        {t('signup.email')}
        <input type="email" name="email" autocomplete="off" maxlength="254" required aria-invalid={result === 'invalid'} disabled={pending} />
      </label>
      <label class="newsletter">
        <input type="checkbox" name="newsletter" disabled={pending} />
        {t('signup.newsletter')}
      </label>
      <button class="btn btn-filled" type="submit" disabled={pending}>
        {pending ? t('signup.submitting') : t('signup.submit')}
      </button>
    </form>
  {/if}
  <div class="status" role="status">
    {#if result}
      <p class:error={result === 'invalid' || result === 'error'}>{t(messages[result])}</p>
    {/if}
  </div>
  {#if !requestPermission || result === 'fallback' || result === 'error'}
    <a class="btn btn-outlined" href={UPDATES_URL} target="_blank" rel="noreferrer">{t('signup.hosted')}</a>
  {/if}
</section>

<style>
  .signup-card {
    display: grid;
    justify-items: start;
    gap: 12px;
    padding: 18px 24px;
    border: 1px solid var(--outline-variant);
    border-radius: var(--r-lg);
    background: var(--surface-container);
  }
  h2, p {
    margin: 0;
  }
  h2 {
    font-size: var(--t-lg);
    font-weight: 500;
  }
  p, label {
    color: var(--on-surface-variant);
    font-size: var(--t-sm);
  }
  form {
    display: grid;
    justify-items: start;
    gap: 12px;
    width: 100%;
  }
  .email {
    display: grid;
    gap: 6px;
    width: min(100%, 360px);
  }
  input[type='email'] {
    width: 100%;
    min-height: 40px;
    padding: 8px 12px;
    border: 1px solid var(--outline-variant);
    border-radius: var(--r-sm);
    background: var(--surface);
    color: var(--on-surface);
    font: inherit;
  }
  input[type='email'][aria-invalid='true'] {
    border-color: var(--error);
  }
  .error {
    color: var(--error);
  }
  .newsletter {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .newsletter input {
    margin: 2px 0 0;
    accent-color: var(--primary);
  }
  .status:empty {
    position: absolute;
  }
</style>
