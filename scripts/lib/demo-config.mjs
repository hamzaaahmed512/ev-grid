import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
export const {createClient}=require('../../frontend/node_modules/@supabase/supabase-js');
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const datasetId='b4b4a485-455c-4dba-97f8-5aaba96a10e1';
export const authorizedProject='dfovofvjiirolxsxynqq';
export const accounts=[
 ['admin','Administrator','admin'],
 ['gulberg','Gulberg Station Operator','station_operator'],['dha','DHA Station Operator','station_operator'],['johartown','Johar Town Station Operator','station_operator'],['bahria','Bahria Station Operator','station_operator'],['modeltown','Model Town Station Operator','station_operator'],
 ['wapdatown','Wapda Town Host','host'],['lakecity','Lake City Host','host'],['askari','Askari XI Host','host'],['valencia','Valencia Town Host','host'],['faisaltown','Faisal Town Host','host'],
 ['driver1','EV Driver One','driver'],['driver2','EV Driver Two','driver'],['pendinghost','Pending Host Applicant','driver'],['pendingstation','Pending Station Applicant','driver'],['rejected','Rejected Applicant','driver'],['suspended','Suspended Host','driver'],
].map(([key,name,role])=>({key,name,role,email:`${key}@evgrid.example`}));
export function configuration(){
 const values={};
 for(const name of ['frontend/.env.local','.env.demo.local']){
  const filename=path.join(root,name);if(!fs.existsSync(filename))continue;
  for(const raw of fs.readFileSync(filename,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/)){
   if(!raw.trim()||raw.trim().startsWith('#'))continue;const i=raw.indexOf('=');if(i<1)continue;
   values[raw.slice(0,i).trim()]=raw.slice(i+1).trim().replace(/^(['"])(.*)\1$/,'$2');
  }
 }
 Object.assign(values,Object.fromEntries(Object.entries(process.env).filter(([key])=>['SUPABASE_URL','NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','EVGRID_SEED_PROJECT_REF'].includes(key))));
 const url=values.SUPABASE_URL||values.NEXT_PUBLIC_SUPABASE_URL;
 if(!url||new URL(url).hostname!==`${authorizedProject}.supabase.co`)throw Error('The seed target does not match the explicitly authorized Supabase project.');
 if(!values.SUPABASE_SERVICE_ROLE_KEY)throw Error('Add the project service role key to ignored frontend/.env.local. Never paste it into chat or commit it.');
 if(process.argv.includes('--project')&&process.argv[process.argv.indexOf('--project')+1]!==authorizedProject)throw Error('Project confirmation does not match.');
 if(!process.argv.includes('--project'))throw Error(`Pass --project ${authorizedProject} to confirm the exact authorized existing project.`);
 return {url,anonKey:values.NEXT_PUBLIC_SUPABASE_ANON_KEY,key:values.SUPABASE_SERVICE_ROLE_KEY,client:createClient(url,values.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})};
}
export function privateCredentials(){
 const dir=path.join(root,'.private/evgrid-testing');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const filename=path.join(dir,'credentials.json');
 let credentials=fs.existsSync(filename)?JSON.parse(fs.readFileSync(filename,'utf8')):{datasetId,project:authorizedProject,accounts:{}};
 if(credentials.datasetId!==datasetId||credentials.project!==authorizedProject)throw Error('Private credential file belongs to another dataset or project.');
 for(const account of accounts)if(!credentials.accounts[account.email])credentials.accounts[account.email]={password:'EV!'+crypto.randomBytes(21).toString('base64url')};
 fs.writeFileSync(filename,JSON.stringify(credentials,null,2)+'\n',{mode:0o600});return {credentials,filename,dir};
}
export function saveCredentials(state){fs.writeFileSync(state.filename,JSON.stringify(state.credentials,null,2)+'\n',{mode:0o600});}
export function writePrivateGuide(state){
 const text=['# EV Grid private account testing guide','',`Project: ${authorizedProject}`,`Dataset: ${datasetId}`,'','These are real Supabase Auth accounts. Fictional listings and financial simulations remain labelled test data. Keep this file private.','','| Account | Email | Password | Assigned access |','|---|---|---|---|',...accounts.map(a=>`| ${a.name} | ${a.email} | ${state.credentials.accounts[a.email].password} | ${a.key==='suspended'?'Restricted — application status only':a.role+' portal only (partner grants require application approval)'} |`),'','Sign in through the existing email/password form. Google OAuth remains unchanged.','', 'Never upload this guide to a public repository or put these passwords into frontend configuration.'];
 fs.writeFileSync(path.join(state.dir,'DEMO_TESTING.md'),text.join('\n')+'\n',{mode:0o600});
}
export async function provisionAccounts({client},state){
 // The Admin API creates real users. Server-owned metadata prevents adopting unrelated accounts on a retry.
 const existing=[];
 for(let page=1;page<=100;page++){
  const {data,error}=await client.auth.admin.listUsers({page,perPage:1000});if(error)throw Error('Supabase Auth administration is unavailable.');
  existing.push(...data.users.filter(u=>accounts.some(a=>a.email===u.email?.toLowerCase())));
  if(data.users.length<1000)break;if(page===100)throw Error('Account lookup exceeded its bound; use a scoped administrator lookup.');
 }
 for(const account of accounts){
  let user=existing.find(u=>u.email?.toLowerCase()===account.email);
  if(user&&user.app_metadata?.evgrid_dataset_id!==datasetId)throw Error(`An unrelated account already owns ${account.email}; no account or password was changed.`);
  if(!user){
   // Check for an unrelated legacy identity before the existing auth trigger can reconcile by email.
   const legacy=await client.from('users').select('id,supabase_uid').eq('email',account.email).maybeSingle();
   if(legacy.error)throw Error('Legacy identity preflight failed.');if(legacy.data)throw Error(`A pre-existing profile uses ${account.email}; review it manually before provisioning.`);
   const result=await client.auth.admin.createUser({email:account.email,password:state.credentials.accounts[account.email].password,email_confirm:true,user_metadata:{full_name:account.name},app_metadata:{evgrid_dataset_id:datasetId}});
   if(result.error)throw Error(`Auth creation failed for ${account.email}: ${result.error.code||'request rejected'}`);user=result.data.user;
  }
  if(state.credentials.accounts[account.email].id&&state.credentials.accounts[account.email].id!==user.id)throw Error('Stored account identity changed. No password was reset.');
  state.credentials.accounts[account.email].id=user.id;saveCredentials(state);
  if(!user.email_confirmed_at)throw Error(`The isolated created account ${account.email} is not confirmed; no global auth settings were changed.`);
  const role=account.role==='admin'?'admin':'driver';
  const roles=await client.from('user_roles').upsert([{user_id:user.id,role}],{onConflict:'user_id,role',ignoreDuplicates:true});
  if(roles.error)throw Error(`Account exists but role provisioning failed for ${account.email}.`);
  console.log(`Account ready: ${account.email}`);
 }
 writePrivateGuide(state);return accounts.map(a=>({...a,id:state.credentials.accounts[a.email].id}));
}
