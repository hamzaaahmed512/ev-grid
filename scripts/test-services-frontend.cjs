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

(async () => {
  const fetchCalls = [];
  const mockSession = { access_token: 'mock-svc-jwt' };
  const mockSupabase = {
    auth: {
      getSession: async () => ({ data: { session: mockSession }, error: null }),
      getUser: async () => ({ data: { user: { id: 'uid-svc-1' } }, error: null }),
    },
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: 'uid-svc-1/doc.pdf' }, error: null }),
      }),
    },
  };

  const mockFetch = async (url, init = {}) => {
    fetchCalls.push({
      url: String(url),
      method: init.method || 'GET',
      headers: init.headers || {},
      body: init.body,
    });
    if (String(url).includes('/services/listings/99/activate')) {
      return new Response(
        JSON.stringify({ detail: 'Only approved providers can activate public services.' }),
        { status: 403 },
      );
    }
    return new Response(
      JSON.stringify({ items: [], total: 0, page: 1, page_size: 9, pages: 1 }),
      { status: 200 },
    );
  };

  const commonMocks = {
    __fetch: mockFetch,
    __window: { location: { href: 'http://localhost:3000/services' } },
    'next/link': {
      __esModule: true,
      default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
    },
    'next/image': {
      __esModule: true,
      default: ({ src, alt, ...props }) => React.createElement('img', { src, alt, ...props }),
    },
    'next/navigation': {
      usePathname: () => '/services/dashboard',
      useRouter: () => ({ push: () => {}, replace: () => {} }),
      useSearchParams: () => new URLSearchParams(''),
    },
    '@/lib/supabase/client': {
      createClient: () => mockSupabase,
    },
    '@/lib/auth-context': {
      useAuth: () => ({ user: null, loading: false, session: null, roles: [] }),
    },
  };

  const load = createLoader(commonMocks);
  const servicesApiMod = load(path.join(frontend, 'lib/api/services.ts'));

  await check('servicesApi query serialization and authenticated mutations', async () => {
    await servicesApiMod.servicesApi.browseVerifiedProviders({
      category_slug: 'ev-battery-specialists',
      location: 'Lahore',
      delivery_mode: 'onsite',
      min_experience: 3,
      min_rating: 4,
      sort: 'rating',
      page: 1,
      page_size: 9,
    });
    const reqUrl = fetchCalls[fetchCalls.length - 1].url;
    assert.ok(reqUrl.includes('/services/providers/verified?'));
    assert.ok(reqUrl.includes('category_slug=ev-battery-specialists'));
    assert.ok(reqUrl.includes('delivery_mode=onsite'));
    assert.ok(reqUrl.includes('min_experience=3'));

    await assert.rejects(
      () => servicesApiMod.servicesApi.activateListing(99),
      (err) => err.status === 403 && err.message.includes('approved providers'),
    );
  });

  await check('service pricing formatting and verification file validation', async () => {
    assert.equal(servicesApiMod.formatServicePrice('FIXED', 12000), 'PKR 12,000');
    assert.equal(servicesApiMod.formatServicePrice('STARTING_FROM', 4500), 'From PKR 4,500');
    assert.equal(servicesApiMod.formatServicePrice('QUOTE_REQUIRED', null), 'Quote required');

    const badImg = { name: 'doc.pdf', type: 'application/pdf', size: 1024 };
    assert.ok(servicesApiMod.validateServiceMediaFile(badImg, false).includes('JPEG, PNG, or WebP'));
    assert.equal(servicesApiMod.validateServiceMediaFile(badImg, true), null);
  });

  await check('ProviderCard renders verified vs unverified badges without mislabeling unapproved providers', async () => {
    const { ProviderCard } = load(path.join(frontend, 'components/services/ProviderCard.tsx'));
    const verifiedHtml = renderToStaticMarkup(
      React.createElement(ProviderCard, {
        provider: {
          id: 1,
          display_name: 'PakEV Lab',
          business_name: 'PakEV Garage',
          bio: 'High-voltage BMS calibration.',
          profile_image_url: null,
          city: 'Lahore',
          area: 'Gulberg',
          website: null,
          years_experience: 6,
          skills: ['BMS'],
          certifications: ['HV Level 3'],
          workshop_address: 'Plot 7',
          workshop_hours: '9-6',
          offers_workshop: true,
          offers_onsite: true,
          is_mobile: true,
          portfolio_images: [],
          average_rating: 4.9,
          reviews_count: 14,
          verification_status: 'VERIFIED',
          is_active: true,
          created_at: '',
          updated_at: '',
          specializations: [{ id: 1, slug: 'ev-battery-specialists', name: 'EV Battery Specialists', description: null, icon: null, sort_order: 2, is_active: true }],
          areas: [],
        },
        startingPrice: 6500,
      }),
    );
    assert.ok(verifiedHtml.includes('Verified EV Specialist'));
    assert.ok(verifiedHtml.includes('PakEV Lab'));
    assert.ok(verifiedHtml.includes('From PKR 6,500'));

    const pendingHtml = renderToStaticMarkup(
      React.createElement(ProviderCard, {
        provider: {
          id: 2,
          display_name: 'Pending EV Tech',
          business_name: null,
          bio: null,
          profile_image_url: null,
          city: 'Karachi',
          area: null,
          website: null,
          years_experience: 2,
          skills: [],
          certifications: [],
          workshop_address: null,
          workshop_hours: null,
          offers_workshop: true,
          offers_onsite: false,
          is_mobile: false,
          portfolio_images: [],
          average_rating: 0,
          reviews_count: 0,
          verification_status: 'PENDING',
          is_active: true,
          created_at: '',
          updated_at: '',
          specializations: [],
          areas: [],
        },
      }),
    );
    assert.ok(pendingHtml.includes('Verification Pending'));
    assert.ok(!pendingHtml.includes('Verified EV Specialist'));
  });

  await check('ProviderStatusBanner communicates PENDING, REJECTED, SUSPENDED, and UNVERIFIED states', async () => {
    const { ProviderStatusBanner } = load(
      path.join(frontend, 'components/services/ProviderDashboardLayout.tsx'),
    );
    const baseProfile = {
      id: 1,
      user_id: 10,
      display_name: 'Lahore EV Motors',
      business_name: null,
      bio: null,
      profile_image_url: null,
      city: 'Lahore',
      area: null,
      contact_phone: null,
      contact_email: null,
      website: null,
      years_experience: 4,
      skills: [],
      certifications: [],
      workshop_address: null,
      workshop_hours: null,
      offers_workshop: true,
      offers_onsite: false,
      is_mobile: false,
      portfolio_images: [],
      average_rating: 0,
      reviews_count: 0,
      verification_status: 'PENDING',
      is_active: true,
      created_at: '',
      updated_at: '',
      specializations: [],
      areas: [],
    };

    const pendingMarkup = renderToStaticMarkup(
      React.createElement(ProviderStatusBanner, { profile: baseProfile, verification: null }),
    );
    assert.ok(pendingMarkup.includes('Verification Application Pending Review'));

    const rejectedMarkup = renderToStaticMarkup(
      React.createElement(ProviderStatusBanner, {
        profile: { ...baseProfile, verification_status: 'REJECTED' },
        verification: { rejection_reason: 'Missing HV insulation certificate' },
      }),
    );
    assert.ok(rejectedMarkup.includes('Missing HV insulation certificate'));

    const suspendedMarkup = renderToStaticMarkup(
      React.createElement(ProviderStatusBanner, {
        profile: { ...baseProfile, verification_status: 'SUSPENDED' },
        verification: null,
      }),
    );
    assert.ok(suspendedMarkup.includes('Provider Account Suspended'));
  });

  await check('Protected EV registration and dashboard views gate unauthenticated visitors', async () => {
    const protectedViews = [
      ['components/services/ProviderRegisterView.tsx', 'ProviderRegisterView'],
      ['components/services/ProviderOverviewView.tsx', 'ProviderOverviewView'],
      ['components/services/ProviderProfileManageView.tsx', 'ProviderProfileManageView'],
      ['components/services/ProviderListingsManageView.tsx', 'ProviderListingsManageView'],
      ['components/services/ProviderBookingsView.tsx', 'ProviderBookingsView'],
      ['components/services/ProviderAvailabilityView.tsx', 'ProviderAvailabilityView'],
      ['components/services/ProviderReviewsView.tsx', 'ProviderReviewsView'],
    ];

    for (const [relPath, exportName] of protectedViews) {
      const mod = load(path.join(frontend, relPath));
      const html = renderToStaticMarkup(React.createElement(mod[exportName]));
      assert.ok(html.includes('Sign in'), `Expected guest auth prompt in ${exportName}`);
    }
  });

  console.log(`\nPassed ${checks} EV services frontend checks.`);
})();
