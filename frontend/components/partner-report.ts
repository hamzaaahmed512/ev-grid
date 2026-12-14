import type { PartnerReview } from './PartnerReviews';

export type Entry = { id: number; entry_type: string; sandbox: boolean; gross_minor: number; commission_minor: number; net_minor: number; reversal_of: number | null; created_at: string };
export type SessionMetrics = {
  available: boolean; completed?: number; kwh?: number | string; revenue?: number | string; avg_kwh?: number | string; avg_revenue?: number | string;
  avg_minutes?: number | string; price_per_kwh?: number | string; completion_rate?: number | string | null; cancelled?: number;
  monthly?: { month: string; sessions: number; kwh: number | string; revenue: number | string }[];
  by_station?: { station_id: number; sessions: number; kwh: number | string; revenue: number | string }[];
};
export type Report = {
  sessions?: SessionMetrics; booking_hours?: { hour: number; reservations: number }[]; commission_bps: number; production_enabled: boolean; testing?: boolean;
  transactions: Entry[]; monthly: { month: string; gross_minor: number; net_minor: number }[];
  stations: { id: number; name: string; bookings: number; completed: number }[]; reviews: PartnerReview[];
};

export const num = (value: unknown) => Number(value) || 0;
export const pkr = (value: number) => `PKR ${Math.round(value).toLocaleString('en-PK')}`;
export const money = (minor: number) => pkr(minor / 100);
export const kwh = (value: number) => `${value.toLocaleString('en-PK', { maximumFractionDigits: 1 })} kWh`;
export const monthLabel = (value: string, long = false) => new Date(`${value}-01T00:00:00`).toLocaleDateString('en-PK', { month: 'short', ...(long ? { year: 'numeric' } : {}) });

/** Last `count` calendar months (Pakistan time), oldest first, as YYYY-MM. */
export function recentMonths(count = 12) {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Karachi' }));
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

export function download(rows: (string | number)[][], name = 'ev-grid-report.csv') {
  const csv = rows.map(row => row.map(v => '"' + (typeof v === 'string' && /^[=+@-]/.test(v) ? "'" + v : String(v)).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url);
}
