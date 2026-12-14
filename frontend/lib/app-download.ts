/**
 * Where the Android app (APK) is downloaded from.
 * Drop the file at public/downloads/ev-grid.apk, or set NEXT_PUBLIC_ANDROID_APK_URL to host it elsewhere.
 */
/**
 * The download is hidden everywhere until the app is ready. To show it again, set
 * NEXT_PUBLIC_ANDROID_APK_URL (or NEXT_PUBLIC_ANDROID_APK_READY=true once the file is in public/downloads).
 */
export const androidApkReady = Boolean(process.env.NEXT_PUBLIC_ANDROID_APK_URL) || process.env.NEXT_PUBLIC_ANDROID_APK_READY === 'true';
export const androidApkUrl = process.env.NEXT_PUBLIC_ANDROID_APK_URL || '/downloads/ev-grid.apk';
