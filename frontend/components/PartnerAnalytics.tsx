'use client';
import { useState } from 'react';
import { BatteryCharging, CalendarCheck2, Clock3, Download, Gauge, Percent, Wallet, Zap } from 'lucide-react';
import { download, kwh, monthLabel, num, pkr, recentMonths, type Report } from './partner-report';
import styles from './PartnerInsights.module.css';

type Metric = 'revenue' | 'kwh' | 'sessions';

export default function PartnerAnalytics({ report }: { report: Report }) {
  const [metric, setMetric] = useState<Metric>('revenue');
  const m = report.sessions;
  if (!m?.available) return <div className={styles.empty}><Zap size={26} aria-hidden="true" /><h3>Charging analytics aren’t available yet</h3><p>Charging sessions aren’t set up in this environment.</p></div>;

  const monthly = new Map((m.monthly || []).map(x => [x.month, x]));
  const months = recentMonths(12).map(month => ({ month, sessions: num(monthly.get(month)?.sessions), kwh: num(monthly.get(month)?.kwh), revenue: num(monthly.get(month)?.revenue) }));
  const peak = Math.max(1, ...months.map(x => x[metric]));
  const format = (value: number) => metric === 'revenue' ? pkr(value) : metric === 'kwh' ? kwh(value) : `${value} sessions`;

  const hours = Array.from({ length: 24 }, (_, hour) => num(report.booking_hours?.find(h => num(h.hour) === hour)?.reservations));
  const hourPeak = Math.max(1, ...hours);
  const busiest = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : -1;

  const byStation = new Map((m.by_station || []).map(s => [s.station_id, s]));
  const totalRevenue = num(m.revenue);
  const rate = m.completion_rate == null ? null : num(m.completion_rate);

  const kpis = [
    { Icon: Wallet, label: 'Amount charged', value: pkr(totalRevenue), note: `${pkr(num(m.avg_revenue))} per session`, tone: 'primary' },
    { Icon: Zap, label: 'Energy delivered', value: kwh(num(m.kwh)), note: `${kwh(num(m.avg_kwh))} per session` },
    { Icon: CalendarCheck2, label: 'Completed sessions', value: num(m.completed).toLocaleString('en-PK'), note: m.cancelled ? `${m.cancelled} cancelled or no-show` : 'No cancellations' },
    { Icon: Gauge, label: 'Average price', value: num(m.price_per_kwh) ? `PKR ${num(m.price_per_kwh).toFixed(2)}` : '—', note: 'per kWh' },
    { Icon: Clock3, label: 'Average session', value: num(m.avg_minutes) ? `${Math.round(num(m.avg_minutes))} min` : '—', note: 'from start to completion' },
    { Icon: Percent, label: 'Completion rate', value: rate == null ? '—' : `${rate}%`, note: 'of finished reservations', ring: rate },
  ];

  return <div className={styles.stack}>
    <dl className={styles.kpis}>
      {kpis.map(({ Icon, label, value, note, tone, ring }) => <div key={label} className={styles.kpi} data-tone={tone}>
        <span className={styles.kpiIcon} aria-hidden="true">{ring != null ? <svg viewBox="0 0 36 36" className={styles.ring}><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" style={{ strokeDasharray: `${ring * 0.9425} 94.25` }} /></svg> : <Icon size={20} />}</span>
        <dt>{label}</dt><dd>{value}</dd><small>{note}</small>
      </div>)}
    </dl>

    <section className={styles.card} aria-labelledby="trend-title">
      <div className={styles.cardHead}>
        <div><h3 id="trend-title">Last 12 months</h3><p>From reservations you marked as completed.</p></div>
        <div className={styles.segmented} role="group" aria-label="Chart measure">
          {([['revenue', 'Amount'], ['kwh', 'Energy'], ['sessions', 'Sessions']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={metric === value} onClick={() => setMetric(value)}>{label}</button>)}
        </div>
        <button type="button" className={styles.ghost} onClick={() => download([['Month', 'Sessions', 'kWh', 'Amount charged PKR'], ...months.map(x => [x.month, x.sessions, x.kwh, x.revenue])], 'ev-grid-analytics.csv')}><Download size={15} aria-hidden="true" />CSV</button>
      </div>
      <ol className={styles.columns} aria-label={`Monthly ${metric}`}>
        {months.map(x => <li key={x.month} title={`${monthLabel(x.month, true)}: ${format(x[metric])}`}>
          <span className={styles.colValue}>{x[metric] ? (metric === 'revenue' ? `${Math.round(x.revenue / 1000) || '<1'}k` : Math.round(x[metric])) : ''}</span>
          <i><b style={{ height: `${x[metric] ? Math.max(4, x[metric] / peak * 100) : 0}%` }} /></i>
          <span className={styles.colLabel}>{monthLabel(x.month)}</span>
          <span className="sr-only">{format(x[metric])}</span>
        </li>)}
      </ol>
    </section>

    <div className={styles.split}>
      <section className={styles.card} aria-labelledby="hours-title">
        <div className={styles.cardHead}><div><h3 id="hours-title">When drivers book</h3><p>{busiest >= 0 ? `Busiest start time: ${String(busiest).padStart(2, '0')}:00 (Pakistan time)` : 'No reservations yet.'}</p></div></div>
        <ol className={styles.hours} aria-label="Reservations by start hour">
          {hours.map((value, hour) => <li key={hour} title={`${String(hour).padStart(2, '0')}:00 · ${value} reservations`} data-peak={hour === busiest || undefined}>
            <i><b style={{ height: `${value ? Math.max(6, value / hourPeak * 100) : 0}%` }} /></i>
            <span>{hour % 6 === 0 ? String(hour).padStart(2, '0') : ''}</span>
            <span className="sr-only">{`${hour}:00, ${value} reservations`}</span>
          </li>)}
        </ol>
      </section>

      <section className={styles.card} aria-labelledby="locations-title">
        <div className={styles.cardHead}><div><h3 id="locations-title">By location</h3><p>Share of the amount charged.</p></div></div>
        {report.stations.length ? <ul className={styles.locations}>{report.stations.map(s => {
          const x = byStation.get(s.id); const share = totalRevenue ? num(x?.revenue) / totalRevenue * 100 : 0;
          return <li key={s.id}>
            <div><strong>{s.name}</strong><span>{pkr(num(x?.revenue))}</span></div>
            <i><b style={{ width: `${share}%` }} /></i>
            <small>{s.completed} of {s.bookings} reservations completed · {kwh(num(x?.kwh))}</small>
          </li>;
        })}</ul> : <p className={styles.muted}>Publish a verified location to start receiving reservations.</p>}
      </section>
    </div>
    <p className={styles.footnote}><BatteryCharging size={14} aria-hidden="true" />Figures come from the energy and amount you enter when you mark a reservation completed.</p>
  </div>;
}
