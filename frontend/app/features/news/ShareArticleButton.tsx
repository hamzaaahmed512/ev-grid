'use client';

import { useState } from 'react';
import { Share2 } from 'lucide-react';

export default function ShareArticleButton({ title }: { title: string }) {
  const [message, setMessage] = useState('');
  const [manualLink, setManualLink] = useState('');

  async function share() {
    const url = new URL(window.location.pathname, window.location.origin).href;
    setMessage('');
    setManualLink('');

    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setMessage('Link copied.');
    } catch {
      setManualLink(url);
      setMessage('Select and copy the article link.');
    }
  }

  return <div className="news-share">
    <button type="button" className="btn btn-outline" onClick={share}>
      <Share2 size={17} aria-hidden="true"/> Share article
    </button>
    <span role="status">{message}</span>
    {manualLink && <input aria-label="Article link" readOnly value={manualLink}
      onFocus={event => event.currentTarget.select()}/>}
  </div>;
}
