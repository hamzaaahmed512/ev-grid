import type { AccountRole } from '@/lib/roles';
const labels: Record<AccountRole, string> = { driver:'Driver portal', host:'Host portal', station_operator:'Station portal', admin:'Administration' };
/** Portal identity; accounts cannot switch into another portal. */
export default function WorkspaceSwitcher({current}:{current:AccountRole}) {
  return <span className="workspace-switcher"><strong className="portal-identity">{labels[current]}</strong></span>;
}
