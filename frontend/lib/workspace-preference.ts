import type { AccountRole } from './roles';
export const workspaceDestinations = { driver: '/dashboard/driver', host: '/dashboard/host', station_operator: '/dashboard/station', admin: '/admin/applications' };
export function preferredWorkspace(userId: string | number, roles: AccountRole[]): string | null {
  try {
    const value = localStorage.getItem(`ev-grid.workspace.${userId}`) as AccountRole | null;
    return value && roles.includes(value) && Object.hasOwn(workspaceDestinations, value) ? workspaceDestinations[value] : null;
  } catch { return null; }
}
export function rememberWorkspace(userId: string | number, role: AccountRole) {
  try { localStorage.setItem(`ev-grid.workspace.${userId}`, role); } catch { /* Preference is optional. */ }
}
