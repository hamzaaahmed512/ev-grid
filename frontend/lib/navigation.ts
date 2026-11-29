import { accountRoles, type AccountRole } from './roles';
import { workspaceDestinations } from './workspace-preference';

export const publicNavigation = [
  { label: 'Home', href: '/' },
  { label: 'Find Chargers', href: '/?section=Find%20Chargers' },
  { label: 'How It Works', href: '/?section=How%20It%20Works' },
] as const;
export const savedStationsHref = '/dashboard/driver?view=saved';
export const dashboardLabels: Record<AccountRole, string> = { driver: 'Driver dashboard', host: 'Host dashboard', station_operator: 'Station dashboard', admin: 'Admin panel' };

export function authorizedDashboards(roles: readonly string[]) {
  return accountRoles.filter(role => roles.includes(role)).map(role => ({ role, label: dashboardLabels[role], href: workspaceDestinations[role] }));
}
export function dashboardDestination(roles: readonly string[], preferred?: string | null) {
  const links = authorizedDashboards(roles);
  return links.find(link => link.href === preferred)?.href || links.find(link => link.role === 'driver')?.href || links[0]?.href || null;
}
export function avatarSource(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')) return value;
  try { const url = new URL(value); if (url.protocol === 'https:') return url.href; } catch { /* Show initials when no usable image is available. */ }
}
export type NavigationUpdate = { id: number; application_id?: string; status?: string; href?: string; read_at?: string | null; message: string; created_at: string };
export type NavigationData = { userId: string; roles: AccountRole[]; applicationCount: number | null; updates: NavigationUpdate[]; updatesUnavailable: boolean; unread?: number };
