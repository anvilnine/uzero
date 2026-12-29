import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SERVICES } from '../lib/services';
import { DEFAULT_PREFS, type Account, type AccountMeta, type AppState } from '../lib/types';
import { canOfferPin, samePinOrder, autoTone, toneOf, toneStyle, cleanLabel, lineup, readCache, writeCache, COLOR_NAMES, LABEL_COLORS } from './model';

const acct = (email: string, index: number, o: Partial<Account> = {}): Account => ({
  email, name: '', photo: '', index, signedOut: index < 0, ...o,
});

describe('lineup', () => {
  it('follows your order, then appends accounts Google knows that you haven’t placed', () => {
    const rows = lineup({
      accounts: [acct('a@x.com', 0, { name: 'Ana' }), acct('b@x.com', 1), acct('new@x.com', 2), acct('out@x.com', -1)],
      prefs: { ...DEFAULT_PREFS, order: ['b@x.com', 'gone@x.com', 'a@x.com'], meta: { 'b@x.com': { label: 'Work' } } },
    });
    expect(rows.map((r) => [r.email, r.slot, r.inactive])).toEqual([
      ['b@x.com', 1, false],
      ['gone@x.com', 2, true],
      ['a@x.com', 3, false],
      ['new@x.com', 4, false],
      ['out@x.com', 5, true],
    ]);
    expect(rows[0]).toMatchObject({ meta: { label: 'Work' }, name: 'b' });
    expect(rows[1]?.account).toBeNull();
    expect(rows[2]?.name).toBe('Ana');
  });
});

describe('offering Pin after a move', () => {
  const a = acct('leaf.demo@uzero.app', 0);
  const b = acct('fern.demo@critalarm.app', 1);
  const out = acct('seed.demo@mobrev.app', -1);
  const state: AppState = {
    accounts: [a, b, out],
    prefs: { ...DEFAULT_PREFS, order: [out.email, b.email, a.email] },
    status: { kind: 'ok', at: 1 },
    wizard: null,
  };

  it('skips signed-out rows and only offers a change to where links open', () => {
    expect(canOfferPin(state)).toBe(true);
    expect(canOfferPin({ ...state, accounts: [a, out] })).toBe(false);
    expect(canOfferPin({ ...state, accounts: [b, out] })).toBe(false);
    expect(canOfferPin({ ...state, prefs: { ...state.prefs, pinEnabled: true } })).toBe(false);
    expect(canOfferPin({ ...state, prefs: { ...state.prefs, order: [a.email, b.email] } })).toBe(false);
  });

  it('rejects a different saved order or first signed-in account before enabling Pin', () => {
    expect(samePinOrder(state, structuredClone(state))).toBe(true);
    expect(samePinOrder(state, { ...state, prefs: { ...state.prefs, order: [out.email, a.email, b.email] } })).toBe(false);
    expect(samePinOrder(state, { ...state, accounts: [a, out] })).toBe(false);
  });

  it('respects disabled services and signed-in overrides', () => {
    expect(canOfferPin({ ...state, prefs: { ...state.prefs, disabledServices: SERVICES.map((s) => s.id) } })).toBe(false);
    const disabledServices = SERVICES.filter((s) => s.id !== 'gmail').map((s) => s.id);
    const prefs = { ...state.prefs, disabledServices, serviceDefaults: { gmail: a.email } };
    expect(canOfferPin({ ...state, prefs })).toBe(false);
    expect(canOfferPin({ ...state, prefs: { ...prefs, serviceDefaults: { gmail: out.email } } })).toBe(true);
  });

  it('waits for verified account access and a finished guide', () => {
    expect(canOfferPin({ ...state, status: { kind: 'error', message: 'offline', at: 2 } })).toBe(false);
    expect(canOfferPin(state, true)).toBe(false);
    expect(canOfferPin({ ...state, pinError: 'safari.pinPausedPrivate' }, true)).toBe(false);
    expect(canOfferPin({ ...state, pinError: null }, true)).toBe(true);
    const wizard = { startedAt: 1, completed: [], current: 0, queue: state.prefs.order };
    for (const phase of ['confirm', 'signing-out', 'signing-in', 'error'] as const) {
      expect(canOfferPin({ ...state, wizard: { ...wizard, phase } })).toBe(false);
    }
  });
});

describe('cleanLabel', () => {
  it('drops control and bidi characters but keeps spaces while typing', () => {
    expect(cleanLabel(' Wo‮rk\u0000 ')).toBe(' Work ');
    expect(cleanLabel('x'.repeat(30))).toHaveLength(24);
  });
});

describe('toneOf', () => {
  it('uses the saved custom color or preset before the automatic tone', () => {
    const email = 'a@x.com';
    expect(toneOf({ email, meta: { color: '#5fac12' } })).toBe('#5fac12');
    expect(toneOf({ email, meta: { color: 'teal' } })).toBe('teal');
    expect(toneOf({ email, meta: {} })).toBe(autoTone(email));
  });

  it('uses the automatic tone when the saved color is unsafe to render', () => {
    const email = 'a@x.com';
    const meta: AccountMeta = { color: '#abcdef; color: red' };
    expect(toneOf({ email, meta })).toBe(autoTone(email));
  });
});

describe('toneStyle', () => {
  it('uses custom RGB directly and resolves presets through the theme', () => {
    expect(toneStyle('#5fac12')).toBe('#5fac12');
    expect(toneStyle('teal')).toBe('var(--tone-teal)');
    expect(toneStyle('#5fac12; color: red')).toBe('var(--tone-slate)');
  });
});

describe('paint cache', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const state: AppState = {
    accounts: [acct('a@x.com', 0, { photo: 'https://lh3.googleusercontent.com/a/x' })],
    prefs: { ...DEFAULT_PREFS, order: ['a@x.com'], meta: { 'a@x.com': { label: 'Me', color: 'blue' } } },
    status: { kind: 'ok', at: 1 },
    wizard: null,
  };

  it('round-trips accounts and prefs, never status or wizard', () => {
    writeCache({ ...state, wizard: { phase: 'signing-in', queue: [], current: 0, completed: [], startedAt: 0 } });
    expect(readCache()).toEqual({ ...state, status: { kind: 'idle' }, wizard: null });
  });

  it('keeps custom colors in the cached preferences', () => {
    const prefs: AppState['prefs'] = { ...state.prefs, meta: { 'a@x.com': { color: '#76abcd' } } };
    writeCache({ ...state, prefs });
    expect(readCache()?.prefs.meta).toEqual({ 'a@x.com': { color: '#76abcd' } });
  });

  it('drops photos that are not on Google’s image hosts', () => {
    store.set(
      'uzero:last-state',
      JSON.stringify({ ...state, accounts: [acct('a@x.com', 0, { photo: 'https://evil.example.com/p.png' })] }),
    );
    expect(readCache()?.accounts[0]?.photo).toBe('');
  });

  it('ignores and removes anything that does not look like what it wrote', () => {
    for (const bad of [
      { accounts: [], prefs: state.prefs },
      { accounts: [{ email: 'a@x.com' }], prefs: state.prefs },
      { accounts: state.accounts, prefs: { ...state.prefs, pinEnabled: 'yes' } },
      { accounts: state.accounts, prefs: { ...state.prefs, meta: { 'a@x.com': { color: 'neon' } } } },
      { accounts: state.accounts, prefs: { ...state.prefs, meta: { 'a@x.com': { color: '#76abcd\n' } } } },
    ]) {
      store.set('uzero:last-state', JSON.stringify(bad));
      expect(readCache()).toBeNull();
      expect(store.has('uzero:last-state')).toBe(false);
    }
    store.set('uzero:last-state', '{not json');
    expect(readCache()).toBeNull();
  });

  it('forgets everything once no accounts are left', () => {
    writeCache(state);
    writeCache({ ...state, accounts: [] });
    expect(store.size).toBe(0);
  });
});

describe('COLOR_NAMES', () => {
  it('names every label color in the current language', () => {
    expect(COLOR_NAMES.teal).toBe('Teal');
    expect(LABEL_COLORS.every((c) => COLOR_NAMES[c].length > 0)).toBe(true);
  });
});
