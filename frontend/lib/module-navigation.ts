export const modules = [
  { id: 'charging', label: 'Charging', href: '/?section=Find%20Chargers' },
] as const;

export function moduleLink(module: (typeof modules)[number], isDriver: boolean) {
  return module.id === 'charging' && isDriver
    ? { href: '/dashboard/driver?view=explore', label: 'Driver' }
    : module;
}

export function activeModule(pathname: string, section?: string | null) {
  if (
    /^\/dashboard\/(driver|bookings|sessions|vehicles|journey|reviews)(\/|$)/.test(pathname) ||
    pathname === '/vehicles' ||
    pathname === '/messages' ||
    (pathname === '/' && section === 'Find Chargers')
  ) return 'charging';
  return undefined;
}
