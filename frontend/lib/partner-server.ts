import { NextResponse } from 'next/server';
import { createClient } from './supabase/server';
import { createClient as createStorageClient } from '@supabase/supabase-js';

export async function partnerSession(request: Request) {
  const origin = request.headers.get('origin');
  if (request.method!=='GET' && origin && origin !== new URL(request.url).origin) throw new Response('Invalid request origin', {status:403});
  const client = await createClient();
  const { data: {user}, error } = await client.auth.getUser();
  if (error || !user) throw new Response('Please sign in to continue.', {status:401});
  if (!user.email_confirmed_at) throw new Response('Verify your email before starting a collaborator application.', {status:403});
  return {client,user};
}
export const noStore = {'Cache-Control':'private, no-store'};
export const json = (data: unknown,status=200) => NextResponse.json(data,{status,headers:noStore});
export function failure(error: unknown) {
  if(error instanceof Response)return error;
  return json({error:'Partner applications are temporarily unavailable. Please try again. If setup is new, apply the onboarding and admin verification migrations.'},503);
}
export function privateStorage() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!key||!url)throw new Response('Private document storage is not configured yet.',{status:503});
  return createStorageClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}).storage.from('partner-verification');
}
export async function readBody(request: Request) {
  const raw=await request.text();
  if(raw.length>100000)throw new Response('Application is too large.',{status:413});
  try{const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw new Response('Invalid application data.',{status:400});}
}
export const uuid = (value:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
