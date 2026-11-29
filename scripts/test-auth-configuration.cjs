const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('../frontend/node_modules/typescript');
const source = ts.transpileModule(fs.readFileSync('frontend/lib/supabase/client.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
function load(env) {
  const scope = {
    exports: {}, process: { env }, Response,
    require: name => {
      const actual = require('../frontend/node_modules/' + name);
      if (name !== '@supabase/ssr') return actual;
      // The real SDK needs a cookie adapter when exercised outside a browser.
      return { createBrowserClient: (url, key, options) => actual.createBrowserClient(url, key, {
        ...options, isSingleton:false, cookies: {getAll:()=>[],setAll:()=>{}},
      }) };
    },
  };
  vm.runInNewContext(source, scope);
  return scope.exports;
}
(async () => {
  const missing = load({});
  const result = await missing.createClient().auth.signInWithOAuth({provider:'google'});
  assert.equal(result.data.url, null);
  assert.equal(result.error.message, missing.AUTH_CONFIGURATION_ERROR);
  const configured = load({ NEXT_PUBLIC_SUPABASE_URL:'https://test-project.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY:'public-test-key' });
  const valid = await configured.createClient().auth.signInWithOAuth({provider:'google',options:{skipBrowserRedirect:true}});
  assert.equal(new URL(valid.data.url).hostname, 'test-project.supabase.co');
  assert.equal(new URL(valid.data.url).searchParams.get('provider'),'google');
  const callbackSource=ts.transpileModule(fs.readFileSync('frontend/app/api/auth/callback/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  for(const [roles,next,expected] of [[['driver'],'/','/dashboard/driver'],[['host'],'/','/dashboard/host'],[['station_operator'],'/dashboard/driver','/dashboard/station'],[['admin'],'/register/host','/admin/applications'],[['driver'],'/register/host','/register/host'],[['host'],'/reset-password','/reset-password'],[[],'/reset-password','/reset-password'],[['driver'],'https://untrusted.example/','/dashboard/driver']]){
   const scope={exports:{},URL,console,process:{env:{NODE_ENV:'development'}},require:name=>{
    if(name==='next/server')return {NextResponse:{redirect:url=>Response.redirect(url)}};
    if(name==='@/lib/supabase/server')return {createClient:async()=>({auth:{exchangeCodeForSession:async()=>({error:null}),getUser:async()=>({data:{user:{id:'account'}}})}})};
    if(name==='@/lib/roles')return {readRoles:async()=>roles};
    if(name==='@/lib/navigation')return {dashboardDestination:grants=>({driver:'/dashboard/driver',host:'/dashboard/host',station_operator:'/dashboard/station',admin:'/admin/applications'}[grants[0]]||null)};
    if(name==='@/lib/partner-return')return {collaboratorErrorReturn:()=>'/login'};
    throw Error('Unexpected callback import '+name);
   }};
   vm.runInNewContext(callbackSource,scope);const response=await scope.exports.GET(new Request('https://ev-grid.example/api/auth/callback?code=test-code&next='+encodeURIComponent(next)));assert.equal(new URL(response.headers.get('location')).pathname,expected);
  }
  console.log('Eight OAuth/recovery callback checks passed: assigned portals, applicant returns, reset links and unsafe redirect inputs.');
  console.log('Auth configuration checks passed: missing configuration cannot redirect; configured Google URLs use the supplied project. No live sign-in was attempted.');
})().catch(error => { console.error(error.message);process.exitCode=1; });
