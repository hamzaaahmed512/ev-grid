const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('../frontend/node_modules/typescript');
const React = require('../frontend/node_modules/react');
const { renderToStaticMarkup } = require('../frontend/node_modules/react-dom/server');
const frontend = path.resolve('frontend');
let checks = 0;
const check = (label, run) => { run(); checks++; console.log('✓ ' + label); };

function loader(mocks = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    vm.runInNewContext(source, {
      exports: module.exports, module, Response, URL, console, TextEncoder, crypto: require('node:crypto').webcrypto,
      process: { env: mocks.__env || {} },
      require: name => {
        if (Object.hasOwn(mocks, name)) return mocks[name];
        if (name.endsWith('.module.css')) return new Proxy({}, { get: (_, key) => String(key) });
        if (name.startsWith('@/') || name.startsWith('.')) {
          const base = name.startsWith('@/') ? path.join(frontend, name.slice(2)) : path.resolve(path.dirname(file), name);
          const resolved = ['.ts', '.tsx'].map(extension => base + extension).find(fs.existsSync);
          if (resolved) return load(resolved);
        }
        return require(require.resolve(name, { paths: [frontend] }));
      },
    }, { filename: file });
    return module.exports;
  }
  return load;
}
const model = loader()('frontend/lib/navigation.ts');
check('guest and unapproved roles cannot produce privileged dashboard links', () => {
  assert.equal(model.dashboardDestination([]), null);
  assert.equal(model.authorizedDashboards(['business_owner', 'superuser']).length, 0);
});
check('only granted dashboard routes are used, including saved preferences', () => {
  assert.equal(model.dashboardDestination(['driver'], '/admin/applications'), '/dashboard/driver');
  assert.equal(model.dashboardDestination(['driver', 'host'], '/dashboard/host'), '/dashboard/host');
  assert.equal(model.dashboardDestination(['driver'], 'https://untrusted.example'), '/dashboard/driver');
  assert.equal(model.authorizedDashboards(['driver', 'host', 'station_operator', 'admin']).length, 1);
});
check('avatar inputs cannot introduce unsafe URL schemes', () => {
  for (const value of ['javascript:alert(1)', 'data:image/svg+xml,test', '//untrusted.example/picture', '/\\untrusted.example', null, {}]) assert.equal(model.avatarSource(value), undefined);
  assert.equal(model.avatarSource('https://images.example/avatar.jpg'), 'https://images.example/avatar.jpg');
  assert.equal(model.avatarSource('/avatar.png'), '/avatar.png');
});
check('hidden commerce covers Marketplace and Services pages without matching unrelated routes', () => {
  const { commerceVisible, isCommercePath } = loader()('frontend/lib/commerce-visibility.ts');
  assert.equal(commerceVisible, false);
  for (const pathname of ['/marketplace', '/marketplace/seller', '/services', '/services/appointments']) assert.ok(isCommercePath(pathname));
  for (const pathname of ['/', '/dashboard/driver', '/api/services']) assert.ok(!isCommercePath(pathname));
});
const saved = loader()('frontend/lib/use-saved-stations.ts');
check('saved station input is bounded, deduplicated and rejects invalid IDs', () => {
  assert.deepEqual(Array.from(saved.parseSavedStations('[3,3,4,-1,0,"5",null]')), [3, 4]);
  assert.equal(saved.parseSavedStations('{bad').length, 0);
  assert.equal(saved.parseSavedStations('x'.repeat(20001)).length, 0);
});

function renderHeader(roles, user = null, loading = false) {
  const load = loader({
    'next/link': { __esModule: true, default: ({ children, href, ...props }) => React.createElement('a', { ...props, href }, children) },
    'next/image': { __esModule: true, default: ({ priority, fill, ...props }) => React.createElement('img', props) },
    'next/navigation': { usePathname: () => '/', useRouter: () => ({}) },
    '@/lib/auth-context': { useAuth: () => ({ user, session: user ? { user: { id: 'test-user' } } : null, roles, rolesError: null, rolesLoading: false, loading, logout: async () => {} }) },
  });
  return renderToStaticMarkup(React.createElement(load('frontend/components/PublicSiteHeader.tsx').default));
}
check('guest navigation retains real auth and collaborator destinations', () => {
  const markup = renderHeader([]);
  for (const href of ['/login', '/login?signup=1', '/collaborator/register?kind=host', '/collaborator/register?kind=station']) assert.ok(markup.includes(`href="${href}"`));
  assert.ok(!markup.includes('aria-label="Open profile menu"'));
  assert.ok(!markup.includes('href="/dashboard/host"'));
});
check('driver navigation replaces auth CTAs with account controls', () => {
  const markup = renderHeader(['driver'], { name: 'Test Driver', profile_image_url: null });
  assert.ok(markup.includes('aria-label="Notifications"'));
  assert.ok(markup.includes('aria-label="Open profile menu"'));
  assert.ok(markup.includes('href="/dashboard/bookings"'));
  assert.ok(!markup.includes('href="/marketplace') && !markup.includes('href="/services'));
  assert.match(markup, /href="\/dashboard\/driver\?view=explore">Driver<\/a>/);
  assert.ok(markup.includes('href="/settings#account-settings"'));
  assert.ok(!markup.includes('href="/login?signup=1"'));
  assert.ok(!markup.includes('href="/admin/applications"'));
  assert.ok(markup.includes('inert=""'));
});
check('legacy multi-role grants expose only the single authorized portal', () => {
  const markup = renderHeader(['driver', 'host', 'station_operator'], { name: 'Partner', profile_image_url: null });
  assert.ok(markup.includes('href="/dashboard/station"'));
  for(const href of ['/dashboard/driver','/dashboard/host','/dashboard/bookings','/admin/applications'])assert.ok(!markup.includes(`href="${href}"`));
});
for(const [role,home] of [['driver','/dashboard/driver'],['host','/dashboard/host'],['station_operator','/dashboard/station'],['admin','/admin/applications']])check(role+' portal frame contains only its own workspace links',()=>{
 const load=loader({'next/link':{__esModule:true,default:({children,href,...props})=>React.createElement('a',{...props,href},children)},'next/image':{__esModule:true,default:({priority,...props})=>React.createElement('img',props)},'next/navigation':{usePathname:()=>home,useRouter:()=>({})},'@/lib/auth-context':{useAuth:()=>({roles:[role],user:{name:'Account'},logout:async()=>{}})},'@/lib/use-message-unread':{useMessageUnread:()=>0}});
 const html=renderToStaticMarkup(React.createElement(load('frontend/components/PortalFrame.tsx').default,{role},React.createElement('h1',null,'Workspace')));
 assert.ok(html.includes('href="'+home+'"'));for(const other of ['/dashboard/driver','/dashboard/host','/dashboard/station','/admin/applications'])if(other!==home)assert.ok(!html.includes('href="'+other+'"'));
 assert.ok(html.includes('Open portal navigation'));assert.ok(html.includes('aria-modal')===false);assert.ok(!html.includes('Switch workspace'));
 const mainSections = html.match(/<nav class="portal-module-nav" aria-label="Main sections">(.*?)<\/nav>/)?.[1];
 if (role === 'driver') {
  assert.equal(mainSections, undefined);
  assert.ok(html.includes('href="/dashboard/driver?view=explore"'));
  return;
 }
 assert.ok(mainSections);
 assert.equal((html.match(/aria-label="Main sections"/g) || []).length, 1);
 for (const href of ['/marketplace', '/services']) assert.ok(!mainSections.includes(`href="${href}"`));
});
check('auth hydration reserves account space without showing false guest controls', () => {
  const markup = renderHeader([], null, true);
  assert.ok(markup.includes('Loading account')); assert.ok(!markup.includes('href="/login?signup=1"'));
});

function renderShortcuts(roles, pathname = '/', query = '', signedIn = true) {
  const load = loader({
    'next/navigation': { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(query) },
    '@/lib/auth-context': { useAuth: () => ({ user: signedIn ? { id: 'driver' } : null, roles }) },
  });
  return renderToStaticMarkup(React.createElement(load('frontend/components/MobileBottomNavigation.tsx').default));
}
check('mobile tabs let drivers switch modules and keep saved stations in Driver', () => {
  const markup = renderShortcuts(['driver'], '/dashboard/driver', 'view=saved');
  for (const href of ['/dashboard/driver?view=explore', '/profile']) assert.ok(markup.includes(`href="${href}"`));
  for (const href of ['/marketplace', '/services']) assert.ok(!markup.includes(`href="${href}"`));
  assert.match(markup, /<a(?=[^>]*href="\/dashboard\/driver\?view=explore")(?=[^>]*aria-current="page")[^>]*>/);
  assert.ok(markup.includes('<span>Find</span>'));
});
check('guest tabs support public browsing and stay hidden on authentication screens', () => {
  const markup = renderShortcuts([], '/', 'section=Find+Chargers', false);
  assert.match(markup, /<a(?=[^>]*href="\/\?section=Find%20Chargers")(?=[^>]*aria-current="page")[^>]*>/);
  assert.ok(markup.includes('href="/login"'));
  assert.equal(renderShortcuts(['host']), '');
  assert.equal(renderShortcuts(['driver'], '/login'), '');
  assert.equal(renderShortcuts([], '/login', '', false), '');
  assert.equal(renderShortcuts(['driver'], '/collaborator/register'), '');
});

async function navigationAPI({ user, roles = ['driver'], applications = [], events = [], applicationError = false, roleError = false, eventError = false }) {
  const calls = [];
  const result = table => table === 'user_roles' ? { data: roles.map(role => ({ role })), error: roleError ? {} : null } : table === 'partner_applications' ? { data: applications, error: applicationError ? {} : null } : { data: events, error: eventError ? {} : null };
  const client = { rpc: async (name,args) => { calls.push({table:'rpc',method:name,args}); return {data:{unread:events.length,items:events},error:eventError?{}:null}; }, auth: { getUser: async () => ({ data: { user }, error: null }) }, from: table => {
    const builder = { then: (resolve, reject) => Promise.resolve(result(table)).then(resolve, reject) };
    for (const method of ['select', 'eq', 'is', 'in', 'order', 'limit']) builder[method] = (...args) => { calls.push({ table, method, args }); return builder; };
    return builder;
  } };
  const load = loader({ '@/lib/supabase/server': { createClient: async () => client }, '@/lib/partner-server': { json: (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } }) } });
  const response = await load('frontend/app/api/navigation/route.ts').GET();
  return { response, body: await response.json(), calls };
}
(async () => {
  const loadMiddleware = loader({
    'next/server': { NextResponse: { redirect: url => Response.redirect(url, 307) } },
    './lib/supabase/middleware': { updateSession: async () => new Response('continue') },
  });
  const { middleware } = loadMiddleware('frontend/middleware.ts');
  for (const pathname of ['/marketplace/vehicles', '/services/appointments']) {
    const url = new URL(pathname, 'https://ev-grid.example');
    const response = await middleware({ url: url.href, nextUrl: url });
    check(`hidden page ${pathname} redirects home`, () => {
      assert.equal(response.status, 307);
      assert.equal(response.headers.get('location'), 'https://ev-grid.example/');
    });
  }
  const preview = loader({
    __env: {
      MAINTENANCE_MODE: 'true', MAINTENANCE_USERNAME: 'test-developer',
      MAINTENANCE_PASSWORD: 'test-password', MAINTENANCE_SESSION_SECRET: 'test-signing-key-with-more-than-32-characters',
      NODE_ENV: 'production',
    },
    'next/server': { NextResponse: {
      next: () => new Response('continue'),
      redirect: (url, options = {}) => {
        const response = new Response(null, { status: options.status ?? 307, headers: { ...options.headers, location: url.href } });
        response.cookies = { set: (name, value, flags) => { response.previewCookie = { name, value, flags }; } };
        return response;
      },
    } },
    './lib/supabase/middleware': { updateSession: async () => new Response('site') },
  });
  const { middleware: previewMiddleware } = preview('frontend/middleware.ts');
  const { POST: previewLogin } = preview('frontend/app/api/maintenance/login/route.ts');
  const origin = 'https://ev-grid.example';
  const get = (path, token) => previewMiddleware({
    url: origin + path, nextUrl: new URL(path, origin), cookies: { get: () => token ? { value: token } : undefined },
  });
  const signIn = password => previewLogin(new Request(origin + '/api/maintenance/login', {
    method: 'POST', headers: { origin }, body: new URLSearchParams({ username: 'test-developer', password }),
  }));
  const blocked = await get('/dashboard/driver');
  const screen = await get('/maintenance');
  const wrong = await signIn('wrong');
  const signedIn = await signIn('test-password');
  const cookie = signedIn.previewCookie;
  const allowed = await get('/dashboard/driver', cookie?.value);
  const forged = await get('/', `999999999999.${'0'.repeat(64)}`);
  check('maintenance requires a server-verified developer sign-in for public and portal pages', () => {
    assert.equal(blocked.headers.get('location'), origin + '/maintenance');
    assert.equal(screen.status, 200);
    assert.equal(wrong.headers.get('location'), origin + '/maintenance?error=credentials');
    assert.equal(wrong.previewCookie, undefined);
    assert.equal(signedIn.headers.get('location'), origin + '/');
    assert.ok(cookie?.flags.httpOnly && cookie.flags.secure);
    assert.equal(allowed.status, 200);
    assert.equal(forged.headers.get('location'), origin + '/maintenance');
  });
  let result = await navigationAPI({ user: null });
  check('navigation API rejects unauthenticated requests', () => assert.equal(result.response.status, 401));
  result = await navigationAPI({ user: { id: 'alice' }, roles: ['driver', 'admin'], applications: [{ id: 'own-application' }], events: [{ id: 1, application_id: 'own-application', message: 'Under review' }] });
  check('admin navigation scopes applications and uses the account-scoped inbox RPC', () => {
    assert.ok(result.calls.some(call => call.table === 'partner_applications' && call.method === 'eq' && call.args[0] === 'user_id' && call.args[1] === 'alice'));
    assert.ok(result.calls.some(call => call.table === 'rpc' && call.method === 'read_platform_notifications' && call.args.requested_page === 1));
    assert.equal(result.body.userId, 'alice'); assert.equal(result.body.applicationCount, 1);
    assert.equal(result.response.headers.get('Cache-Control'), 'private, no-store');
  });
  result = await navigationAPI({ user: { id: 'alice' }, applicationError: true });
  check('failed application lookup is distinguished from no notifications', () => { assert.equal(result.body.applicationCount, null); assert.equal(result.body.updatesUnavailable, false); });
  result = await navigationAPI({ user: { id: 'alice' } });
  check('accounts without applications return a true empty state without querying events', () => {
    assert.equal(result.body.applicationCount, 0); assert.equal(result.body.updatesUnavailable, false);
    assert.ok(!result.calls.some(call => call.table === 'partner_application_events'));
  });
  result = await navigationAPI({ user: { id: 'alice' }, applications: [{ id: 'own-application' }], eventError: true });
  check('notification failures retain applicant navigation with a retry state', () => {
    assert.equal(result.body.applicationCount, 1); assert.equal(result.body.updatesUnavailable, true);
  });
  result = await navigationAPI({ user: { id: 'alice' }, roleError: true });
  check('permission lookup fails closed', () => assert.equal(result.response.status, 503));
  console.log(`Passed ${checks} navigation rendering, authorization and routing checks. No live account or login was used.`);
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
