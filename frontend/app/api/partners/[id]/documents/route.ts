import { partnerSession, json, failure, privateStorage, uuid } from '@/lib/partner-server';
import { documentLabels, editable, verifiedFileType } from '@/lib/partner-schema';
export const runtime='nodejs';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {client,user}=await partnerSession(request); const {id}=await params;
    if(!uuid(id))return json({error:'Application not found.'},404);
    const app=await client.from('partner_applications').select('status,data').eq('id',id).eq('user_id',user.id).maybeSingle();
    if(app.error)throw app.error;
    if(!app.data)return json({error:'Application not found.'},404);
    if(!editable(app.data.status))return json({error:'Application documents are locked.'},409);
    if(app.data.data.privacyConsent!==true)return json({error:'Consent to private verification storage before uploading.'},400);
    const form=await request.formData(); const file=form.get('file');const kind=String(form.get('kind'));
    const unit=String(form.get('unit')||'');
    if(unit.length>150)return json({error:'Charger serial number is too long.'},400);
    if(!(file instanceof File)||!documentLabels[kind])return json({error:'Choose a supported document.'},400);
    if(file.size<1||file.size>4194304)return json({error:'Files must be 4 MB or smaller.'},400);
    const bytes=new Uint8Array(await file.arrayBuffer());const mime=verifiedFileType(bytes);
    if(!mime||file.type!==mime)return json({error:'Upload an actual JPG, PNG, WebP or PDF file.'},400);
    if(['profile','logo','chargerPhoto','parkingPhoto','stationPhoto'].includes(kind)&&mime==='application/pdf')return json({error:'Photographs must be image files.'},400);
    const storage=privateStorage();const extension:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'};
    const path=`${user.id}/${id}/${crypto.randomUUID()}.${extension[mime]}`;
    const uploaded=await storage.upload(path,bytes,{contentType:mime,upsert:false});
    if(uploaded.error)throw uploaded.error;
    const result=await client.from('verification_documents').insert({application_id:id,kind,unit_serial:unit||null,path,filename:file.name.slice(0,150),mime,size:file.size}).select().single();
    if(result.error){await storage.remove([path]);throw result.error;}
    return json(result.data,201);
  }catch(error){return failure(error);}
}
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {client,user}=await partnerSession(request); const {id}=await params;
    const documentId=new URL(request.url).searchParams.get('document')||'';
    if(!uuid(id)||!uuid(documentId))return json({error:'Document not found.'},404);
    const result=await client.from('verification_documents').select('*').eq('id',documentId).eq('application_id',id).maybeSingle();
    if(result.error)throw result.error;
    if(!result.data)return json({error:'Document not found.'},404);
    const signed=await client.storage.from('partner-verification').createSignedUrl(result.data.path,60,{download:result.data.mime==='application/pdf'});
    if(signed.error)throw signed.error;
    return json({url:signed.data.signedUrl,mime:result.data.mime});
  }catch(error){return failure(error);}
}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {
    const {client}=await partnerSession(request); const {id}=await params;
    const documentId=new URL(request.url).searchParams.get('document')||'';
    if(!uuid(id)||!uuid(documentId))return json({error:'Document not found.'},404);
    const storage=privateStorage();
    const result=await client.from('verification_documents').delete().eq('id',documentId).eq('application_id',id).select('path').maybeSingle();
    if(result.error)throw result.error;
    if(!result.data)return json({error:'Document not found or locked.'},404);
    await storage.remove([result.data.path]); // Metadata removal immediately revokes future preview access.
    return json({removed:true});
  }catch(error){return failure(error);}
}
