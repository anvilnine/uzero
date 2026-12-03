import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_URL,
  REVIEW_URLS,
  defaultShareText,
  reviewLabel,
  EMPTY_ASK,
  detectStore,
  dismiss,
  rate,
  showUpdatesInvite,
  sanitizeAsk,
  shareLinks,
  shouldAsk,
} from './ask';

describe('shouldAsk', () => {
  it('asks a new user', () => {
    expect(shouldAsk(EMPTY_ASK)).toBe(true);
  });
  it('keeps earlier ratings and dismissals and asks only once on reload', () => {
    expect(shouldAsk(rate(EMPTY_ASK, 2))).toBe(false);
    expect(shouldAsk(rate(EMPTY_ASK, 5))).toBe(false);
    expect(shouldAsk(dismiss(EMPTY_ASK, 1000))).toBe(false);
    expect(shouldAsk(sanitizeAsk({ dismissals: 0, shown: true }))).toBe(false);
  });
});

describe('the review and updates links', () => {
  it('offers updates at 4 or 5 and uses stable destinations without attaching the rating', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(showUpdatesInvite)).toEqual([false, false, false, false, true, true, false]);
    expect(REVIEW_URLS).toEqual({
      chrome: 'https://uzero.app/review/chrome',
      edge: 'https://uzero.app/review/edge',
      firefox: 'https://uzero.app/review/firefox',
    });
    expect(FEEDBACK_URL).toBe('https://uzero.app/feedback');
  });
});

describe('sanitizeAsk', () => {
  it('drops bad values', () => {
    expect(sanitizeAsk({ rating: 9, dismissals: -1, dismissedAt: 'x' })).toEqual({ dismissals: 0 });
    expect(sanitizeAsk(null)).toEqual({ dismissals: 0 });
    expect(sanitizeAsk({ rating: 4, dismissals: 1, dismissedAt: 5 })).toEqual({ rating: 4, dismissals: 1, dismissedAt: 5 });
  });
});

describe('detectStore', () => {
  it('tells Edge from Chrome on the Chrome build', () => {
    expect(detectStore('chrome', 'Mozilla/5.0 Chrome/140.0 Safari/537.36')).toBe('chrome');
    expect(detectStore('chrome', 'Mozilla/5.0 Chrome/140.0 Safari/537.36 Edg/140.0')).toBe('edge');
    expect(detectStore('edge', '')).toBe('edge');
    expect(detectStore('firefox', '')).toBe('firefox');
  });
  it('has no store for Safari', () => {
    expect(detectStore('safari', '')).toBeNull();
  });
});

describe('shareLinks', () => {
  it('links to uzero.app on every network', () => {
    for (const l of shareLinks()) expect(decodeURIComponent(l.href)).toContain('https://uzero.app/');
  });
});

describe('text', () => {
  it('uses the English share text and whole-sentence review labels in tests', () => {
    expect(defaultShareText()).toBe('Uzero puts my Google accounts in my order. No more opening links in the wrong account.');
    expect(reviewLabel('chrome')).toBe('Review on the Chrome Web Store');
    expect(reviewLabel('edge')).toBe('Review on the Edge Add-ons');
    expect(reviewLabel('firefox')).toBe('Review on the Firefox Add-ons');
  });
});
