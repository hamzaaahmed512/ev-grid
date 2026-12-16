import { commerceVisible } from './commerce-visibility';

const allModules = [
  { id: 'charging', label: 'Charging', href: '/?section=Find%20Chargers' },
  { id: 'marketplace', label: 'Marketplace', href: '/marketplace' },
  { id: 'services', label: 'Services', href: '/services' },
] as const;

export const modules = allModules.filter(module => commerceVisible || module.id === 'charging');

export function moduleLink(module: (typeof modules)[number], isDriver: boolean) {
  return module.id === 'charging' && isDriver
    ? { href: '/dashboard/driver?view=explore', label: 'Driver' }
    : module;
}

export function activeModule(pathname: string, section?: string | null) {
  if (pathname === '/marketplace' || pathname.startsWith('/marketplace/')) return 'marketplace';
  if (pathname === '/services' || pathname.startsWith('/services/')) return 'services';
  if (
    /^\/dashboard\/(driver|bookings|sessions|vehicles|journey|reviews)(\/|$)/.test(pathname) ||
    pathname === '/vehicles' ||
    pathname === '/messages' ||
    (pathname === '/' && section === 'Find Chargers')
  ) return 'charging';
  return undefined;
}
