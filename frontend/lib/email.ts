import { contactEmail } from './public-site';

export type SupportEmailPayload = {
  subject: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
};

export type SupportEmailResult =
  | { ok: true }
  | { ok: false; configured: false }
  | { ok: false; configured: true; status?: number };

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Resolve the configured support/partner inbox address, defaulting to hello@evgrid.site. */
export function resolveSupportEmail(override?: string | null): string {
  const candidate = (override ?? process.env.SUPPORT_TO_EMAIL ?? process.env.PARTNER_SUPPORT_EMAIL ?? '').trim();
  return EMAIL_PATTERN.test(candidate) ? candidate : contactEmail;
}

/** Send a form submission or notification email to the EV Grid inbox via Resend. */
export async function sendSupportEmail({
  subject,
  text,
  replyTo,
  idempotencyKey,
}: SupportEmailPayload): Promise<SupportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, configured: false };
  }

  const to = resolveSupportEmail();
  const configuredFrom = process.env.SUPPORT_FROM_EMAIL?.trim();
  const from = configuredFrom || `EV Grid <${contactEmail}>`;
  const validReplyTo = replyTo && EMAIL_PATTERN.test(replyTo.trim()) ? replyTo.trim() : undefined;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from,
        to: [to],
        ...(validReplyTo ? { reply_to: validReplyTo } : {}),
        subject,
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return { ok: false, configured: true, status: response.status };
    }
    return { ok: true };
  } catch {
    return { ok: false, configured: true };
  }
}
