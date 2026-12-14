import { platformSession, platformFailure } from '@/lib/platform-server';
import { json } from '@/lib/partner-server';
export async function POST(request: Request) {
  try {
    const {client}=await platformSession(request);
    const {booking,action}=await request.json();
    if(!Number.isSafeInteger(booking)||booking<1||!['pay','start','complete'].includes(action)) return json({error:'Choose a valid testing reservation and action.'},400);
    const {data,error}=await client.rpc('simulate_testing_booking',{booking,action});
    if(error)throw error;
    return json(data);
  }catch(error){return platformFailure(error, 'testing');}
}
