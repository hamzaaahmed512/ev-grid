'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { ArrowLeft, ArrowRight, FileCheck2, Search, ShieldCheck } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';

export const reviewLabels: Record<string, string> = {
  pending: 'Pending', under_review: 'Under review', information_required: 'Information required',
  approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended', draft: 'Draft',
};
export function AdminReviewHeader() {
  return <div className="ui-context-label"><ShieldCheck size={16}/> EV Grid administration <span>Review, manage and support your network.</span></div>;
}
type QueueRow = { id: string; reference: string; kind: string; status: string; submitted_at: string; legalName?: string; businessName?: string };
const emptyFilters = { q: '', kind: '', status: '', from: '', to: '' };
export default function AdminApplications() {
  const [filters, setFilters] = useState(emptyFilters);
  const [query, setQuery] = useState({ ...emptyFilters, page: 1 });
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const params = new URLSearchParams({ ...query, page: String(query.page) });
    partnerRequest('/api/admin/applications?' + params, { signal: controller.signal })
      .then(result => { setRows(result.applications); setTotal(result.total || 0); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, retry]);
  function search(event: FormEvent) { event.preventDefault(); setQuery({ ...filters, page: 1 }); }
  return <main className="partner-shell admin-review-shell"><AdminReviewHeader />
    <header className="partner-form-header"><h1>Partner applications</h1><p>Review submitted applications, inspect private evidence, and record every decision.</p></header>
    <section className="partner-panel">
      <div className="admin-section-heading"><div><FileCheck2 size={24} /><h2>Application queue</h2></div><span className="small-note">{loading ? 'Loading…' : `${total} matching application${total === 1 ? '' : 's'}`}</span></div>
      <form className="admin-review-filters" onSubmit={search}>
        <label>Search<input value={filters.q} maxLength={100} onChange={e => setFilters({ ...filters, q: e.target.value })} placeholder="Name or application reference" /></label>
        <label>Partner type<select value={filters.kind} onChange={e => setFilters({ ...filters, kind: e.target.value })}><option value="">All partners</option><option value="host">Charging host</option><option value="station">Station owner</option></select></label>
        <label>Status<select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}><option value="">All submitted statuses</option>{Object.entries(reviewLabels).filter(([key]) => key !== 'draft').map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Submitted from (UTC)<input type="date" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })} /></label>
        <label>Submitted to (UTC)<input type="date" min={filters.from || undefined} value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })} /></label>
        <button className="btn btn-primary" disabled={loading}><Search size={16} /> Apply filters</button>
        <button className="btn btn-outline" type="button" disabled={loading} onClick={() => { setFilters(emptyFilters); setQuery({ ...emptyFilters, page: 1 }); }}>Clear</button>
      </form>
      {error ? <div className="partner-alert" role="alert">{error}<button className="btn btn-outline" onClick={() => setRetry(v => v + 1)}>Try again</button></div> : loading ? <p role="status">Loading review queue…</p> : !rows.length ? <div className="admin-review-empty"><ShieldCheck size={36} /><h3>No applications match.</h3><p>Submitted partner applications will appear here. Adjust the filters to see other statuses.</p></div> : <>
        <div className="table-wrap admin-review-table ev-table-region" role="region" aria-label="Partner applications" tabIndex={0}><table className="ev-data-table"><thead><tr><th scope="col">Applicant</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Submitted</th><th scope="col">Review</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><strong>{row.legalName || row.businessName || 'Partner application'}</strong><small>{row.reference}</small></td><td>{row.kind === 'host' ? 'Charging host' : 'Station owner'}</td><td><span className={`partner-status ${row.status}`}>{reviewLabels[row.status]}</span></td><td>{new Date(row.submitted_at).toLocaleDateString()}</td><td><Link className="link-button" href={`/admin/applications/${row.id}`}>Review <ArrowRight size={16} /></Link></td></tr>)}</tbody></table></div>
        <div className="admin-pagination"><button className="btn btn-outline" disabled={query.page <= 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}><ArrowLeft size={16} /> Previous</button><span>Page {query.page} of {Math.max(1, Math.ceil(total / 20))}</span><button className="btn btn-outline" disabled={query.page * 20 >= total} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Next <ArrowRight size={16} /></button></div>
      </>}
    </section>
  </main>;
}
