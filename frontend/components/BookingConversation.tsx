'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { messageUnreadKey } from '@/lib/use-message-unread';
import { MessageCircle, Send, X } from 'lucide-react';
import styles from './BookingConversation.module.css';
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

const timeOf = (value: string) => new Date(value).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' });
const dayOf = (value: string) => new Date(value).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric', month: 'short' });

export function Conversation({ booking, contact }: { booking: number; contact: string }) {
  const { messages, draft, sending, readError, sendError, history, retry, send, setDraft, onScroll } = useBookingConversation(booking);
  return <div className={styles.conversation}>
    <div className={styles.history}>
      {readError ? <p className={styles.state} role="status">{readError} <button type="button" className={styles.retry} onClick={retry}>Retry</button></p>
        : messages === null ? <p className={styles.state} role="status">Loading messages…</p>
        : messages.length === 0 ? <div className={styles.empty}><MessageCircle size={26} aria-hidden="true" /><strong>No messages yet</strong><p>Send a note about arrival, parking or access. The {contact} gets a notification.</p></div>
        : <>
          {messages.length === 50 && <p className={styles.state}>Showing the latest 50 messages.</p>}
          <ol className={styles.list} aria-label="Reservation messages" ref={history} onScroll={event => onScroll(event.currentTarget)}>
            {messages.map((message, index) => {
              const day = dayOf(message.sentAt);
              const newDay = index === 0 || dayOf(messages[index - 1].sentAt) !== day;
              return <li key={message.id} data-from-me={message.fromMe || undefined}>
                {newDay && <span className={styles.day}>{day}</span>}
                <div className={styles.bubble}>
                  <span className="sr-only">{message.fromMe ? 'You' : contact}: </span>
                  <p>{message.text}</p>
                  <time dateTime={message.sentAt}>{timeOf(message.sentAt)}</time>
                </div>
              </li>;
            })}
          </ol>
        </>}
    </div>
    {messages !== null && <form className={styles.composer} onSubmit={send}>
      {sendError && <p className={styles.error} role="alert">{sendError}</p>}
      <div>
        <label className="sr-only" htmlFor={`message-${booking}`}>Message</label>
        <textarea id={`message-${booking}`} value={draft} maxLength={1000} rows={1} disabled={sending} required placeholder={`Message the ${contact}…`}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} />
        <button type="submit" disabled={sending || !draft.trim()} aria-label={sending ? 'Sending' : 'Send message'}><Send size={18} aria-hidden="true" /></button>
      </div>
      <small>Enter to send · Shift + Enter for a new line</small>
    </form>}
  </div>;
}

export default function BookingConversation({ booking, contact, title, details }: { booking: number; contact: string; title?: string; details?: string }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const node = dialog.current; if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);
  return <>
    <button ref={trigger} type="button" className={styles.trigger} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <MessageCircle size={16} aria-hidden="true" />Message
    </button>
    <dialog ref={dialog} className={styles.panel} aria-labelledby={`chat-title-${booking}`}
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      {open && <div className={styles.inner}>
        <header className={styles.head}>
          <span className={styles.avatar} aria-hidden="true">{(title || contact).trim().charAt(0).toUpperCase()}</span>
          <div><h2 id={`chat-title-${booking}`}>{title || `Message ${contact}`}</h2><p>{details || `Reservation #${booking}`}</p></div>
          <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label="Close messages"><X size={20} aria-hidden="true" /></button>
        </header>
        <Conversation key={booking} booking={booking} contact={contact} />
      </div>}
    </dialog>
  </>;
}
