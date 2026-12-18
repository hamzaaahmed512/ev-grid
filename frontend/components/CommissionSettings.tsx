'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { partnerRequest } from '@/lib/partner-request';
/** Admin setting for the commission EV Grid takes on charging bookings. */
export default function CommissionSettings(){
 const [rate,setRate]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(true);
 useEffect(()=>{let alive=true;createClient().from('marketplace_configuration').select('commission_bps').eq('id',true).single().then(({data,error})=>{if(alive){if(error)setMessage('Commission settings couldn’t be loaded. Please try again shortly.');else setRate(String(data.commission_bps/100));setBusy(false);}});return()=>{alive=false;};},[]);
 return <section className="partner-panel platform-partner"><h2>Booking commission</h2><p>Applies to new journal entries. Previous records keep their original commission snapshot. Production payments and payouts remain disabled.</p>{message&&<p role="status">{message}</p>}<form onSubmit={async e=>{e.preventDefault();if(!window.confirm('Apply this commission percentage to future charging bookings?'))return;setBusy(true);setMessage('');try{await partnerRequest('/api/admin/commission',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({basisPoints:Math.round(Number(rate)*100)})});setMessage('Commission updated for new entries.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}><label>Commission percentage<input required type="number" min={0} max={100} step="0.01" value={rate} onChange={e=>setRate(e.target.value)}/></label><button className="btn btn-primary" disabled={busy||rate===''}>Save commission</button></form></section>;
}
