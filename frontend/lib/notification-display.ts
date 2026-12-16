import { Bell, CalendarDays, FileCheck2, MessageCircle, Star, Wallet, Zap } from 'lucide-react';

export type NotificationItem = {
  id: number;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
};

export type NotificationInbox = {
  unread: number;
  total: number;
  items: NotificationItem[];
};

const KINDS = [
  { id: 'message', label: 'Message', Icon: MessageCircle, test: /message|\/messages/i },
  { id: 'review', label: 'Review', Icon: Star, test: /review|rating/i },
  { id: 'charging', label: 'Charging', Icon: Zap, test: /charging session|session|\/sessions/i },
  { id: 'payment', label: 'Payment', Icon: Wallet, test: /payment|payout|refund|earning/i },
  { id: 'booking', label: 'Booking', Icon: CalendarDays, test: /booking|reservation|reserv/i },
  { id: 'application', label: 'Account', Icon: FileCheck2, test: /application|approved|verification|rejected|partner/i },
] as const;

export function kindOf(item: NotificationItem) {
  const text = `${item.href} ${item.message}`;
  return KINDS.find(kind => kind.test.test(text)) ?? { id: 'general', label: 'Update', Icon: Bell };
}

/** Turn a trailing status code ("…: IN_PROGRESS") into words ("…: In progress"). */
export function readable(message: string) {
  return message.replace(/: ([A-Z][A-Z_]+)$/, (_, code: string) => `: ${code[0]}${code.slice(1).toLowerCase().replaceAll('_', ' ')}`);
}

export function tone(message: string) {
  if (/(CANCELLED|REJECTED|FAULTED|FAILED)$/.test(message)) return 'negative';
  if (/(CONFIRMED|APPROVED|COMPLETED)$/.test(message)) return 'positive';
  return undefined;
}

export function ago(value: string) {
  const minutes = Math.round((Date.now() - Date.parse(value)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(value).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: new Date(value).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
