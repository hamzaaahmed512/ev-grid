import { partnerSession, json, failure, readBody, uuid } from '@/lib/partner-server';
import { editable, validDraft, validateApplication } from '@/lib/partner-schema';
export async function PATCH(request: Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {client,user}=await partnerSession(request);
    const {id}=await params;
    if(!uuid(id))return json({error:'Application not found.'},404);
    const body=await readBody(request);
    const current=await client.from('partner_applications').select('*').eq('id',id).eq('user_id',user.id).maybeSingle();
    if(current.error)throw current.error;
    if(!current.data)return json({error:'Application not found.'},404);
    const app=current.data;
    if(!editable(app.status))return json({error:'This application is locked while it is being reviewed.'},409);
    if(body.version!==app.version)return json({error:'This draft changed in another tab. Reload before editing to avoid overwriting it.'},409);
    if(body.action==='submit') {
      if(!validDraft(app.kind,app.data))return json({error:'Invalid application fields. Please correct your draft.'},400);
      const errors=validateApplication(app.kind,app.data);
      if(Object.keys(errors).length)return json({error:'Complete the required application fields.',fields:errors},400);
      const config=await client.from('partner_requirements').select('*').eq('kind',app.kind).single();
      if(config.error)throw config.error;
      if(config.data.policy_version==='unconfigured')return json({error:'Partner policies are not configured yet. Your draft is safe.'},503);
      const docs=await client.from('verification_documents').select('kind').eq('application_id',id);
      if(docs.error)throw docs.error;
      const missing=(config.data.required_documents as string[]).filter(kind=>!docs.data.some(d=>d.kind===kind));
      if(missing.length)return json({error:'Upload the required verification documents.',missing},400);
      if(app.data.acceptedPolicies!==true||app.data.privacyConsent!==true||app.data.policyVersion!==config.data.policy_version)return json({error:'Review and accept the current policies.'},400);
      const result=await client.from('partner_applications').update({status:'pending'}).eq('id',id).eq('version',body.version).select().maybeSingle();
      if(result.error)throw result.error;
      return result.data?json(result.data):json({error:'This draft changed. Reload and review it again.'},409);
    }
    if(!body.data||typeof body.data!=='object'||Array.isArray(body.data)||!Number.isInteger(body.step)||body.step<0||body.step>6)return json({error:'Invalid draft.'},400);
    if(!validDraft(app.kind,body.data))return json({error:'Unsupported or invalid application fields.'},400);
    const result=await client.from('partner_applications').update({data:body.data,step:body.step}).eq('id',id).eq('version',body.version).select().maybeSingle();
    if(result.error)throw result.error;
    return result.data?json(result.data):json({error:'This draft changed. Reload before editing.'},409);
  }catch(error){return failure(error);}
}
