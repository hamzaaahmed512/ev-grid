const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('../frontend/node_modules/typescript');
const React = require('../frontend/node_modules/react');
const { renderToStaticMarkup } = require('../frontend/node_modules/react-dom/server');

const frontend = path.resolve('frontend');
let checks = 0;

function check(label, fn) {
  fn();
  checks += 1;
  console.log(`✓ ${label}`);
}

function createLoader(mocks = {}) {
  const cache = new Map();
  function load(file) {
    if (file.endsWith('.css')) return {};
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    vm.runInNewContext(
      source,
      {
        exports: module.exports,
        module,
        console,
        process: { env: {} },
        process,
        window: mocks.__window,
        require: (name) => {
          if (name.endsWith('.css')) return {};
          if (Object.hasOwn(mocks, name)) return mocks[name];
          if (name.startsWith('@/') || name.startsWith('.')) {
            const base = name.startsWith('@/')
              ? path.join(frontend, name.slice(2))
              : path.resolve(path.dirname(file), name);
            const candidates = [base, ...['.ts', '.tsx', '.js'].map((ext) => base + ext)];
            const resolved = candidates.find(
              (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
            );
            if (resolved) return load(resolved);
          }
          return require(require.resolve(name, { paths: [frontend] }));
        },
      },
      { filename: file },
    );
    return module.exports;
  }
  return load;
}

function renderWithAudience(audience) {
  const load = createLoader({
    'next/link': {
      __esModule: true,
      default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
    },
    'next/image': {
      __esModule: true,
      default: ({ src, alt, fill, priority, ...props }) =>
        React.createElement('img', { src, alt, ...props }),
    },
    'next/navigation': {
      usePathname: () => '/',
      useRouter: () => ({ push: () => {} }),
    },
    '@/lib/use-audience': {
      useAudience: () => [audience, () => {}],
    },
    '@/lib/auth-context': {
      useAuth: () => ({
        user: { name: 'Saif Malik', profile_image_url: null },
        session: { user: { id: 'u1' } },
        roles: ['driver'],
        rolesError: null,
        rolesLoading: false,
        loading: false,
        logout: async () => {},
      }),
    },
  });

  const Header = load(path.join(frontend, 'components/PublicSiteHeader.tsx')).default;
  const Home = load(path.join(frontend, 'components/MarketplaceHome.tsx')).default;
  return {
    headerHtml: renderToStaticMarkup(React.createElement(Header, { active: 'Home' })),
    homeHtml: renderToStaticMarkup(
      React.createElement(Home, { stations: [], loading: false, error: '' }),
    ),
  };
}

check('Drivers header and hero render segmented toggle, CTAs, trust indicators, and 3 feature cards', () => {
  const { headerHtml, homeHtml } = renderWithAudience('drivers');
  assert.ok(headerHtml.includes('ev-audience-toggle'));
  assert.ok(headerHtml.includes('data-audience="drivers"'));
  assert.ok(headerHtml.includes('Dashboard'));
  assert.ok(headerHtml.includes('ev-header-divider'));
  for (const html of [headerHtml, homeHtml]) {
    assert.ok(!html.includes('href="/marketplace') && !html.includes('href="/services'));
  }

  assert.ok(homeHtml.includes('EV charging'));
  assert.ok(homeHtml.includes('made easy'));
  assert.ok(homeHtml.includes('Watch Demo'));
  assert.ok(homeHtml.includes('10K+'));
  assert.ok(homeHtml.includes('500K+'));
  assert.ok(homeHtml.includes('Greener Tomorrow'));
  assert.ok(homeHtml.includes('ev-trust-divider'));
  assert.ok(homeHtml.includes('ev-trust-label'));
  assert.ok(homeHtml.includes('Go Anywhere'));
  assert.ok(homeHtml.includes('Explore EV Grid App'));
  assert.ok(homeHtml.includes('Find your charging receipt'));
});

check('Businesses toggle transforms header CTA, hero, and commercial infrastructure cards', () => {
  const { headerHtml, homeHtml } = renderWithAudience('businesses');
  assert.ok(headerHtml.includes('data-audience="businesses"'));
  assert.ok(headerHtml.includes('Register Station'));
  assert.ok(headerHtml.includes('href="/collaborator/register?kind=station"'));
  for (const html of [headerHtml, homeHtml]) {
    assert.ok(!html.includes('href="/marketplace') && !html.includes('href="/services'));
  }

  assert.ok(homeHtml.includes('built to scale'));
  assert.ok(homeHtml.includes('Register a Station'));
  assert.ok(homeHtml.includes('Station Management'));
  assert.ok(homeHtml.includes('Revenue &amp; Analytics'));
  assert.ok(homeHtml.includes('Host &amp; Landowners'));
});

console.log(`\nPassed ${checks} SaaS landing & toggle checks.`);
