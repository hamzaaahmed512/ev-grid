'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PublicSiteHeader from './PublicSiteHeader';
import { partnerRequest } from './PartnerOnboarding';
type Inbox={unread:number;total:number;items:{id:number;message:string;href:string;created_at:string;read_at:string|null}[]};
export default function NotificationCenter(){
 const [data,setData]=useState<Inbox|null>(null),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=useCallback(async()=>{setBusy(true);setError('');try{setData(await partnerRequest(`/api/notifications?page=${page}`));}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[page]);
 useEffect(()=>{load();},[load]);
 async function read(id:number|null){setBusy(true);try{await partnerRequest('/api/notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})});await load();window.dispatchEvent(new Event('ev-notifications-changed'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <><PublicSiteHeader/><main id="public-content" className="container standalone-page platform-inbox"><div className="section-title"><div><span className="eyebrow">YOUR EV GRID</span><h1>Notifications</h1><p>{data?.unread||0} unread · Updates from your charging journey.</p></div><button className="btn btn-outline" disabled={busy||!data?.unread} onClick={()=>read(null)}>Mark all read</button></div>{error&&<p className="partner-alert" role="alert">{error}</p>}{busy&&!data?<p role="status">Loading notifications…</p>:data?.items.length?data.items.map(item=><article className={`partner-panel platform-notification ${!item.read_at?'unread':''}`} key={item.id}><div><Link href={item.href}>{item.message}</Link><time>{new Date(item.created_at).toLocaleString()}</time></div>{!item.read_at&&<button disabled={busy} className="btn btn-outline" onClick={()=>read(item.id)}>Mark read</button>}</article>):<div className="partner-panel workspace-empty"><h2>You’re all caught up.</h2><p>Application, reservation and review activity will appear here.</p></div>}<div className="admin-pagination"><button className="btn btn-outline" disabled={busy||page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page}</span><button className="btn btn-outline" disabled={busy||page*20>=(data?.total||0)} onClick={()=>setPage(page+1)}>Next</button></div><p className="small-note">These are in-app updates. Email delivery is not configured.</p></main></>;
}
