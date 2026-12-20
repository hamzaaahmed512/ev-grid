import { contactEmail } from './public-site';

export type SupportEmailPayload = {
  subject: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
};

export type SupportEmailFailureReason =
  | 'domain-not-verified'
  | 'recipient-not-allowed'
  | 'request-failed';

export type SupportEmailResult =
  | { ok: true }
  | { ok: false; configured: false }
  | { ok: false; configured: true; status?: number; reason?: SupportEmailFailureReason };

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// Resend's shared test sender. It can only deliver to the Resend account owner's
// address, but it works before a custom domain is verified. Once evgrid.site is
// verified in Resend, set SUPPORT_FROM_EMAIL to an address on that domain.
const TEST_SENDER = 'EV Grid <onboarding@resend.dev>';

/** Resolve the configured support/partner inbox address, defaulting to hello@evgrid.site. */
export function resolveSupportEmail(override?: string | null): string {
  const candidate = (override ?? process.env.SUPPORT_TO_EMAIL ?? process.env.PARTNER_SUPPORT_EMAIL ?? '').trim();
  return EMAIL_PATTERN.test(candidate) ? candidate : contactEmail;
}

function senderAddress(from: string) {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}

/** Resend's test-sender error names the only address it will deliver to. */
function allowedTestRecipient(message: string): string | undefined {
  const match = message.match(/own email address[^@]*?([^\s"'`()<>]+@[^\s"'`()<>]+\.[^\s"'`()<>]+)/i);
  const candidate = match?.[1]?.trim();
  return candidate && EMAIL_PATTERN.test(candidate) ? candidate : undefined;
}

type SendAttempt =
  | { ok: true }
  | { ok: false; status: number; message: string };

async function sendWithResend(
  apiKey: string,
  from: string,
  payload: { to: string; subject: string; text: string; replyTo?: string; idempotencyKey?: string }
): Promise<SendAttempt> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'User-Agent': 'EV Grid website/1.0',
  };
  if (payload.idempotencyKey) {
    headers['Idempotency-Key'] = payload.idempotencyKey;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from,
        to: [payload.to],
        ...(payload.replyTo ? { reply_to: payload.replyTo } : {}),
        subject: payload.subject,
        text: payload.text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      return { ok: true };
    }

    const body = await response.text().catch(() => '');
    return { ok: false, status: response.status, message: body };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      message: error instanceof Error ? error.message : 'Network request failed',
    };
  }
}

function failure(attempt: Extract<SendAttempt, { ok: false }>): SupportEmailResult {
  const reason: SupportEmailFailureReason =
    attempt.status === 403 && /not verified/i.test(attempt.message)
      ? 'domain-not-verified'
      : attempt.status === 403 && /testing emails/i.test(attempt.message)
        ? 'recipient-not-allowed'
        : 'request-failed';

  console.error('Support email delivery failed', {
    status: attempt.status,
    reason,
    detail: attempt.message.slice(0, 500),
  });

  return { ok: false, configured: true, status: attempt.status, reason };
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
  const from = configuredFrom || TEST_SENDER;
  const validReplyTo = replyTo && EMAIL_PATTERN.test(replyTo.trim()) ? replyTo.trim() : undefined;
  const fallbackCandidate = process.env.SUPPORT_FALLBACK_EMAIL?.trim() ?? '';
  const fallbackTo = EMAIL_PATTERN.test(fallbackCandidate) ? fallbackCandidate : undefined;

  const payload = { to, subject, text, replyTo: validReplyTo, idempotencyKey };
  const send = (sender: string, recipient: string, suffix: string) => sendWithResend(apiKey, sender, {
    ...payload,
    to: recipient,
    // A retry changes the body, so it needs a fresh idempotency key.
    idempotencyKey: idempotencyKey ? `${idempotencyKey}${suffix}` : undefined,
  });

  const first = await send(from, to, '');
  if (first.ok) {
    return { ok: true };
  }
  let last: Extract<SendAttempt, { ok: false }> = first;

  // A custom sender whose domain has not been verified in Resend is rejected
  // before delivery. Retry with the test sender so the form still works while
  // the domain is being set up.
  if (senderAddress(from) !== senderAddress(TEST_SENDER) && last.status === 403 && /not verified/i.test(last.message)) {
    const retry = await send(TEST_SENDER, to, '/test-sender');
    if (retry.ok) {
      return { ok: true };
    }
    last = retry;
  }

  // The test sender can only deliver to the Resend account owner's address.
  // Use SUPPORT_FALLBACK_EMAIL when configured, otherwise use the address
  // Resend reports as the account owner.
  if (last.status === 403 && /testing emails/i.test(last.message)) {
    const recipient = fallbackTo ?? allowedTestRecipient(last.message);
    if (recipient && recipient.toLowerCase() !== to.toLowerCase()) {
      console.warn('Support email redirected to the Resend account owner while the sending domain is unverified');
      const retry = await send(TEST_SENDER, recipient, '/fallback-recipient');
      if (retry.ok) {
        return { ok: true };
      }
      last = retry;
    }
  }

  return failure(last);
}
