import { pinEmail } from '../lib/accounts';
import type { Account, Prefs, ServiceInfo } from '../lib/types';

export function filterPinServices(
  services: readonly ServiceInfo[],
  prefs: Pick<Prefs, 'disabledServices' | 'order' | 'serviceDefaults'>,
  accounts: readonly Account[],
  query: string,
): ServiceInfo[] {
  const term = query.trim().toLowerCase();
  return services.filter((service) => {
    if (service.switchOnly) return false;
    if (service.name.toLowerCase().includes(term)) return true;
    if (prefs.disabledServices.includes(service.id)) return false;
    return pinEmail(prefs, accounts, service.id)?.toLowerCase().includes(term) ?? false;
  });
}
