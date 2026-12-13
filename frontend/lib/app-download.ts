/**
 * Where the Android app (APK) is downloaded from.
 * Drop the file at public/downloads/ev-grid.apk, or set NEXT_PUBLIC_ANDROID_APK_URL to host it elsewhere.
 */
export const androidApkUrl = process.env.NEXT_PUBLIC_ANDROID_APK_URL || '/downloads/ev-grid.apk';
