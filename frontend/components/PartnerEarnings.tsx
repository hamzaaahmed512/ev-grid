'use client';
import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Banknote, Download, FlaskConical, Info, Landmark, ReceiptText, RotateCcw, Wallet } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';
import type { WorkspaceKind } from '@/lib/workspace-types';
import { download, money, monthLabel, num, pkr, recentMonths, type Report } from './partner-report';
import styles from './PartnerInsights.module.css';

const entryLabels: Record<string, string> = { payment: 'Payment', refund: 'Refund', payout: 'Payout' };
const entryIcons = { payment: Banknote, refund: RotateCcw, payout: Landmark } as const;

export default function PartnerEarnings({ kind, report, reload }: { kind: WorkspaceKind; report: Report; reload: () => Promise<void> }) {
  const [mode, setMode] = useState<'production' | 'sandbox'>('production');
  const [action, setAction] = useState('payment');
  const [amount, setAmount] = useState('1000');
  const [original, setOriginal] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { setKey(crypto.randomUUID()); }, []);

  const m = report.sessions;
  const months = recentMonths(12);
  const recorded = new Map((m?.monthly || []).map(x => [x.month, num(x.revenue)]));
  const confirmed = new Map(report.monthly.map(x => [x.month, num(x.net_minor) / 100]));
  const series = months.map(month => ({ month, recorded: recorded.get(month) || 0, confirmed: confirmed.get(month) || 0 }));
  const peak = Math.max(1, ...series.map(x => Math.max(x.recorded, x.confirmed)));
  const thisMonth = series[11].recorded, lastMonth = series[10].recorded;
  const change = lastMonth ? Math.round((thisMonth - lastMonth) / lastMonth * 100) : null;
  const yearTotal = series.reduce((sum, x) => sum + x.recorded, 0);
  const confirmedTotal = report.monthly.reduce((sum, x) => sum + num(x.net_minor), 0);
  const commission = report.commission_bps / 100;
  const entries = report.transactions.filter(t => t.sandbox === (mode === 'sandbox'));
  const sandboxPayments = report.transactions.filter(t => t.sandbox && t.entry_type === 'payment');

  async function recordSandbox(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await partnerRequest(`/api/workspaces/${kind}/platform`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, amount: Math.round(Number(amount) * 100), key, original: original ? Number(original) : null }) });
      setKey(crypto.randomUUID()); setMode('sandbox'); setNotice('Test entry recorded. No real money moved.'); await reload();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return <div className={styles.stack}>
    <section className={styles.hero}>
      <div>
        <span className={styles.eyebrow}>Charged this month</span>
        <strong>{pkr(thisMonth)}</strong>
        <p>{change == null ? (lastMonth || thisMonth ? 'First month with completed sessions.' : 'No completed sessions this month yet.')
          : <><span className={styles.delta} data-up={change >= 0 || undefined}>{change >= 0 ? <ArrowUpRight size={15} aria-hidden="true" /> : <ArrowDownRight size={15} aria-hidden="true" />}{Math.abs(change)}%</span> compared with {pkr(lastMonth)} last month</>}</p>
      </div>
      <dl>
        <div><dt>Last 12 months</dt><dd>{pkr(yearTotal)}</dd></div>
        <div><dt>All time</dt><dd>{pkr(num(m?.revenue))}</dd></div>
        <div><dt>Per session</dt><dd>{pkr(num(m?.avg_revenue))}</dd></div>
      </dl>
    </section>

    <section className={styles.card} aria-labelledby="income-title">
      <div className={styles.cardHead}>
        <div><h3 id="income-title">Monthly income</h3><p>Amounts you recorded when completing reservations{confirmedTotal ? ', plus payments EV Grid has confirmed (gold)' : ''}.</p></div>
        <button type="button" className={styles.ghost} onClick={() => download([['Month', 'Recorded by you PKR', 'Confirmed by EV Grid PKR'], ...series.map(x => [x.month, x.recorded, x.confirmed])], 'ev-grid-earnings.csv')}><Download size={15} aria-hidden="true" />CSV</button>
      </div>
      <ol className={styles.columns} data-paired={confirmedTotal ? '' : undefined} aria-label="Monthly income">
        {series.map(x => <li key={x.month} title={`${monthLabel(x.month, true)}: ${pkr(x.recorded)} recorded${confirmedTotal ? `, ${pkr(x.confirmed)} confirmed` : ''}`}>
          <span className={styles.colValue}>{x.recorded ? `${Math.round(x.recorded / 1000) || '<1'}k` : ''}</span>
          <i><b style={{ height: `${x.recorded ? Math.max(4, x.recorded / peak * 100) : 0}%` }} />{confirmedTotal > 0 && <b data-series="confirmed" style={{ height: `${x.confirmed ? Math.max(4, x.confirmed / peak * 100) : 0}%` }} />}</i>
          <span className={styles.colLabel}>{monthLabel(x.month)}</span>
          <span className="sr-only">{`${pkr(x.recorded)} recorded`}</span>
        </li>)}
      </ol>
      {confirmedTotal > 0 && <p className={styles.legend}><span data-series="recorded" />Recorded by you<span data-series="confirmed" />Provider-confirmed</p>}
    </section>

    <div className={styles.split}>
      <section className={styles.card} aria-labelledby="payouts-title">
        <div className={styles.cardHead}><div><h3 id="payouts-title">Online payments & payouts</h3></div><span className={styles.pill} data-tone={report.production_enabled ? 'ok' : 'wait'}>{report.production_enabled ? 'Active' : 'Not enabled yet'}</span></div>
        <dl className={styles.facts}>
          <div><dt>Platform commission</dt><dd>{commission}%</dd></div>
          <div><dt>Provider-confirmed earnings</dt><dd>{money(confirmedTotal)}</dd></div>
        </dl>
        <p className={styles.info}><Info size={16} aria-hidden="true" />{report.production_enabled ? 'Payments collected through EV Grid are paid out after the commission.' : 'Drivers currently pay you directly. Online collection and withdrawals open once a payment provider and verified payout accounts are set up.'}</p>
      </section>

      <section className={styles.card} aria-labelledby="journal-title">
        <div className={styles.cardHead}>
          <div><h3 id="journal-title">Transactions</h3><p>Most recent 100. Corrections appear as new entries.</p></div>
          {report.testing && <div className={styles.segmented} role="group" aria-label="Transaction records">
            <button type="button" aria-pressed={mode === 'production'} onClick={() => setMode('production')}>Real</button>
            <button type="button" aria-pressed={mode === 'sandbox'} onClick={() => setMode('sandbox')}>Test</button>
          </div>}
        </div>
        {entries.length ? <ul className={styles.entries}>{entries.map(t => {
          const Icon = entryIcons[t.entry_type as keyof typeof entryIcons] || ReceiptText;
          const negative = t.entry_type !== 'payment';
          return <li key={t.id}>
            <span className={styles.entryIcon} data-type={t.entry_type} aria-hidden="true"><Icon size={17} /></span>
            <div><strong>{entryLabels[t.entry_type] || t.entry_type}{t.sandbox ? ' · test' : ''}</strong><small>#{t.id} · {new Date(t.created_at).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })}{t.reversal_of ? ` · reverses #${t.reversal_of}` : ''}{t.commission_minor ? ` · ${money(t.commission_minor)} commission` : ''}</small></div>
            <b data-negative={negative || undefined}>{negative ? '−' : '+'}{money(Math.abs(t.net_minor))}</b>
          </li>;
        })}</ul> : <div className={styles.emptyInline}><ReceiptText size={22} aria-hidden="true" /><p>{mode === 'sandbox' ? 'No test transactions yet.' : 'No online payments yet.'}</p></div>}
      </section>
    </div>

    {report.testing && <details className={styles.sandbox}>
      <summary><FlaskConical size={17} aria-hidden="true" />Payment sandbox<span>Try payments, refunds and payouts with test money</span></summary>
      <form onSubmit={recordSandbox}>
        <label><span>Test operation</span><select value={action} onChange={e => setAction(e.target.value)}><option value="payment">Record a test payment</option><option value="refund">Refund a test payment</option><option value="payout">Make a test payout</option></select></label>
        {action === 'refund'
          ? <label><span>Payment to refund</span><select required value={original} onChange={e => setOriginal(e.target.value)}><option value="">Choose a payment</option>{sandboxPayments.map(t => <option value={t.id} key={t.id}>#{t.id} · {money(t.gross_minor)}</option>)}</select></label>
          : <label><span>Amount (PKR)</span><input required type="number" step="0.01" min="0.01" max="10000000" value={amount} onChange={e => setAmount(e.target.value)} /></label>}
        <button className={styles.primary} disabled={busy}><Wallet size={16} aria-hidden="true" />{busy ? 'Recording…' : 'Record test entry'}</button>
      </form>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <p className={styles.muted}>Test entries never move real money and don’t count towards your earnings.</p>
    </details>}
  </div>;
}
