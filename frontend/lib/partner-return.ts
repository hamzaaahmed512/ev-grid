/** Limit authentication return paths to the partner routes we own. */
export function partnerReturn(value: string | null): string | null {
  return value && /^\/(?:register\/(?:host|station)|application-status|become-a-partner)$/.test(value) ? value : null;
}
export function currentPartnerReturn(): string | null {
  return typeof window==='undefined'?null:partnerReturn(new URLSearchParams(window.location.search).get('next'));
}

export function collaboratorErrorReturn(next: string, message: string): string {
  const match = /^\/register\/(host|station)$/.exec(next);
  return match
    ? `/collaborator/register?kind=${match[1]}&auth_error=${encodeURIComponent(message)}`
    : `/?auth_error=${encodeURIComponent(message)}`;
}
