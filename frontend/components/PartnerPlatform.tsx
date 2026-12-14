'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { partnerRequest } from '@/lib/partner-request';
import type { WorkspaceKind } from '@/lib/workspace-types';
import PartnerReviews, { type PartnerReview } from './PartnerReviews';
type Entry={id:number;entry_type:string;sandbox:boolean;gross_minor:number;commission_minor:number;net_minor:number;reversal_of:number|null;created_at:string};
type SessionMetrics={available:boolean;completed?:number;kwh?:number|string;revenue?:number|string;avg_kwh?:number|string;avg_revenue?:number|string;avg_minutes?:number|string;price_per_kwh?:number|string;completion_rate?:number|string|null;cancelled?:number;monthly?:{month:string;sessions:number;kwh:number|string;revenue:number|string}[];by_station?:{station_id:number;sessions:number;kwh:number|string;revenue:number|string}[]};
type Report={sessions?:SessionMetrics;booking_hours?:{hour:number;reservations:number}[];commission_bps:number;production_enabled:boolean;transactions:Entry[];monthly:{month:string;gross_minor:number;net_minor:number}[];stations:{id:number;name:string;bookings:number;completed:number}[];reviews:PartnerReview[]};
const money=(minor:number)=>new Intl.NumberFormat('en-PK',{style:'currency',currency:'PKR'}).format(minor/100);
function download(rows:(string|number)[][]){const csv=rows.map(row=>row.map(v=>'"'+(typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:String(v)).replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download='ev-grid-revenue.csv';link.click();URL.revokeObjectURL(url);}
export default function PartnerPlatform({kind,section}:{kind:WorkspaceKind;section:'analytics'|'earnings'|'reviews'}){
 const [data,setData]=useState<Report|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[amount,setAmount]=useState('1000'),[action,setAction]=useState('payment'),[original,setOriginal]=useState(''),[key,setKey]=useState(''),[mode,setMode]=useState<'production'|'sandbox'>('production'),[notice,setNotice]=useState('');
 const load=useCallback(async()=>{setBusy(true);setError('');try{setData(await partnerRequest(`/api/workspaces/${kind}/platform`));}catch(e){setError((e as Error).message);}finally{setBusy(false);}},[kind]);
 useEffect(()=>{load();setKey(crypto.randomUUID());},[load]);
 if(!data)return <section className="partner-panel">{error?<p role="alert">{error}</p>:<p role="status">Loading account records…</p>}{error && <button className="btn btn-outline" disabled={busy} onClick={load}>Retry</button>}</section>;
 if(section==='reviews')return <PartnerReviews reviews={data.reviews} stations={data.stations} busy={busy} reload={load}/>;
 const visible=data.transactions.filter(t=>t.sandbox===(mode==='sandbox'));
 return <section className="platform-partner"><div className="workspace-section-heading"><h2>{section==='analytics'?'Charging analytics':'Transactions & payouts'}</h2><div className="inline-actions"><button className="btn btn-outline" disabled={busy} onClick={load}>{busy ? 'Refreshing…' : 'Refresh'}</button><Link className="link-button" href="/notifications">Notifications</Link></div></div>{error&&<p role="alert" className="partner-alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {section==='analytics'?<SessionAnalytics report={data}/>:<>
 <div className="partner-panel"><h3>Provider-confirmed revenue</h3><p>Commission: {data.commission_bps/100}%. Production collection and withdrawals are disabled until an authorized payment provider, verified payout accounts and settlement adapter are configured.</p><p className="small-note">Reservation completion and charging estimates are not recorded as paid revenue. Sandbox records are excluded from these totals.</p></div>
 <div className="partner-panel"><div className="workspace-section-heading"><h3>Monthly revenue · Last 12 recorded months</h3><button className="btn btn-outline" disabled={!data.monthly.length} onClick={()=>download([['Month','Gross minor units PKR','Net earnings minor units PKR'],...data.monthly.map(m=>[m.month,m.gross_minor,m.net_minor])])}>Export CSV</button></div>{data.monthly.length?<><div className="platform-revenue-chart" aria-label="Monthly net earnings">{data.monthly.map(m=><div key={m.month}><span>{m.month}</span><meter min={0} max={Math.max(1,...data.monthly.map(m=>Number(m.net_minor)))} value={Math.max(0,Number(m.net_minor))}/><strong>{money(Number(m.net_minor))}</strong></div>)}</div><div className="table-wrap ev-table-region" role="region" aria-label="Monthly revenue" tabIndex={0}><table className="ev-data-table"><thead><tr><th scope="col">Month</th><th scope="col">Customer payments less refunds</th><th scope="col">Partner earnings</th></tr></thead><tbody>{data.monthly.map(m=><tr key={m.month}><td>{m.month}</td><td>{money(Number(m.gross_minor))}</td><td>{money(Number(m.net_minor))}</td></tr>)}</tbody></table></div></>:<p>No provider-confirmed revenue records yet.</p>}</div>
 <section className="partner-panel"><h3>Transaction journal</h3><label>Records<select value={mode} onChange={e=>setMode(e.target.value as 'production'|'sandbox')}><option value="production">Real provider records</option><option value="sandbox">Sandbox — no real money</option></select></label><p className="small-note">Most recent 100 journal entries. Corrections use reversal entries; previous records stay unchanged.</p>{visible.length?<div className="table-wrap ev-table-region" role="region" aria-label="Transaction journal" tabIndex={0}><table className="ev-data-table"><thead><tr><th scope="col">Entry</th><th scope="col">Type</th><th scope="col">Gross</th><th scope="col">Commission</th><th scope="col">Net</th></tr></thead><tbody>{visible.map(t=><tr key={t.id}><td>#{t.id} · {new Date(t.created_at).toLocaleDateString()}</td><td>{t.sandbox?'Sandbox ':''}{t.entry_type}{t.reversal_of?` · reversal #${t.reversal_of}`:''}</td><td>{money(t.gross_minor)}</td><td>{money(t.commission_minor)}</td><td>{money(t.net_minor)}</td></tr>)}</tbody></table></div>:<p>No {mode} transactions.</p>}</section>
 <details className="partner-panel"><summary>Payment sandbox · No real money moves</summary><p>Exercise commission, full refunds and balance-limited payouts using test records. This does not verify a bank account or enable real withdrawals.</p><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await partnerRequest(`/api/workspaces/${kind}/platform`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,amount:Math.round(Number(amount)*100),key,original:original?Number(original):null})});setKey(crypto.randomUUID());setMode('sandbox');setNotice('Sandbox entry recorded. No real money moved.');await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><div className="workspace-fields"><label>Test operation<select value={action} onChange={e=>setAction(e.target.value)}><option value="payment">Record test payment</option><option value="refund">Full test refund</option><option value="payout">Test payout</option></select></label>{action==='refund'?<label>Sandbox payment entry<select required value={original} onChange={e=>setOriginal(e.target.value)}><option value="">Choose a payment</option>{data.transactions.filter(t=>t.sandbox&&t.entry_type==='payment').map(t=><option value={t.id} key={t.id}>#{t.id} · {money(t.gross_minor)}</option>)}</select></label>:<label>Test amount (PKR)<input required type="number" step="0.01" min="0.01" max="10000000" value={amount} onChange={e=>setAmount(e.target.value)}/></label>}</div><button disabled={busy} className="btn btn-outline">Record sandbox {action}</button></form></details>
 </>}
 </section>;
}

const num=(value:unknown)=>Number(value)||0;
const pkr=(value:number)=>`PKR ${value.toLocaleString('en-PK',{maximumFractionDigits:0})}`;
const monthName=(value:string)=>new Date(`${value}-01T00:00:00`).toLocaleDateString('en-PK',{month:'short',year:'numeric'});
function SessionAnalytics({report}:{report:Report}){
 const m=report.sessions;
 const names=new Map(report.stations.map(s=>[s.id,s.name]));
 const byStation=new Map((m?.by_station||[]).map(s=>[s.station_id,s]));
 const months=[...(m?.monthly||[])].sort((a,b)=>a.month.localeCompare(b.month));
 const peak=Math.max(1,...months.map(x=>num(x.revenue)));
 const hours=report.booking_hours||[];const busiest=hours.length?[...hours].sort((a,b)=>b.reservations-a.reservations)[0]:null;
 const tiles=[
  {label:'Completed sessions',value:num(m?.completed).toLocaleString('en-PK')},
  {label:'Energy delivered',value:`${num(m?.kwh).toLocaleString('en-PK',{maximumFractionDigits:1})} kWh`},
  {label:'Amount charged',value:pkr(num(m?.revenue))},
  {label:'Average per session',value:`${num(m?.avg_kwh).toLocaleString('en-PK',{maximumFractionDigits:1})} kWh · ${pkr(num(m?.avg_revenue))}`},
  {label:'Average session length',value:num(m?.avg_minutes)?`${Math.round(num(m?.avg_minutes))} min`:'—'},
  {label:'Average price',value:num(m?.price_per_kwh)?`PKR ${num(m?.price_per_kwh).toFixed(2)}/kWh`:'—'},
  {label:'Completion rate',value:m?.completion_rate==null?'—':`${num(m.completion_rate)}%`,note:m?.cancelled?`${m.cancelled} cancelled or no-show`:undefined},
  {label:'Busiest start hour',value:busiest?`${String(busiest.hour).padStart(2,'0')}:00`:'—',note:busiest?`${busiest.reservations} reservations`:undefined},
 ];
 if(!m?.available)return <div className="partner-panel"><h3>Charging activity</h3><p>Charging sessions aren’t set up in this environment yet.</p></div>;
 return <>
  <section className="partner-panel" aria-labelledby="session-kpis"><h3 id="session-kpis">Charging activity · All time</h3>
   <dl className="platform-kpis">{tiles.map(t=><div key={t.label}><dt>{t.label}</dt><dd>{t.value}</dd>{t.note&&<small>{t.note}</small>}</div>)}</dl>
   <p className="small-note">Calculated from reservations you marked as completed, using the energy and amount you entered.</p>
  </section>
  <section className="partner-panel" aria-labelledby="session-months"><div className="workspace-section-heading"><h3 id="session-months">By month · Last 12 months</h3><button className="btn btn-outline" disabled={!months.length} onClick={()=>download([['Month','Sessions','kWh','Amount charged PKR'],...months.map(x=>[x.month,x.sessions,num(x.kwh),num(x.revenue)])])}>Export CSV</button></div>
   {months.length?<div className="platform-month-bars">{months.map(x=><div key={x.month}><span>{monthName(x.month)}</span><i><b style={{width:`${Math.max(2,num(x.revenue)/peak*100)}%`}}/></i><strong>{pkr(num(x.revenue))}</strong><small>{x.sessions} sessions · {num(x.kwh).toLocaleString('en-PK',{maximumFractionDigits:1})} kWh</small></div>)}</div>:<p>No completed sessions yet. Mark a reservation completed from Bookings to start building your analytics.</p>}
  </section>
  <section className="partner-panel" aria-labelledby="session-stations"><h3 id="session-stations">By location</h3>
   {report.stations.length?<div className="table-wrap ev-table-region" role="region" aria-label="Activity by location" tabIndex={0}><table className="ev-data-table"><thead><tr><th scope="col">Location</th><th scope="col">Reservations</th><th scope="col">Completed</th><th scope="col">Energy</th><th scope="col">Amount charged</th></tr></thead><tbody>{report.stations.map(s=>{const x=byStation.get(s.id);return <tr key={s.id}><td>{names.get(s.id)}</td><td>{s.bookings}</td><td>{s.completed}</td><td>{x?`${num(x.kwh).toLocaleString('en-PK',{maximumFractionDigits:1})} kWh`:'—'}</td><td>{x?pkr(num(x.revenue)):'—'}</td></tr>;})}</tbody></table></div>:<p>Publish a verified location to start receiving reservations.</p>}
  </section>
 </>;
}
