import type {ReactNode} from 'react';
import {Inbox,RefreshCw} from 'lucide-react';
export function PageHeading({eyebrow,title,description,action}:{eyebrow?:string;title:string;description?:string;action?:ReactNode}){return <div className="ui-page-heading"><div>{eyebrow&&<p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{action&&<div className="ui-heading-actions">{action}</div>}</div>;}
export function LoadingState({ label = 'Loading your records' }: { label?: string }) {
  return (
    <div className="ui-loading">
      <div className="ui-loading-bar" role="progressbar" aria-label={label}>
        <span aria-hidden="true" />
      </div>
    </div>
  );
}
export function EmptyState({title,description,action}:{title:string;description:string;action?:ReactNode}){return <section className="ui-empty"><span><Inbox size={27}/></span><h2>{title}</h2><p>{description}</p>{action}</section>;}
export function ErrorNotice({message,retry}:{message:string;retry?:()=>void}){return <div className="ui-notice error" role="alert"><p>{message}</p>{retry&&<button className="btn btn-outline" onClick={retry}><RefreshCw size={15}/>Try again</button>}</div>;}
export function StatusBadge({status}:{status:string}){const label=status.toLowerCase().replaceAll('_',' '),tone=['active','in_progress','confirmed','approved','available','completed'].includes(status.toLowerCase())?'positive':['cancelled','rejected','offline','faulted','suspended'].includes(status.toLowerCase())?'negative':['requested','pending','under_review','information_required'].includes(status.toLowerCase())?'pending':'neutral';return <span className={`ui-status ${tone}`}><i/>{label}</span>;}
