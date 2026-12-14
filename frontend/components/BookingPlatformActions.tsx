'use client';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';

const STAR_WORDS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Five tappable stars (a radio group underneath, so keyboards and screen readers work). */
function StarRating({ value, onChange }: { value: number; onChange: (value: number) => void }) {
 const [hover, setHover] = useState(0);
 const shown = hover || value;
 return <fieldset className="star-rating" onMouseLeave={() => setHover(0)}>
  <legend>Your rating</legend>
  <div className="star-rating-row">
   {[1, 2, 3, 4, 5].map(n => <label key={n} onMouseEnter={() => setHover(n)} data-on={n <= shown || undefined}>
    <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} aria-label={`${n} star${n > 1 ? 's' : ''}, ${STAR_WORDS[n]}`}/>
    <Star size={34} aria-hidden="true"/>
   </label>)}
   <span className="star-rating-word" aria-hidden="true">{STAR_WORDS[shown]}</span>
  </div>
 </fieldset>;
}
export default function BookingPlatformActions({booking,status}:{booking:number;status:string}){
 const [address,setAddress]=useState<{address:string|null;accessInstructions:string|null;parkingInstructions:string|null}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false),[stars,setStars]=useState(5),[comment,setComment]=useState('');
 return <section className="platform-booking-actions">{error&&<p role="status">{error}</p>}{['CONFIRMED','ACTIVE','IN_PROGRESS'].includes(status)&&<><button disabled={busy} className="btn btn-outline" onClick={async()=>{setBusy(true);setError('');try{setAddress(await partnerRequest(`/api/bookings/${booking}/location`));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>View private arrival details</button>{address&&<div className="partner-panel"><p>{address.address||'No separate private arrival details.'}</p><p>{address.accessInstructions}</p><p>{address.parkingInstructions}</p><small>Keep this information private and use it only for your reservation.</small></div>}</>}{status==='COMPLETED'&&!reviewed&&<details><summary>Review this completed reservation</summary><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await partnerRequest('/api/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',booking,rating:stars,comment})});setReviewed(true);setError('Thank you. Your review is published.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><StarRating value={stars} onChange={setStars}/><label>Your experience<textarea minLength={3} maxLength={2000} required value={comment} onChange={e=>setComment(e.target.value)}/></label><button disabled={busy} className="btn btn-primary">Publish review</button></form></details>}</section>;
}
