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
  console.log('Auth configuration checks passed: missing configuration cannot redirect; configured Google URLs use the supplied project. No live sign-in was attempted.');
})().catch(error => { console.error(error.message);process.exitCode=1; });
