export const commerceVisible = process.env.NEXT_PUBLIC_SHOW_COMMERCE === 'true';

export function isCommercePath(pathname: string) {
  return /^\/(marketplace|services)(\/|$)/.test(pathname);
}
