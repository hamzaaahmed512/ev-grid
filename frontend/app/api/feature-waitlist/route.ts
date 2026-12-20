import { createClient } from '@supabase/supabase-js';
import { sendSupportEmail } from '@/lib/email';
import { contactEmail } from '@/lib/public-site';
import { isUpcomingFeature, upcomingFeatures } from '@/lib/upcoming-features';

function reply(data: { success: true } | { error: string }, status: number) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return reply({ error: 'Invalid request origin.' }, 403);
  }

  const body = await request.json().catch(() => null);
  const feature = body?.feature;
  if (typeof feature !== 'string' || !isUpcomingFeature(feature)) {
    return reply({ error: 'This feature is unavailable for signup.' }, 400);
  }

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply({ error: 'Enter a valid email address.' }, 400);
  }

  const featureName = upcomingFeatures[feature];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const unavailable = () => reply(
    { error: `Signups are temporarily unavailable. Please email ${contactEmail}.` },
    503
  );

  let savedToDb = false;
  if (url && key) {
    try {
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error } = await client.from('feature_waitlist')
        .upsert({ feature, email }, { onConflict: 'feature,email', ignoreDuplicates: true });
      if (!error) savedToDb = true;
    } catch {
      savedToDb = false;
    }
  }

  const emailResult = await sendSupportEmail({
    replyTo: email,
    subject: `EV Grid signup: ${featureName}`,
    text: `New feature/newsletter signup\n\nFeature: ${featureName} (${feature})\nEmail: ${email}`,
    idempotencyKey: `ev-grid-waitlist/${feature}/${email}`,
  });

  if (savedToDb || emailResult.ok) {
    return reply({ success: true }, 200);
  }
  return unavailable();
}
