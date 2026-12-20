'use client';

import { useState, type FormEvent } from 'react';

import { contactEmail, contactMailto } from '@/lib/public-site';
import type { UpcomingFeature } from '@/lib/upcoming-features';

export default function FeatureSignup({ feature }: { feature: UpcomingFeature }) {
  const [state, setState] = useState<'idle' | 'sending' | 'saved'>('idle');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== 'idle') return;
    const email = new FormData(event.currentTarget).get('email');
    setState('sending');
    setError('');
    try {
      const response = await fetch('/api/feature-waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feature, email }),
      });
      const data = await response.json();
      if (!response.ok || data.success !== true) {
        throw new Error(data.error || 'Could not save your signup. Please try again.');
      }
      setState('saved');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save your signup. Please try again.');
      setState('idle');
    }
  }

  return <div className="feature-signup">
    <p role="status">{state === 'saved' ? `You’re on the waitlist. Questions? Email ${contactEmail}.` : ''}</p>
    {state !== 'saved' && <form onSubmit={submit}>
      <label className="form-field">
        <span>Email address</span>
        <input type="email" name="email" autoComplete="email" maxLength={254} required/>
      </label>
      <button className="btn btn-primary" disabled={state === 'sending'} type="submit">
        {state === 'sending' ? 'Signing up…' : 'Notify me'}
      </button>
      <p className="small-note">Submissions are sent to <a href={contactMailto()}>{contactEmail}</a>.</p>
      {error && <p className="ui-notice error" role="alert">{error}</p>}
    </form>}
  </div>;
}
