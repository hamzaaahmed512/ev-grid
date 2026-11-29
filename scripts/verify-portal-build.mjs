import fs from 'node:fs';
import {createRequire} from 'node:module';
import {configuration} from './lib/demo-config.mjs';
const require=createRequire(import.meta.url);
const {createBrowserClient}=require('../frontend/node_modules/@supabase/ssr');
try {
 const config=configuration();
 const origin=process.argv.includes('--origin')?process.argv[process.argv.indexOf('--origin')+1]:'http://localhost:3007';
 if(!['http://localhost:3007','http://localhost:3009','https://ev-grid-eta.vercel.app'].includes(origin))throw Error('Verification origin must be the local production preview or the existing EV Grid deployment.');
 const state=JSON.parse(fs.readFileSync('.private/evgrid-testing/credentials.json','utf8'));let checks=0;
 const portals={driver1:['/dashboard/driver','/api/bookings'],wapdatown:['/dashboard/host','/api/workspaces/host'],gulberg:['/dashboard/station','/api/workspaces/station'],admin:['/admin/applications','/api/admin/applications']};
 for(const [name,[home,api]] of Object.entries(portals)){
  const jar=new Map();
  const client=createBrowserClient(config.url,config.anonKey,{isSingleton:false,cookies:{getAll:()=>[...jar].map(([name,value])=>({name,value})),setAll:rows=>{for(const row of rows)jar.set(row.name,row.value);}}});
  try {
   const email=name+'@evgrid.example';
   const result=await client.auth.signInWithPassword({email,password:state.accounts[email].password});if(result.error)throw Error('Sign-in failed for '+name);
   const headers={Cookie:[...jar].map(([name,value])=>name+'='+value).join('; ')};
   const sections=['locations','chargers','bookings','calendar','analytics','earnings','reviews'];
   const extra=name==='driver1'?['/api/sessions/me','/dashboard/bookings','/dashboard/sessions','/dashboard/vehicles','/vehicles','/dashboard/driver?view=saved','/dashboard/driver?view=explore']:name==='admin'?['/admin/reviews','/admin/settings']:sections.map(section=>home+'/'+section).concat(name==='gulberg'?['/business','/business/stations','/business/bookings','/business/earnings','/business/stations/new']:[]);
   for(const route of [home,api,'/profile','/notifications',...extra]){
    const r=await fetch(origin+route,{headers,redirect:'manual'});
    if(r.status!==200)throw Error(`${name} ${route} returned ${r.status}`);checks++;
    if(route==='/api/bookings'){const body=await r.json();if(!body.bookings?.length)throw Error('Driver bookings unexpectedly empty');checks++;}
   }
   for(const [other,[otherHome,otherApi]] of Object.entries(portals)){
    if(other===name)continue;
    const page=await fetch(origin+otherHome,{headers,redirect:'manual'});
    if(page.status!==307||new URL(page.headers.get('location'),origin).pathname!==home)throw Error('Cross-portal page failed for '+name);checks++;
    const api=await fetch(origin+otherApi,{headers,redirect:'manual'});
    if(api.status!==403)throw Error('Cross-portal API failed for '+name);checks++;
   }
   console.log('Production portal and API isolation verified: '+name);
  } finally {await client.auth.signOut({scope:'local'});}
 }
 console.log('Passed '+checks+' authenticated production-build checks.');
}catch(error){console.error(error.message);process.exitCode=1;}
