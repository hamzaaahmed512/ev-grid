const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ts=require('../frontend/node_modules/typescript');
const root=path.resolve('frontend');let passed=0;
function loadModule(file,mocks,cache=new Map()){
 file=path.resolve(file);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const compiled=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(compiled,{module,exports:module.exports,URL,Response,console,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'public'}},require:name=>{
  if(name in mocks)return mocks[name];
  if(name.startsWith('.')||name.startsWith('@/'))return loadModule((name.startsWith('@/')?path.join(root,name.slice(2)):path.resolve(path.dirname(file),name))+'.ts',mocks,cache);
  throw Error('Unexpected import: '+name);
 }});return module.exports;
}
class NextResponse extends Response{
 constructor(...args){super(...args);this.values=[];this.cookies={getAll:()=>this.values,set:(name,value,options)=>{this.values.push(typeof name==='object'?name:{name,value,...options});}};}
 static next(){return new NextResponse(null,{status:200});}
 static redirect(url){return new NextResponse(null,{status:307,headers:{location:String(url)}});}
 static json(data,options){return new NextResponse(JSON.stringify(data),{...options,headers:{'Content-Type':'application/json'}});}
}
async function request(pathname,roles,{signedIn=true,roleError=false}={}){
 const cookies=new Map();
 const mod=loadModule('frontend/lib/supabase/middleware.ts',{
  'next/server':{NextResponse},
  '@supabase/ssr':{createServerClient:(_url,_key,{cookies:adapter})=>({
   auth:{getClaims:async()=>{adapter.setAll([{name:'refreshed',value:'cookie'}]);return{data:signedIn?{claims:{sub:'account'}}:null,error:null};}},
   from:()=>({select:()=>({eq:()=>({is:async()=>({data:roles.map(role=>({role})),error:roleError?{code:'denied'}:null})})})}),
  })},
 });
 return mod.updateSession({nextUrl:new URL('https://ev-grid.example'+pathname),url:'https://ev-grid.example'+pathname,cookies:{getAll:()=>[...cookies].map(([name,value])=>({name,value})),set:(name,value)=>cookies.set(name,value)}});
}
const check=(label,ok)=>{assert.ok(ok,label);passed++;};
(async()=>{
 const matrix=[['driver','/dashboard/driver','/api/bookings'],['host','/dashboard/host','/api/workspaces/host'],['station_operator','/dashboard/station','/api/workspaces/station'],['admin','/admin/applications','/api/admin/applications']];
 for(const [role,home,api] of matrix){
  check(role+' opens its own portal',(await request(home,[role])).status===200);
  check(role+' uses its own API',(await request(api,[role])).status===200);
  for(const [other,otherHome,otherAPI] of matrix){if(role===other)continue;
   const page=await request(otherHome,[role]);check(role+' redirects away from '+other,page.status===307&&new URL(page.headers.get('location')).pathname===home);
   check(role+' retains refreshed cookies on redirects',page.cookies.getAll().some(c=>c.name==='refreshed'));
   check(role+' cannot call '+other+' API',(await request(otherAPI,[role])).status===403);
  }
  check(role+' can edit shared account profile',(await request('/profile',[role])).status===200);
  check(role+' can read shared notifications',(await request('/notifications',[role])).status===200);
 }
 for(const roles of [['driver','host'],['driver','station_operator'],['driver','admin']])check('legacy mixed grants cannot open driver portal',(await request('/dashboard/driver',roles)).status===307);
 for(const role of ['driver','host','station_operator'])check(role+' can open Messages',(await request('/messages',[role])).status===200);
 check('Messages requires a signed-in account',(await request('/messages',[],{signedIn:false})).headers.get('location')==='https://ev-grid.example/login');
 check('unauthenticated API requests return 401',(await request('/api/vehicles',[],{signedIn:false})).status===401);
 check('unauthenticated pages redirect to sign-in',(await request('/dashboard/host',[],{signedIn:false})).headers.get('location')==='https://ev-grid.example/login');
 check('permission lookup failures fail closed',(await request('/api/bookings',['driver'],{roleError:true})).status===503);
 check('public catalog remains accessible',(await request('/api/stations',[],{signedIn:false})).status===200);
 console.log(`Passed ${passed} portal route, API, session-cookie and shared-account checks.`);
})().catch(error=>{console.error(error.message);process.exitCode=1;});
