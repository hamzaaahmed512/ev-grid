'use client';

import { Send } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { contactEmail, contactMailto } from '@/lib/public-site';
import { supportTopics } from '@/lib/support';
import styles from '../public-info.module.css';

/** Pass `name` and `email` to fill them in, locked, for someone who is signed in. */
export default function SupportForm({ name, email }: { name?: string; email?: string }) {
  const active = useRef(false);
  const lastSubmission = useRef<{ content: string; id: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string; mailto?: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const content = JSON.stringify(fields);
    const submissionId = lastSubmission.current?.content === content
      ? lastSubmission.current.id
      : crypto.randomUUID();
    lastSubmission.current = { content, id: submissionId };
    active.current = true;
    setPending(true);
    setNotice(null);

    try {
      const response = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, submissionId }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.success !== true) {
        setNotice({
          error: true,
          text: typeof result?.error === 'string'
            ? result.error
            : 'Your message could not be sent. Please try again.',
          mailto: typeof result?.mailto === 'string' ? result.mailto : undefined,
        });
        return;
      }
      form.reset();
      lastSubmission.current = null;
      setNotice({ error: false, text: 'Message sent. We’ll reply to the email address you provided.' });
    } catch {
      const value = (key: string) => typeof fields[key] === 'string' ? fields[key] : '';
      setNotice({
        error: true,
        text: 'Your message could not be sent. Please try again.',
        mailto: contactMailto(
          `EV Grid support: ${value('topic') || 'Website message'}`,
          `Name: ${value('name')}\nEmail: ${value('email')}\nTopic: ${value('topic')}\n\n${value('message')}`
        ),
      });
    } finally {
      active.current = false;
      setPending(false);
    }
  }

  return (
    <form className={styles.form} method="post" action="/api/support" onSubmit={submit} aria-labelledby="support-form-title">
      <h2 id="support-form-title">Send a message</h2>
      <p className={styles.hint}>Submissions are sent to <a href={contactMailto()}>{contactEmail}</a>.</p>
      <fieldset disabled={pending}>
        <div className={styles.fieldPair}>
          <label>Your name <input name="name" defaultValue={name} readOnly={!!name} autoComplete="name" required maxLength={100} /></label>
          <label>Email address <input name="email" defaultValue={email} readOnly={!!email} type="email" autoComplete="email" required maxLength={254} /></label>
        </div>
        <label>
          Topic
          <select name="topic" required defaultValue="">
            <option value="" disabled>Choose a topic</option>
            {supportTopics.map((topic) => <option key={topic}>{topic}</option>)}
          </select>
        </label>
        <label>
          Message
          <textarea name="message" rows={6} minLength={10} maxLength={3000} required aria-describedby="support-message-hint" />
        </label>
        <p className={styles.hint} id="support-message-hint">Include a booking or application reference if you have one. Keep passwords and payment details private.</p>
        <button type="submit" className="gs-button">
          {pending ? 'Sending…' : 'Send message'} <Send size={16} aria-hidden="true" />
        </button>
      </fieldset>
      {notice && (
        <p className={styles.notice} data-error={notice.error} role={notice.error ? 'alert' : 'status'}>
          {notice.text}{' '}
          {notice.error && notice.mailto && (
            <a href={notice.mailto}>Open a pre-filled email</a>
          )}
        </p>
      )}
    </form>
  );
}
