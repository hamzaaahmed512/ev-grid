import { partnerSession, json, failure, readBody } from '@/lib/partner-server';
import { initialData } from '@/lib/partner-schema';
import { readRoles } from '@/lib/roles';
export async function GET(request: Request) {
  try {
    const {client,user}=await partnerSession(request);
    const {data,error}=await client.from('partner_applications').select('*,verification_documents(*),partner_application_events(*),partner_asset_reviews(id,kind,unit_key,status,safety_verified)').eq('user_id',user.id).order('created_at',{ascending:false});
    if(error)throw error;
    const config=await client.from('partner_requirements').select('*');
    if(config.error)throw config.error;
    return json({applications:data,requirements:config.data,roles:await readRoles(client,user.id)});
  } catch(error){return failure(error);}
}
export async function POST(request: Request) {
  try {
    const {client,user}=await partnerSession(request);
    const body=await readBody(request);
    if(!['host','station'].includes(body.kind))return json({error:'Choose a partner type.'},400);
    const existing=await client.from('partner_applications').select('*').eq('user_id',user.id).eq('kind',body.kind).maybeSingle();
    if(existing.error)throw existing.error;
    if(existing.data)return json(existing.data);
    const {data,error}=await client.from('partner_applications').insert({user_id:user.id,kind:body.kind,data:initialData()}).select().single();
    if(error?.code==='23505')return json({error:'A draft already exists. Reload to resume it.'},409);
    if(error)throw error;
    return json(data,201);
  }catch(error){return failure(error);}
}
