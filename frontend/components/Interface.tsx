import type {ReactNode} from 'react';
import {Inbox,RefreshCw} from 'lucide-react';
export function PageHeading({eyebrow,title,description,action}:{eyebrow?:string;title:string;description?:string;action?:ReactNode}){return <div className="ui-page-heading"><div>{eyebrow&&<p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{action&&<div className="ui-heading-actions">{action}</div>}</div>;}
/**
 * Skeleton placeholder shaped like the content that is loading.
 * 'list' suits tables and record lists; 'page' suits a whole dashboard page.
 */
export function LoadingState({ label = 'Loading your records', variant = 'list' }: { label?: string; variant?: 'list' | 'page' }) {
  return (
    <div className={`ui-skeleton ui-skeleton-${variant}`} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {variant === 'page' ? <PageSkeleton /> : <ListSkeleton />}
    </div>
  );
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="sk-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="sk-row" key={index}>
          <i className="sk sk-avatar" />
          <div className="sk-lines"><i className="sk sk-line" /><i className="sk sk-line sk-short" /></div>
          <i className="sk sk-pill" />
        </div>
      ))}
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="sk-page" aria-hidden="true">
      <div className="sk-heading"><i className="sk sk-eyebrow" /><i className="sk sk-title" /><i className="sk sk-line sk-short" /></div>
      <div className="sk-tiles">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="sk-tile" key={index}><i className="sk sk-icon" /><i className="sk sk-number" /><i className="sk sk-line sk-short" /></div>
        ))}
      </div>
      <div className="sk-split">
        <div className="sk-panel"><i className="sk sk-line sk-short" /><ListSkeleton rows={3} /></div>
        <div className="sk-panel"><i className="sk sk-line sk-short" /><ListSkeleton rows={3} /></div>
      </div>
    </div>
  );
}

/**
 * Route-level skeleton. Outside the portal frame it also draws the sidebar and
 * top bar, so the page keeps its shape while the server responds.
 */
export function PortalSkeleton({ label }: { label: string }) {
  return (
    <div className="sk-portal">
      <aside className="sk-sidebar" aria-hidden="true">
        <i className="sk sk-brand" />
        {Array.from({ length: 7 }, (_, index) => <i className="sk sk-nav" key={index} />)}
      </aside>
      <div className="sk-portal-body">
        <div className="sk-topbar" aria-hidden="true"><i className="sk sk-crumb" /><i className="sk sk-avatar" /></div>
        <div className="sk-portal-content"><LoadingState label={label} variant="page" /></div>
      </div>
    </div>
  );
}
export function EmptyState({title,description,action}:{title:string;description:string;action?:ReactNode}){return <section className="ui-empty"><span><Inbox size={27}/></span><h2>{title}</h2><p>{description}</p>{action}</section>;}
export function ErrorNotice({message,retry}:{message:string;retry?:()=>void}){return <div className="ui-notice error" role="alert"><p>{message}</p>{retry&&<button className="btn btn-outline" onClick={retry}><RefreshCw size={15}/>Try again</button>}</div>;}
export function StatusBadge({status}:{status:string}){const label=status.toLowerCase().replaceAll('_',' '),tone=['active','in_progress','confirmed','approved','available','completed'].includes(status.toLowerCase())?'positive':['cancelled','rejected','offline','faulted','suspended'].includes(status.toLowerCase())?'negative':['requested','pending','under_review','information_required'].includes(status.toLowerCase())?'pending':'neutral';return <span className={`ui-status ${tone}`}><i/>{label}</span>;}
