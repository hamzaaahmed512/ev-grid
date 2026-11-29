import { createClient as createServiceClient } from '@supabase/supabase-js';
import { json } from '@/lib/partner-server';
export async function GET(_request: Request,{params}:{params:Promise<{id:string}>}){
 const id=Number((await params).id);
 if(!Number.isSafeInteger(id)||id<1)return json({error:'Photograph not found.'},404);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return json({error:'Photograph service unavailable.'},503);
 try{
  const client=createServiceClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const result=await client.rpc('catalog_business_photo',{station:id});
  if(result.error||!result.data?.path)return json({error:'Photograph not found.'},404);
  const {data,error}=await client.storage.from('partner-verification').download(result.data.path);
  if(error||!data||data.size>4194304||!['image/jpeg','image/png','image/webp'].includes(result.data.mime))return json({error:'Photograph unavailable.'},404);
  return new Response(await data.arrayBuffer(),{headers:{'Content-Type':result.data.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
 }catch{return json({error:'Photograph service unavailable.'},503);}
}
