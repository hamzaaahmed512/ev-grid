import { sendSupportEmail } from '@/lib/email';
import { contactEmail, contactMailto } from '@/lib/public-site';
import { supportTopics } from '@/lib/support';

type SupportReply = { success: true } | { error: string; mailto?: string };

function reply(body: SupportReply, status: number) {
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

  const result = await sendSupportEmail({
    replyTo: email,
    subject: `EV Grid support: ${topic}`,
    text: `Name: ${name}\nEmail: ${email}\nTopic: ${topic}\n\n${message}`,
    idempotencyKey: `ev-grid-support/${submissionId}`,
  });

  if (!result.ok) {
    const mailto = contactMailto(
      `EV Grid support: ${topic}`,
      `Name: ${name}\nEmail: ${email}\nTopic: ${topic}\n\n${message}`
    );
    return reply(
      {
        error: `Your message could not be sent automatically. Please email us directly at ${contactEmail}.`,
        mailto,
      },
      503
    );
  }
  return reply({ success: true }, 200);
}
