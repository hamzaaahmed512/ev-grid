'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';
import type { Application } from './PartnerOnboarding';
import { stepsFor, documentLabels, type Charger } from '@/lib/partner-schema';
import { AdminReviewHeader, reviewLabels } from './AdminApplications';

type Asset = { id: string; kind: string; unit_key: string; status: string; safety_verified: boolean; reviewed_at: string | null; snapshot: Record<string, unknown> };
type Audit = { id: number; actor_id: string; action: string; target_id: string | null; message: string; created_at: string; previous_state: unknown; next_state: unknown };
type ReviewApplication = Omit<Application, 'partner_asset_reviews'> & { user_id: string; approved_at: string | null; approved_by: string | null; partner_asset_reviews: Asset[]; partner_workspace_resources?: {id:string;review_id:string;photos:{id:string;filename:string}[]}[] };

const actionNames: Record<string, string> = { 
  under_review: 'Start review', 
  information_required: 'Request additional information', 
  approved: 'Approve partner', 
  rejected: 'Reject application', 
  suspended: 'Suspend partner', 
  note: 'Add internal note', 
  approve_asset: 'Approve verification item', 
  reject_asset: 'Reject verification item' 
};

const stateLabel = (state: unknown) => { 
  if (!state || typeof state !== 'object') return 'No prior decision'; 
  const value = state as {status?: string; safety_verified?: boolean}; 
  return [reviewLabels[value.status || ''] || value.status, typeof value.safety_verified === 'boolean' ? `Safety ${value.safety_verified ? 'confirmed' : 'not confirmed'}` : ''].filter(Boolean).join(' · '); 
};

const display = (value: unknown): string => Array.isArray(value) ? value.join(', ') : typeof value === 'boolean' ? value ? 'Yes' : 'No' : value == null || value === '' ? 'Not provided' : String(value);

export default function AdminApplicationReview({ id }: { id: string }) {
  const [app, setApp] = useState<ReviewApplication | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [reviewer, setReviewer] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [decision, setDecision] = useState('note');
  const [feedback, setFeedback] = useState('');
  const [asset, setAsset] = useState('');
  const [safety, setSafety] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<{ url: string; mime: string } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    const result = await partnerRequest(`/api/admin/applications/${id}`);
    setApp(result.application); 
    setAudit(result.audit); 
    setHasMore(result.hasMore); 
    setReviewer(result.reviewerId); 
    setConfirming(false);
  }, [id]);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    partnerRequest(`/api/admin/applications/${id}`).then(result => {
      if (active) { 
        setApp(result.application); 
        setAudit(result.audit); 
        setHasMore(result.hasMore); 
        setReviewer(result.reviewerId); 
      }
    }).catch(e => active && setError(e.message)).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null);
      if (event.key === 'Tab') {
        const controls = closeRef.current?.parentElement?.querySelectorAll<HTMLElement>('button,a');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    const timer = window.setTimeout(() => setPreview(null), 55000);
    return () => { window.clearTimeout(timer); document.removeEventListener('keydown', key); previous?.focus(); };
  }, [preview]);

  async function viewDocument(document: string, workspace = false) {
    setBusy(true); setError('');
    try { 
      setPreview(await partnerRequest(`/api/admin/applications/${id}/documents?document=${document}${workspace ? '&workspace=1' : ''}`, { method: 'POST' })); 
      await load(); 
    }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function act(event: FormEvent) {
    event.preventDefault();
    if (!app) return;
    if (!actions.includes(decision)) { 
      setDecision('note'); 
      setConfirming(false); 
      setError('The application status changed. Select the action again.'); 
      return; 
    }
    if (!confirming) { setConfirming(true); return; }
    setBusy(true); setError(''); setSuccess('');
    try {
      await partnerRequest(`/api/admin/applications/${id}`, { 
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ version: app.version, decision, feedback, asset: asset || null, safety }) 
      });
      setFeedback(''); setDecision('note'); setAsset(''); setSafety(false); setConfirming(false); 
      setSuccess('Decision recorded. The application and permissions are up to date.'); 
      await load();
    } catch (e) { 
      setError((e as Error).message); 
      setConfirming(false); 
    } finally { 
      setBusy(false); 
    }
  }

  async function older() {
    setBusy(true); setError('');
    try { 
      const result = await partnerRequest(`/api/admin/applications/${id}?before=${audit[audit.length - 1].id}`); 
      setAudit(old => [...old, ...result.audit]); 
      setHasMore(result.hasMore); 
    }
    catch (e) { setError((e as Error).message); } 
    finally { setBusy(false); }
  }

  const actions = !app ? [] : app.status === 'pending' ? ['under_review', 'information_required', 'approved', 'rejected'] : app.status === 'under_review' ? ['information_required', 'approved', 'rejected'] : app.status === 'approved' ? ['suspended'] : app.status === 'suspended' ? ['approved'] : [];
  if (app && ['pending', 'under_review', 'approved'].includes(app.status)) actions.push('approve_asset', 'reject_asset');
  actions.push('note');

  const assets = app?.partner_asset_reviews.filter(item => item.kind === 'location' || item.unit_key.startsWith('workspace:') || app.kind === 'host' || (app.data.chargers as Charger[] || []).some(unit => unit.serial === item.unit_key)) || [];
  const self = app?.user_id === reviewer;

  return (
    <main className="partner-shell admin-review-shell">
      <AdminReviewHeader />
      <Link className="admin-back-link" href="/admin/applications"><ArrowLeft size={16} /> Application queue</Link>
      {error && (
        <div className="partner-alert" role="alert">
          {error}
          <button className="btn btn-outline" disabled={busy} onClick={() => { setError(''); setLoading(true); load().catch(e => setError(e.message)).finally(() => setLoading(false)); }}>
            Reload application
          </button>
        </div>
      )}
      {success && <p className="partner-success" role="status">{success}</p>}
      {loading ? <p role="status">Loading application…</p> : app && <>
        <header className="partner-form-header">
          <span className="eyebrow">{app.kind === 'host' ? 'CHARGING HOST' : 'STATION OWNER'}</span>
          <h1>{display(app.data.legalName || app.data.businessName)}</h1>
          <span className={`partner-status ${app.status}`}>{reviewLabels[app.status]}</span>
          <p className="admin-reference">{app.reference} · Version {app.version}</p>
          <p>Submitted {app.submitted_at ? new Date(app.submitted_at).toLocaleString() : '—'}{app.approved_at && <> · Last approval {new Date(app.approved_at).toLocaleString()}</>}</p>
        </header>
        <div className="admin-review-grid">
          <div>
            <section className="partner-panel">
              <h2>Application details</h2>
              {stepsFor(app.kind).filter(step => !step.review).map(step => (
                <details className="admin-review-section" key={step.title} open>
                  <summary>{step.title}</summary>
                  <dl className="admin-detail-list">
                    {step.fields.map(field => field.key === 'chargers' ? null : (
                      <div key={field.key}><dt>{field.label}</dt><dd>{display(app.data[field.key])}</dd></div>
                    ))}
                  </dl>
                  {step.equipment && (app.data.chargers as Charger[] || []).map((unit, index) => (
                    <div className="partner-unit" key={index}>
                      <h3>{unit.name}</h3>
                      <dl className="admin-detail-list">
                        {Object.entries(unit).map(([key, value]) => (
                          <div key={key}><dt>{key}</dt><dd>{display(value)}</dd></div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </details>
              ))}
              <dl className="admin-detail-list">
                <div><dt>Policy version accepted</dt><dd>{display(app.data.policyVersion)}</dd></div>
                <div><dt>Policy acceptance</dt><dd>{display(app.data.acceptedPolicies)}</dd></div>
                <div><dt>Private storage consent</dt><dd>{display(app.data.privacyConsent)}</dd></div>
              </dl>
            </section>

            <section className="partner-panel">
              <div className="admin-section-heading">
                <div><LockKeyhole size={20} /><h2>Private evidence</h2></div>
              </div>
              <p className="small-note">Preview links expire in 60 seconds. Each link request is recorded. PDFs download separately.</p>
              {app.verification_documents?.length ? app.verification_documents.map(doc => (
                <div className="partner-document" key={doc.id}>
                  <div>
                    <strong>{documentLabels[doc.kind] || doc.kind}</strong>
                    <p className="small-note">{doc.filename} · {Math.ceil(doc.size / 1024)} KB{doc.unit_serial && ` · ${doc.unit_serial}`}</p>
                  </div>
                  <button className="btn btn-outline" disabled={busy} onClick={() => viewDocument(doc.id)}><FileText size={16} /> Preview</button>
                </div>
              )) : <p>No verification files.</p>}
            </section>

            <section className="partner-panel">
              <h2>Location & charger verification</h2>
              <p className="small-note">These are private proposals. Partner approval and safety verification are separate. Publication is handled in the later platform integration phase.</p>
              {assets.map(item => (
                <article className="admin-asset" key={item.id}>
                  <div>
                    <strong>{item.kind === 'location' ? 'Location' : 'Charger'} · {String(item.snapshot.name || item.snapshot.listingName || item.unit_key)}</strong>
                    <span className={`partner-status ${item.status}`}>{reviewLabels[item.status]}</span>
                  </div>
                  <p>{item.kind === 'location' ? `${display(item.snapshot.address)} · ${display(item.snapshot.latitude)}, ${display(item.snapshot.longitude)}` : `${display(item.snapshot.manufacturer)} · ${display(item.snapshot.model)} · ${display(item.snapshot.power)} kW`}</p>
                  <small>Safety review: {item.safety_verified ? 'Confirmed' : 'Not confirmed'}{item.reviewed_at && ` · ${new Date(item.reviewed_at).toLocaleString()}`}</small>
                  <details>
                    <summary>Inspect current verification details</summary>
                    <dl className="admin-detail-list">
                      {Object.entries(item.snapshot).map(([key, value]) => (
                        <div key={key}><dt>{key.replace(/([A-Z])/g, ' $1')}</dt><dd>{display(value)}</dd></div>
                      ))}
                    </dl>
                  </details>
                  {app.partner_workspace_resources?.find(resource => resource.review_id === item.id)?.photos.map(photo => (
                    <div className="partner-file" key={photo.id}>
                      <span>{photo.filename}</span>
                      <button className="btn btn-outline" disabled={busy} onClick={() => viewDocument(photo.id, true)}>Preview photograph</button>
                    </div>
                  ))}
                </article>
              ))}
            </section>

            <section className="partner-panel">
              <h2>Review history</h2>
              <p className="small-note">Internal notes stay in this administrator view. Decision feedback also appears on the applicant’s tracking page.</p>
              {audit.length ? audit.map(item => (
                <article className="partner-event" key={item.id}>
                  <span>{new Date(item.created_at).toLocaleString()} · {item.action.replaceAll('_', ' ')}</span>
                  <p>{item.message}</p>
                  <small className="admin-actor">Administrator / actor: {item.actor_id}{item.target_id && ` · Item ${item.target_id}`}</small>
                  {!!(item.previous_state || item.next_state) && <p className="small-note">{stateLabel(item.previous_state)} → {stateLabel(item.next_state)}</p>}
                </article>
              )) : <p>No administrator actions yet.</p>}
              {hasMore && <button className="btn btn-outline" disabled={busy} onClick={older}>Load earlier history</button>}
            </section>
          </div>

          <aside className="partner-panel admin-decision">
            <ShieldCheck size={28} />
            <h2>Record a decision</h2>
            {self ? <p className="partner-alert">Another administrator must review your own application.</p> : <p className="small-note">Approval assigns the applicant’s dedicated partner portal. Suspension restricts that portal. Internal notes are private.</p>}
            <form onSubmit={act} onChange={() => setConfirming(false)}>
              <fieldset disabled={busy || self}>
                <label>Action
                  <select value={actions.includes(decision) ? decision : 'note'} onChange={e => { setDecision(e.target.value); setSafety(false); }}>
                    {actions.map(action => (
                      <option key={action} value={action}>{action === 'approved' && app.status === 'suspended' ? 'Reinstate partner' : actionNames[action]}</option>
                    ))}
                  </select>
                </label>
                {decision.endsWith('_asset') && (
                  <>
                    <label>Verification item
                      <select required value={asset} onChange={e => { setAsset(e.target.value); setSafety(false); }}>
                        <option value="">Choose location or charger</option>
                        {assets.map(item => (
                          <option value={item.id} key={item.id}>{item.kind === 'location' ? 'Location' : 'Charger'} · {String(item.snapshot.name || item.snapshot.listingName || item.unit_key)}</option>
                        ))}
                      </select>
                    </label>
                    {decision === 'approve_asset' && (
                      <label className="partner-consent">
                        <input type="checkbox" required checked={safety} onChange={e => setSafety(e.target.checked)} /> I have reviewed the relevant safety and verification evidence for this item.
                      </label>
                    )}
                  </>
                )}
                <label>{decision === 'note' ? 'Internal review note' : 'Feedback for the applicant'}
                  <textarea required minLength={3} maxLength={4000} rows={5} value={feedback} onChange={e => setFeedback(e.target.value)} />
                </label>
                {confirming && (
                  <div className="partner-alert" role="status">
                    <strong>Confirm: {actionNames[decision]}</strong>
                    <p>{feedback}</p>
                    <small>{decision === 'note' ? 'Only administrators can read this note.' : 'This feedback will be visible to the applicant.'}</small>
                  </div>
                )}
                <button className="btn btn-primary" type="submit">
                  {busy ? 'Saving…' : confirming ? 'Confirm & save decision' : 'Review decision'}
                </button>
                {confirming && <button className="btn btn-outline" type="button" onClick={() => setConfirming(false)}>Cancel</button>}
              </fieldset>
            </form>
          </aside>
        </div>
      </>}
      {preview && (
        <div className="partner-preview" role="dialog" aria-modal="true" aria-labelledby="admin-preview-title">
          <div>
            <button ref={closeRef} className="btn btn-outline" onClick={() => setPreview(null)}><X size={16} /> Close</button>
            <h2 id="admin-preview-title">Private verification document</h2>
            <p>This preview closes before its link expires.</p>
            {preview.mime === 'application/pdf' ? (
              <a className="btn btn-primary" href={preview.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Download PDF</a>
            ) : (
              <img src={preview.url} alt="Applicant verification evidence" referrerPolicy="no-referrer" />
            )}
          </div>
        </div>
      )}
    </main>
  );
}