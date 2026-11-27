import { describe, expect, it } from 'vitest';
import {
  ASK_MAX_DISMISSALS,
  ASK_SNOOZE_MS,
  defaultShareText,
  reviewLabel,
  EMPTY_ASK,
  detectStore,
  dismiss,
  rate,
  route,
  sanitizeAsk,
  shareLinks,
  shouldAsk,
} from './ask';

const DAY = 24 * 60 * 60 * 1000;

describe('shouldAsk', () => {
  it('asks a new user', () => {
    expect(shouldAsk(EMPTY_ASK, 0)).toBe(true);
  });
  it('never asks again after a rating', () => {
    expect(shouldAsk(rate(EMPTY_ASK, 2), 0)).toBe(false);
    expect(shouldAsk(rate(EMPTY_ASK, 5), 10_000 * DAY)).toBe(false);
  });
  it('waits out the snooze after "Not now"', () => {
    const s = dismiss(EMPTY_ASK, 1000);
    expect(shouldAsk(s, 1000 + DAY)).toBe(false);
    expect(shouldAsk(s, 1000 + ASK_SNOOZE_MS)).toBe(true);
  });
  it('stops for good after the last "Not now"', () => {
    let s = EMPTY_ASK;
    for (let i = 0; i < ASK_MAX_DISMISSALS; i++) s = dismiss(s, 0);
    expect(shouldAsk(s, 100 * ASK_SNOOZE_MS)).toBe(false);
  });
});

describe('route', () => {
  it('sends 4 and 5 to the store, 1 to 3 to the form', () => {
    expect([1, 2, 3, 4, 5].map(route)).toEqual(['feedback', 'feedback', 'feedback', 'review', 'review']);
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
