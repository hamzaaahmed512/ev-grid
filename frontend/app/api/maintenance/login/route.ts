import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createPreviewToken, MAINTENANCE_COOKIE, maintenanceEnabled, PREVIEW_DURATION_SECONDS } from '@/lib/maintenance';

function matches(value: FormDataEntryValue | null, expected: string) {
  if (typeof value !== 'string' || value.length > 256) return false;
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(value), digest(expected));
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const respond = (destination: string) => NextResponse.redirect(new URL(destination, url), {
    status: 303,
    headers: { 'Cache-Control': 'no-store' },
  });

  if (!maintenanceEnabled) return respond('/');
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return new Response(null, { status: 403 });

  const username = process.env.MAINTENANCE_USERNAME;
  const password = process.env.MAINTENANCE_PASSWORD;
  if (!username || !password) return respond('/maintenance?error=unavailable');
  const form = await request.formData().catch(() => null);
  if (!form || !matches(form.get('username'), username) || !matches(form.get('password'), password)) {
    return respond('/maintenance?error=credentials');
  }

  const token = await createPreviewToken();
  if (!token) return respond('/maintenance?error=unavailable');
  const response = respond('/');
  response.cookies.set(MAINTENANCE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: PREVIEW_DURATION_SECONDS,
  });
  return response;
}
