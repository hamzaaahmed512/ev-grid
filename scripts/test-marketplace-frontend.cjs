const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('../frontend/node_modules/typescript');
const React = require('../frontend/node_modules/react');
const { renderToStaticMarkup } = require('../frontend/node_modules/react-dom/server');

const frontend = path.resolve('frontend');
let checks = 0;

const check = async (label, run) => {
  await run();
  checks += 1;
  console.log(`✓ ${label}`);
};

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
        Response,
        URL,
        URLSearchParams,
        FormData,
        Blob,
        File: globalThis.File || class FakeFile {},
        console,
        process,
        fetch: mocks.__fetch || globalThis.fetch,
        window: mocks.__window,
        crypto: globalThis.crypto,
        require: name => {
          if (name.endsWith('.css')) return {};
          if (Object.hasOwn(mocks, name)) return mocks[name];
          if (name.startsWith('@/') || name.startsWith('.')) {
            const base = name.startsWith('@/')
              ? path.join(frontend, name.slice(2))
              : path.resolve(path.dirname(file), name);
            const candidates = [base, ...['.ts', '.tsx', '.js'].map(ext => base + ext)];
            const resolved = candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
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

(async () => {
  const fetchCalls = [];
  const mockSession = { access_token: 'mock-jwt-token' };
  const mockSupabase = {
    auth: {
      getSession: async () => ({ data: { session: mockSession }, error: null }),
      getUser: async () => ({ data: { user: { id: 'uid-1' } }, error: null }),
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: 'uid-1/1/test.jpg' }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  };

  const mockFetch = async (url, init = {}) => {
    fetchCalls.push({ url: String(url), method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    if (String(url).includes('/trigger-422')) {
      return new Response(
        JSON.stringify({ detail: [{ loc: ['body', 'title'], msg: 'String should have at least 5 characters' }] }),
        { status: 422 },
      );
    }
    if (String(url).endsWith('/favorite') && init.method === 'DELETE') {
      return new Response(null, { status: 204 });
    }
    return new Response(
      JSON.stringify({ items: [], total: 0, page: 1, page_size: 12, pages: 0 }),
      { status: 200 },
    );
  };

  const apiLoader = createLoader({
    '@/lib/supabase/client': { createClient: () => mockSupabase },
    __fetch: mockFetch,
    __window: {},
  });
  const api = apiLoader('frontend/lib/api/marketplace.ts');

  await check('formatting helpers render PKR, conditions, and statuses cleanly', () => {
    assert.equal(api.formatPkr(4500000), 'PKR 4,500,000');
    assert.equal(api.formatPkr(null), 'PKR —');
    assert.equal(api.conditionLabel('FOR_PARTS'), 'For parts');
    assert.equal(api.statusLabel('PENDING_REVIEW'), 'Pending review');
  });

  await check('client image validator enforces JPEG/PNG/WebP and 5 MB limit', () => {
    assert.equal(
      api.validateClientImageFile({ name: 'bad.pdf', type: 'application/pdf', size: 1024 }),
      'bad.pdf: Only JPEG, PNG, and WebP photographs are supported.',
    );
    assert.equal(
      api.validateClientImageFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }),
      'empty.jpg: Image file cannot be empty.',
    );
    assert.equal(
      api.validateClientImageFile({ name: 'huge.png', type: 'image/png', size: 5_242_881 }),
      'huge.png: Image exceeds the 5 MB size limit.',
    );
    assert.equal(
      api.validateClientImageFile({ name: 'ok.webp', type: 'image/webp', size: 204800 }),
      null,
    );
  });

  await check('browseListings encodes search, category, location, price, condition, brand, sort, and page', async () => {
    fetchCalls.length = 0;
    await api.marketplaceApi.browseListings({
      listing_type: 'vehicle',
      category_slug: 'electric-cars',
      location: 'Lahore',
      condition: 'USED',
      brand: 'Nissan',
      q: 'Leaf',
      min_price: 2000000,
      max_price: 6000000,
      sort: 'price_asc',
      page: 2,
      page_size: 12,
    });
    assert.equal(fetchCalls.length, 1);
    const parsed = new URL(fetchCalls[0].url);
    assert.equal(parsed.pathname, '/marketplace/listings');
    assert.equal(parsed.searchParams.get('listing_type'), 'vehicle');
    assert.equal(parsed.searchParams.get('category_slug'), 'electric-cars');
    assert.equal(parsed.searchParams.get('location'), 'Lahore');
    assert.equal(parsed.searchParams.get('condition'), 'USED');
    assert.equal(parsed.searchParams.get('brand'), 'Nissan');
    assert.equal(parsed.searchParams.get('q'), 'Leaf');
    assert.equal(parsed.searchParams.get('min_price'), '2000000');
    assert.equal(parsed.searchParams.get('max_price'), '6000000');
    assert.equal(parsed.searchParams.get('sort'), 'price_asc');
    assert.equal(parsed.searchParams.get('page'), '2');
  });

  await check('authenticated listing lifecycle, favorite, inquiry, and report endpoints attach Bearer JWT', async () => {
    fetchCalls.length = 0;
    await api.marketplaceApi.activateListing(42);
    await api.marketplaceApi.pauseListing(42);
    await api.marketplaceApi.markListingSold(42);
    await api.marketplaceApi.archiveListing(42);
    await api.marketplaceApi.addFavorite(42);
    await api.marketplaceApi.removeFavorite(42);
    await api.marketplaceApi.createInquiry(42, { message: 'Is battery health report included?' });
    await api.marketplaceApi.reportListing(42, { reason: 'Misleading specification' });

    const paths = fetchCalls.map(c => `${c.method} ${new URL(c.url).pathname}`);
    assert.deepEqual(paths, [
      'POST /marketplace/listings/42/activate',
      'POST /marketplace/listings/42/pause',
      'POST /marketplace/listings/42/sold',
      'POST /marketplace/listings/42/archive',
      'POST /marketplace/listings/42/favorite',
      'DELETE /marketplace/listings/42/favorite',
      'POST /marketplace/listings/42/inquiries',
      'POST /marketplace/listings/42/report',
    ]);
    for (const call of fetchCalls) {
      assert.equal(call.headers.Authorization, 'Bearer mock-jwt-token');
    }
  });

  const uiMocks = {
    'next/link': {
      __esModule: true,
      default: ({ children, href, ...props }) => React.createElement('a', { ...props, href }, children),
    },
    'next/image': {
      __esModule: true,
      default: ({ priority, ...props }) => React.createElement('img', props),
    },
    'next/navigation': {
      usePathname: () => '/marketplace',
      useRouter: () => ({ push: () => {}, replace: () => {} }),
      useSearchParams: () => new URLSearchParams(),
    },
    '@/lib/auth-context': {
      useAuth: () => ({
        user: null,
        session: null,
        roles: [],
        rolesError: null,
        rolesLoading: false,
        loading: false,
        logout: async () => {},
      }),
    },
    '@/lib/supabase/client': { createClient: () => mockSupabase },
    '@/components/PublicSiteHeader': {
      __esModule: true,
      default: () => React.createElement('header', null, 'Header'),
    },
    '@/components/MarketplaceFooter': {
      __esModule: true,
      default: () => React.createElement('footer', null, 'Footer'),
    },
  };

  await check('MarketplaceShell renders navigation links to all marketplace sections', () => {
    const load = createLoader(uiMocks);
    const { MarketplaceShell } = load('frontend/components/marketplace/MarketplaceShell.tsx');
    const html = renderToStaticMarkup(
      React.createElement(MarketplaceShell, null, React.createElement('div', null, 'Body')),
    );
    for (const href of [
      '/marketplace',
      '/marketplace/vehicles',
      '/marketplace/parts',
      '/marketplace/favorites',
      '/marketplace/seller',
      '/marketplace/seller/listings',
      '/marketplace/seller/inquiries',
      '/marketplace/sell',
    ]) {
      assert.ok(html.includes(`href="${href}"`), `Missing link ${href}`);
    }
  });

  await check('ListingCard renders PKR price, condition, specs, location, and detail link', () => {
    const load = createLoader(uiMocks);
    const { ListingCard } = load('frontend/components/marketplace/ListingCard.tsx');
    const html = renderToStaticMarkup(
      React.createElement(ListingCard, {
        listing: {
          id: 77,
          seller_id: 10,
          category_id: 1,
          listing_type: 'vehicle',
          title: 'Nissan Leaf 2021 Tekna',
          description: 'Well maintained EV car.',
          price: 4500000,
          currency: 'PKR',
          condition: 'USED',
          brand: 'Nissan',
          model: 'Leaf',
          city: 'Lahore',
          area: 'Gulberg',
          latitude: null,
          longitude: null,
          status: 'ACTIVE',
          is_featured: true,
          views_count: 14,
          published_at: '2026-12-01T00:00:00Z',
          sold_at: null,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
          category: {
            id: 1,
            parent_id: null,
            kind: 'vehicle',
            slug: 'electric-cars',
            name: 'Electric Cars',
            description: null,
            sort_order: 10,
            is_active: true,
          },
          vehicle_spec: {
            listing_id: 77,
            model_year: 2021,
            battery_capacity_kwh: 40,
            range_km: 270,
          },
          part_spec: null,
          images: [],
        },
        favorited: true,
        onToggleFavorite: () => {},
      }),
    );
    assert.ok(html.includes('href="/marketplace/77"'));
    assert.ok(html.includes('PKR 4,500,000'));
    assert.ok(html.includes('270 km range'));
    assert.ok(html.includes('40 kWh'));
    assert.ok(html.includes('Gulberg, Lahore'));
    assert.ok(html.includes('Featured'));
  });

  await check('Protected marketplace views require sign-in when guest', () => {
    const load = createLoader(uiMocks);
    for (const file of [
      'frontend/components/marketplace/ListingFormView.tsx',
      'frontend/components/marketplace/SellerDashboardView.tsx',
      'frontend/components/marketplace/SellerListingsView.tsx',
      'frontend/components/marketplace/SellerInquiriesView.tsx',
      'frontend/components/marketplace/FavoritesView.tsx',
    ]) {
      const View = load(file).default;
      const html = renderToStaticMarkup(React.createElement(View));
      assert.ok(html.includes('/login?next='), `${file} should prompt unauthenticated users to sign in`);
    }
  });

  console.log(`Passed ${checks} marketplace frontend checks.`);
})().catch(error => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
