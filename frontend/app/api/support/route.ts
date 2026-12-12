import { supportTopics } from '@/lib/support';

function reply(body: { success: true } | { error: string }, status: number) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return reply({ error: 'Invalid request origin.' }, 403);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return reply({ error: 'Enter your contact details and message.' }, 400);
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const topic = supportTopics.find((item) => item === body.topic);
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const submissionId = typeof body.submissionId === 'string' ? body.submissionId : '';

  if (!name || name.length > 100 || email.length > 254 ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || !topic ||
      message.length < 10 || message.length > 3000 ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(submissionId)) {
    return reply({ error: 'Check your name, email, topic and message. Messages must be 10–3,000 characters.' }, 400);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.SUPPORT_FROM_EMAIL;
  const to = process.env.SUPPORT_TO_EMAIL || process.env.PARTNER_SUPPORT_EMAIL;
  const unavailable = () => reply({ error: 'Your message could not be sent. Please try again later.' }, 503);
  if (!apiKey || !from || !to) return unavailable();

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `ev-grid-support/${submissionId}`,
      },
      body: JSON.stringify({
        from, to: [to], reply_to: email,
        subject: `EV Grid support: ${topic}`,
        text: `Name: ${name}\nEmail: ${email}\nTopic: ${topic}\n\n${message}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return unavailable();
    return reply({ success: true }, 200);
  } catch {
    return unavailable();
  }
}
