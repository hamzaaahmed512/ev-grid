'use client';
import { useState } from 'react';
import { partnerRequest } from '@/lib/partner-request';
export default function TestingBookingActions({booking,status,onChange}:{booking:number;status:string;onChange:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function run(action:string){setBusy(true);setMessage('');try{await partnerRequest('/api/testing/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({booking,action})});setMessage(action==='pay'?'Simulated payment saved. You can now start a simulated session.':'Simulation saved.');onChange();}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}
 return <section className="testing-booking-panel"><span className="badge amber">Software simulation</span><p>No real charger, payment or property access is involved.</p>{status==='CONFIRMED'&&<div className="inline-actions"><button className="btn btn-outline" disabled={busy} onClick={()=>run('pay')}>Simulate payment</button><button className="btn btn-primary" disabled={busy} onClick={()=>run('start')}>Start simulation</button></div>}{status==='IN_PROGRESS'&&<button className="btn btn-primary" disabled={busy} onClick={()=>run('complete')}>Complete simulation</button>}{status==='REQUESTED'&&<p>Awaiting the partner’s approval.</p>}{message&&<p role="status">{message}</p>}</section>;
}
