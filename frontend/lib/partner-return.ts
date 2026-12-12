/** Limit authentication return paths to the partner routes we own. */
export function partnerReturn(value: string | null): string | null {
  return value && /^\/(?:register\/(?:host|station)|application-status|become-a-partner)$/.test(value) ? value : null;
}
export function currentPartnerReturn(): string | null {
  return typeof window==='undefined'?null:partnerAuthDestination(window.location.pathname,window.location.search);
}

export function partnerAuthDestination(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search);
  const next = partnerReturn(params.get('next'));
  if (next) return next;
  if (pathname === '/collaborator/register') {
    const kind = params.get('kind');
    if (kind === 'host' || kind === 'station') return `/register/${kind}`;
  }
  return null;
}

export function collaboratorErrorReturn(next: string, message: string): string {
  const booking = /^\/\?section=Find\+Chargers&reserve=([1-9]\d{0,15})$/.exec(next);
  if (booking) return `/login?reserve=${booking[1]}&auth_error=${encodeURIComponent(message)}`;
  const match = /^\/register\/(host|station)$/.exec(next);
  return match
    ? `/collaborator/register?kind=${match[1]}&auth_error=${encodeURIComponent(message)}`
    : `/?auth_error=${encodeURIComponent(message)}`;
}
