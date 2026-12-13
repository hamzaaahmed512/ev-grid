'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { messageUnreadKey } from '@/lib/use-message-unread';
import { MessageCircle, Send } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';

type Message = { id: string; fromMe: boolean; sentAt: string; text: string };

/**
 * Loads a reservation's messages, polls every 5 seconds while the tab is visible,
 * marks incoming messages as read and sends new ones. Shared by the inline chat
 * on partner booking tables and the full Messages page.
 */
export function useBookingConversation(booking: number) {
  const endpoint = `/api/booking-messages?booking=${booking}`;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [readError, setReadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const queryClient = useQueryClient();
  const marked = useRef(new Set<string>());
  const history = useRef<HTMLOListElement | null>(null);
  const nearEnd = useRef(true);
  const latestId = messages?.at(-1)?.id;
  useEffect(() => {
    const list = history.current;
    if (list && nearEnd.current) list.scrollTop = list.scrollHeight;
  }, [latestId]);

  const pendingId = useRef<string | null>(null);

  useEffect(() => {
    if (sending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      try {
        if (!document.hidden) {
          const result = await partnerRequest(endpoint, { signal: controller.signal });
          if (!controller.signal.aborted) {
            const received: Message[] = result.messages;
            setMessages(received);
            setReadError('');
            const ids = received.filter(message => !message.fromMe && !marked.current.has(message.id))
              .map(message => message.id);
            if (ids.length && !document.hidden) {
              try {
                await partnerRequest('/api/message-unread', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ids }),
                });
                ids.forEach(id => marked.current.add(id));
                void queryClient.invalidateQueries({ queryKey: messageUnreadKey });
              } catch {
                // The next refresh retries the read receipt.
              }
            }
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setReadError(error instanceof Error ? error.message : 'Could not load messages.');
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }

    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [endpoint, refresh, sending, queryClient]);

  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending || messages === null) return;
    setSending(true);
    setSendError('');

    try {
      pendingId.current ??= crypto.randomUUID();
      const result = await partnerRequest(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: pendingId.current, text }),
      });
      nearEnd.current = true;
      setMessages(result.messages);
      setDraft('');
      pendingId.current = null;
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Message could not be sent. Try again.');
    } finally {
      setSending(false);
    }
  }

  return {
    messages, draft, sending, readError, sendError, history, pendingId,
    retry: () => setRefresh(value => value + 1),
    send,
    setDraft: (value: string) => { setDraft(value); pendingId.current = null; setSendError(''); },
    onScroll: (list: HTMLElement) => { nearEnd.current = list.scrollHeight - list.scrollTop - list.clientHeight < 60; },
  };
}

export function Conversation({ booking, contact }: { booking: number; contact: string }) {
  const { messages, draft, sending, readError, sendError, history, retry, send, setDraft, onScroll } = useBookingConversation(booking);
  return <div className="booking-conversation">
    {readError ? <p role="status">{readError} <button type="button" className="link-button"
      onClick={retry}>Retry</button></p>
      : messages === null && <p role="status">Loading messages…</p>}
    {messages?.length === 0 && <p>No messages yet.</p>}
    {!!messages?.length && <>
      {messages.length === 50 && <p className="small-note">Showing the latest 50 messages.</p>}
      <ol className="booking-message-list" aria-label="Reservation messages" ref={history}
        onScroll={event => onScroll(event.currentTarget)}>
        {messages.map(message => <li key={message.id} data-from-me={message.fromMe}>
          <strong>{message.fromMe ? 'You' : contact}</strong>{' '}
          <time dateTime={message.sentAt}>{new Date(message.sentAt).toLocaleString('en-PK', {
            timeZone: 'Asia/Karachi', dateStyle: 'short', timeStyle: 'short',
          })}</time>
          <p>{message.text}</p>
        </li>)}
      </ol>
    </>}
    {messages !== null && <form onSubmit={send}>
      <label className="form-field">
        <span>Message</span>
        <textarea value={draft} maxLength={1000} rows={3} disabled={sending} required
          onChange={event => setDraft(event.target.value)}/>
      </label>
      {sendError && <p role="alert">{sendError}</p>}
      <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
        <Send size={16} aria-hidden="true"/> {sending ? 'Sending…' : 'Send message'}
      </button>
    </form>}
  </div>;
}

export default function BookingConversation({ booking, contact }: { booking: number; contact: string }) {
  const [open, setOpen] = useState(false);
  return <details className="booking-chat" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><MessageCircle size={16} aria-hidden="true"/> Message {contact}</summary>
    {open && <Conversation key={booking} booking={booking} contact={contact}/>}
  </details>;
}
