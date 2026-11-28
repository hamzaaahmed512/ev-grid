/** Limit authentication return paths to the partner routes we own. */
export function partnerReturn(value: string | null): string | null {
  return value && /^\/(?:register\/(?:host|station)|application-status|become-a-partner)$/.test(value) ? value : null;
}
export function currentPartnerReturn(): string | null {
  return typeof window==='undefined'?null:partnerReturn(new URLSearchParams(window.location.search).get('next'));
}
