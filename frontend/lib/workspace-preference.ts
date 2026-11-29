import { portalRole, type AccountRole } from './roles';
export const workspaceDestinations = { driver: '/dashboard/driver', host: '/dashboard/host', station_operator: '/dashboard/station', admin: '/admin/applications' };
export function preferredWorkspace(_userId: string | number, roles: AccountRole[]): string | null {
  const role = portalRole(roles);
  return role ? workspaceDestinations[role] : null;
}
