export function isEvGridAndroidApp(userAgent: string | null): boolean {
  return /\bEVGridAndroid\/[1-9]\d*\b/.test(userAgent ?? '');
}
