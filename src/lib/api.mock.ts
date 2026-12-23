// Fake background for design review in a plain browser tab.
// Scenarios via query string, e.g. popup.html?mock=error
//   mock = loading | empty | error | confirm | signing-out | signing-in | wrong-account | tab-closed | expired | done | done-ok
//          | signing-in-new (reorder: the sign-in step for an email typed in before starting)
//          | in-progress (popup: a reorder is running)
//   tab  = none (active tab is not a Google page)
import type { Api } from './api';
import { SERVICES, toServiceInfo } from './services';
import { KeyedError, type Account, type AppState, type Prefs, type Request, type WizardState } from './types';
import { reorderQueue } from './wizard';
import { hasFullReorderMatch, loadAsk, saveAsk, shouldAsk } from './ask';

type Listener = (s: AppState) => void;

const ACCOUNTS: Account[] = [
  {
    email: 'mira@uzero.app',
    name: 'Mira Santos',
    photo: '',
    index: 0,
    signedOut: false,
  },
  {
    email: 'eli@anvilnine.com',
    name: 'Eli Navarro',
    photo: '',
    index: 1,
    signedOut: false,
  },
  {
    email: 'lena@critalarm.app',
    name: 'Lena Cruz',
    photo: '',
    index: 2,
    signedOut: false,
  },
  {
    email: 'nia@namescout.app',
    name: 'Nia Reyes',
    photo: '',
    index: 3,
    signedOut: false,
  },
  {
    email: 'river@mobrev.app',
    name: 'River Lim',
    photo: '',
    index: -1,
    signedOut: true,
  },
];

const PREFS: Prefs = {
  order: [
    'eli@anvilnine.com',
    'mira@uzero.app',
    'lena@critalarm.app',
    'nia@namescout.app',
    'river@mobrev.app',
  ],
  meta: {
    'eli@anvilnine.com': { label: 'Work', color: 'blue' },
    'mira@uzero.app': { label: 'Personal', color: 'green' },
    'lena@critalarm.app': { label: 'Support', color: 'orange' },
    'nia@namescout.app': { label: 'Team', color: 'violet' },
  },
  pinEnabled: true,
  serviceDefaults: { youtube: 'mira@uzero.app', photos: 'mira@uzero.app' },
  disabledServices: ['maps'],
  safariGuideMode: 'window',
};

const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const scenario = params.get('mock') ?? '';
const tabNone = params.get('tab') === 'none';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

let state: AppState = {
  accounts: scenario === 'empty' ? [] : clone(ACCOUNTS),
  prefs: scenario === 'empty' ? { ...clone(PREFS), order: [], meta: {} } : clone(PREFS),
  status:
    scenario === 'error'
      ? { kind: 'error', message: 'errors.googleAnswered', params: { status: '503' }, at: Date.now() }
      : { kind: 'ok', at: Date.now() },
  wizard: null,
};

const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  const snap = clone(state);
  for (const fn of listeners) fn(snap);
}

function setWizard(w: WizardState | null) {
  state = { ...state, wizard: w };
  emit();
}

function signedInOrder(): Account[] {
  return state.accounts.filter((a) => !a.signedOut).sort((a, b) => a.index - b.index);
}

function wizardStart(queue: string[]): WizardState {
  return { phase: 'confirm', queue: [...queue], current: 0, completed: [], startedAt: Date.now() };
}

/** Simulate the user signing out, then signing in one account at a time. */
function advance() {
  const w = state.wizard;
  if (!w) return;
  if (w.phase === 'signing-out') {
    state.accounts = state.accounts.map((a) => ({ ...a, index: -1, signedOut: true }));
    setWizard({ ...w, phase: 'signing-in', current: 0 });
    timer = setTimeout(advance, 4200);
    return;
  }
  if (w.phase === 'signing-in') {
    const email = w.queue[w.current]!;
    const nextIndex = signedInOrder().length;
    // A typed-in email shows up in Google's list once it signs in.
    if (!state.accounts.some((a) => a.email === email)) {
      state.accounts = [...state.accounts, { email, name: '', photo: '', index: -1, signedOut: true }];
    }
    state.accounts = state.accounts.map((a) =>
      a.email === email ? { ...a, index: nextIndex, signedOut: false } : a,
    );
    const completed = [...w.completed, email];
    const current = w.current + 1;
    if (current >= w.queue.length) {
      setWizard({ ...w, completed, current, phase: 'done' });
    } else {
      setWizard({ ...w, completed, current });
      timer = setTimeout(advance, 4200);
    }
  }
}

const NEW_EMAIL = 'new@example.com';

/** Before starting, the list holds everyone Google lists, including the signed-out account. */
const startQueue = () => reorderQueue(state.prefs.order, state.accounts);

function presetWizard(): WizardState | null {
  const queue = PREFS.order.slice(0, 4);
  const base = wizardStart(queue);
  switch (scenario) {
    case 'confirm':
      return wizardStart(startQueue());
    case 'signing-out':
      return { ...base, phase: 'signing-out', tabId: 7 };
    case 'signing-in-new': {
      // new@example.com was typed in second; the first account is signed in already.
      const q = [queue[0]!, NEW_EMAIL, ...queue.slice(1)];
      state.accounts = state.accounts.map((a) =>
        a.email === q[0] ? { ...a, index: 0 } : { ...a, index: -1, signedOut: true },
      );
      return { ...wizardStart(q), phase: 'signing-in', current: 1, completed: [q[0]!], added: [NEW_EMAIL], tabId: 7 };
    }
    case 'signing-in':
      state.accounts = state.accounts.map((a) =>
        a.email === queue[0] ? { ...a, index: 0 } : { ...a, index: -1, signedOut: true },
      );
      return { ...base, phase: 'signing-in', current: 1, completed: [queue[0]!], tabId: 7 };
    case 'wrong-account':
      return {
        ...base,
        phase: 'error',
        errorKind: 'wrong-account',
        current: 1,
        completed: [queue[0]!],
        tabId: 7,
        error: 'You signed in as team@namescout.app.',
      };
    case 'tab-closed':
      return { ...base, phase: 'error', errorKind: 'tab-closed', current: 1, completed: [queue[0]!], error: 'The Google tab was closed.' };
    case 'expired':
      return {
        ...base,
        phase: 'error',
        errorKind: 'expired',
        current: 1,
        completed: [queue[0]!],
        tabId: 7,
        error: 'Nothing happened for 30 minutes, so Uzero paused the reorder.',
      };
    case 'done': {
      // Chrome sync pinned the personal account back to the top.
      const finalOrder = [queue[1]!, queue[0]!, queue[2]!, queue[3]!];
      state.accounts = state.accounts.map((a) => {
        const i = finalOrder.indexOf(a.email);
        return { ...a, index: i, signedOut: i < 0 };
      });
      return { ...base, phase: 'done', current: 4, completed: finalOrder, tabId: 7 };
    }
    case 'done-ok': {
      // Every account came back in your order.
      state.accounts = state.accounts.map((a) => {
        const i = queue.indexOf(a.email);
        return { ...a, index: i, signedOut: i < 0 };
      });
      return { ...base, phase: 'done', current: 4, completed: [...queue], tabId: 7 };
    }
    default:
      return null;
  }
}

if (typeof location !== 'undefined' && (location.pathname.includes('reorder') || location.pathname.includes('sidepanel'))) {
  state.wizard = presetWizard() ?? wizardStart(startQueue());
} else if (scenario === 'in-progress') {
  state.wizard = { ...wizardStart(PREFS.order.slice(0, 4)), phase: 'signing-in', current: 1, completed: [PREFS.order[0]!], tabId: 7 };
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function handle(req: Request): Promise<unknown> {
  if (scenario === 'loading') await new Promise(() => {});
  await delay(scenario === 'slow' ? 1200 : 60);
  switch (req.type) {
    case 'getState':
    case 'refresh':
      return clone(state);
    case 'savePrefs': {
      state = { ...state, prefs: { ...state.prefs, ...req.patch } };
      emit();
      return clone(state.prefs);
    }
    case 'switchActiveTab':
      return tabNone ? { ok: false, reason: 'errors.notGooglePage' } : { ok: true };
    case 'openService':
      return { ok: true };
    case 'listServices':
      return SERVICES.map(toServiceInfo);
    case 'activeTabService':
      return tabNone
        ? { serviceId: null, email: null }
        : { serviceId: 'gmail', email: 'mira@uzero.app' };
    case 'claimReorderReview': {
      if (state.wizard?.startedAt !== req.startedAt || !hasFullReorderMatch(state.wizard, state.accounts)) return false;
      const ask = await loadAsk();
      if (!shouldAsk(ask)) return false;
      await saveAsk({ ...ask, shown: true });
      return true;
    }
    case 'wizardOpen': {
      const cur = state.wizard;
      if (cur && (cur.phase === 'signing-out' || cur.phase === 'signing-in' || cur.phase === 'error')) return clone(cur);
      const w = wizardStart(req.queue);
      setWizard(w);
      return w;
    }
    case 'wizardQueue': {
      const w = state.wizard;
      if (!w) throw new KeyedError('errors.noReorder');
      if (w.phase !== 'confirm') return clone(w);
      const known = new Set(state.accounts.map((a) => a.email));
      const added = req.queue.filter((e) => !known.has(e));
      const next: WizardState = { ...w, queue: [...req.queue], added: added.length > 0 ? added : undefined };
      setWizard(next);
      return next;
    }
    case 'wizardBegin': {
      if (!state.wizard) throw new KeyedError('errors.noReorder');
      const w: WizardState = { ...state.wizard, phase: 'signing-out', tabId: 7 };
      setWizard(w);
      if (timer) clearTimeout(timer);
      timer = setTimeout(advance, 2600);
      return w;
    }
    case 'wizardSkip': {
      const w = state.wizard;
      if (!w) throw new KeyedError('errors.noReorder');
      if (timer) clearTimeout(timer);
      const current = w.current + 1;
      const next: WizardState =
        current >= w.queue.length
          ? { ...w, current, phase: 'done', error: undefined, errorKind: undefined }
          : { ...w, current, phase: 'signing-in', error: undefined, errorKind: undefined };
      setWizard(next);
      if (next.phase === 'signing-in') timer = setTimeout(advance, 4200);
      return next;
    }
    case 'wizardRetry': {
      const w = state.wizard;
      if (!w) throw new KeyedError('errors.noReorder');
      const next: WizardState = { ...w, phase: 'signing-in', error: undefined, errorKind: undefined, tabId: 7 };
      setWizard(next);
      if (timer) clearTimeout(timer);
      timer = setTimeout(advance, 4200);
      return next;
    }
    case 'wizardContinue': {
      const w = state.wizard;
      if (!w) throw new KeyedError('errors.noReorder');
      if (w.phase !== 'signing-out') return clone(w);
      // Pretend Chrome sync kept the first account signed in.
      const kept = signedInOrder().slice(0, 1).map((a) => a.email);
      if (timer) clearTimeout(timer);
      const current = Math.max(0, w.queue.findIndex((e) => !kept.includes(e)));
      const next: WizardState = { ...w, phase: 'signing-in', current, completed: kept, kept };
      setWizard(next);
      timer = setTimeout(advance, 4200);
      return next;
    }
    case 'wizardReopen': {
      if (!state.wizard) throw new KeyedError('errors.noReorder');
      const next: WizardState = { ...state.wizard, tabId: 7 };
      setWizard(next);
      return next;
    }
    case 'wizardFocusTab':
      return { ok: !!state.wizard };
    case 'wizardCancel': {
      if (timer) clearTimeout(timer);
      setWizard(null);
      return null;
    }
  }
}

export const mockApi: Api = {
  send: (req) => handle(req) as never,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
