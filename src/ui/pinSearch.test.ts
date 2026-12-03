import { describe, expect, it } from 'vitest';
import { SERVICES, toServiceInfo } from '../lib/services';
import { DEFAULT_PREFS, type Account } from '../lib/types';
import { filterPinServices } from './pinSearch';

const services = SERVICES.filter((service) => ['gmail', 'calendar', 'drive', 'play-store'].includes(service.id))
  .map(toServiceInfo);
const account = (email: string, index: number): Account => ({
  email, name: '', photo: '', index, signedOut: index < 0,
});
const accounts = [account('work@uzero.app', 0), account('home@uzero.app', 1), account('old@uzero.app', -1)];
const prefs = {
  ...DEFAULT_PREFS,
  pinEnabled: false,
  order: ['home@uzero.app', 'work@uzero.app'],
  serviceDefaults: { calendar: 'work@uzero.app', drive: 'old@uzero.app' },
};

describe('filterPinServices', () => {
  it('matches part of a service name regardless of case or surrounding space', () => {
    expect(filterPinServices(services, prefs, accounts, '  aLeNd  ').map((s) => s.id)).toEqual(['calendar']);
  });

  it('finds a signed-in override by email with the master switch off', () => {
    expect(filterPinServices(services, prefs, accounts, 'WORK@').map((s) => s.id)).toEqual(['calendar']);
  });

  it('finds the default email for inherited and signed-out overrides', () => {
    expect(filterPinServices(services, prefs, accounts, 'home@').map((s) => s.id)).toEqual(['gmail', 'drive']);
  });

  it('omits disabled services from email matches', () => {
    const disabled = { ...prefs, disabledServices: ['calendar'] };
    expect(filterPinServices(services, disabled, accounts, 'work@')).toEqual([]);
  });

  it('can still find a disabled service by name', () => {
    const disabled = { ...prefs, disabledServices: ['calendar'] };
    expect(filterPinServices(services, disabled, accounts, 'calendar').map((s) => s.id)).toEqual(['calendar']);
  });

  it('excludes switch-only services even when their names match', () => {
    expect(filterPinServices(services, prefs, accounts, 'Play Store')).toEqual([]);
  });

  it('shows every Pin service when the query is blank', () => {
    expect(filterPinServices(services, prefs, accounts, '  ').map((s) => s.id)).toEqual(['gmail', 'drive', 'calendar']);
  });

  it('returns no matches for a signed-out override email', () => {
    expect(filterPinServices(services, prefs, accounts, 'old@')).toEqual([]);
  });
});
