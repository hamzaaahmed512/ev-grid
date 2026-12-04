import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
let passed = 0;

const aliceUid = '10000000-0000-4000-8000-000000000001';
const bobUid = '10000000-0000-4000-8000-000000000002';
const adminUid = '10000000-0000-4000-8000-000000000003';

const check = (label) => {
  passed += 1;
  console.log(`PASS ${label}`);
};

const denied = async (fn, label) => {
  await assert.rejects(fn);
  check(label);
};

await db.exec(`
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;

CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.users (
  id serial PRIMARY KEY,
  email text UNIQUE NOT NULL,
  supabase_uid uuid UNIQUE
);
CREATE TABLE public.user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL,
  revoked_at timestamptz,
  PRIMARY KEY (user_id, role)
);

CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.uid', true), '')::uuid
$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.role', true), '')
$$;

CREATE FUNCTION public.current_app_user_id() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.users WHERE supabase_uid = auth.uid() LIMIT 1
$$;

CREATE FUNCTION public.is_partner_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin' AND revoked_at IS NULL
  )
$$;

CREATE TABLE storage.buckets (
  id text PRIMARY KEY,
  name text,
  public boolean,
  file_size_limit bigint,
  allowed_mime_types text[]
);
CREATE TABLE storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  metadata jsonb
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION storage.foldername(name text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name, '/') $$;

GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
GRANT SELECT ON storage.buckets TO service_role;
GRANT SELECT ON storage.objects TO anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
GRANT SELECT ON public.users, public.user_roles TO authenticated, service_role;

INSERT INTO auth.users (id) VALUES
  ('${aliceUid}'), ('${bobUid}'), ('${adminUid}');
INSERT INTO public.users (email, supabase_uid) VALUES
  ('alice@example.test', '${aliceUid}'),
  ('bob@example.test', '${bobUid}'),
  ('admin@example.test', '${adminUid}');
INSERT INTO public.user_roles (user_id, role) VALUES
  ('${aliceUid}', 'driver'),
  ('${bobUid}', 'driver'),
  ('${adminUid}', 'driver'),
  ('${adminUid}', 'admin');
`);

const marketplaceMigration = await readFile(
  new URL('../db/migrations/20261204_marketplace_foundation.sql', import.meta.url),
  'utf8',
);
const servicesMigration = await readFile(
  new URL('../db/migrations/20261204_service_provider_foundation.sql', import.meta.url),
  'utf8',
);
const discoveryMigration = await readFile(
  new URL('../db/migrations/20261204_marketplace_discovery_indexes.sql', import.meta.url),
  'utf8',
);
const evServicesMigration = await readFile(
  new URL('../db/migrations/20261204_ev_services_backend.sql', import.meta.url),
  'utf8',
);

await db.exec(marketplaceMigration);
await db.exec(servicesMigration);
await db.exec(discoveryMigration);
await db.exec(evServicesMigration);
check('all marketplace migrations apply');

await db.exec(marketplaceMigration);
await db.exec(servicesMigration);
await db.exec(discoveryMigration);
await db.exec(evServicesMigration);
check('all marketplace migrations are idempotent');

const discoveryIndexes = await db.query(
  `SELECT indexname FROM pg_indexes
   WHERE schemaname='public'
     AND tablename='marketplace_listings'
     AND indexname IN (
       'marketplace_listings_discovery_idx',
       'marketplace_listings_area_idx',
       'marketplace_listings_views_idx',
       'marketplace_listings_category_price_idx',
       'marketplace_listings_published_idx',
       'marketplace_listings_condition_idx',
       'marketplace_listings_search_tsv_idx'
     )`,
);
assert.equal(discoveryIndexes.rows.length, 7);
check('discovery indexes exist for browse, area, views, condition, search and price sorting');

const asUser = async (uid) => {
  await db.exec('RESET ROLE');
  await db.query(
    "SELECT set_config('request.uid', $1, false), set_config('request.role', 'authenticated', false)",
    [uid],
  );
  await db.exec('SET ROLE authenticated');
};

const asAnon = async () => {
  await db.exec('RESET ROLE');
  await db.query(
    "SELECT set_config('request.uid', '', false), set_config('request.role', 'anon', false)",
  );
  await db.exec('SET ROLE anon');
};

const asService = async () => {
  await db.exec('RESET ROLE');
  await db.query(
    "SELECT set_config('request.uid', '', false), set_config('request.role', 'service_role', false)",
  );
  await db.exec('SET ROLE service_role');
};

// ---------------------------------------------------------------------------
// Public reference data
// ---------------------------------------------------------------------------
await asAnon();
const marketplaceCategories = await db.query(
  'SELECT kind, slug FROM public.marketplace_categories ORDER BY kind, slug',
);
assert.equal(marketplaceCategories.rows.length, 16);
assert.ok(marketplaceCategories.rows.some((row) => row.slug === 'electric-cars'));
assert.ok(marketplaceCategories.rows.some((row) => row.slug === 'batteries'));
check('anonymous users can read the 16 marketplace categories');

const serviceCategories = await db.query(
  'SELECT slug FROM public.service_categories ORDER BY slug',
);
assert.equal(serviceCategories.rows.length, 18);
for (const slug of [
  'ev-mechanics',
  'ev-battery-specialists',
  'ev-motor-specialists',
  'ev-diagnostic-technicians',
  'ev-charging-specialists',
  'ev-conversion-specialists',
]) {
  assert.ok(serviceCategories.rows.some((row) => row.slug === slug), `Missing ${slug}`);
}
check('anonymous users can read the 18 EV service categories');

// ---------------------------------------------------------------------------
// Marketplace profiles
// ---------------------------------------------------------------------------
await asUser(aliceUid);
const alice = (
  await db.query(
    "INSERT INTO public.marketplace_profiles (user_id, display_name, city) VALUES (public.current_app_user_id(), 'Alice', 'Lahore') RETURNING *",
  )
).rows[0];
check('a seller can create their own marketplace profile');

await asUser(bobUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_profiles')).rows.length,
  0,
);
check('another user cannot read a private marketplace profile');

await asUser(aliceUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_profiles')).rows.length,
  1,
);
await denied(
  () =>
    db.query(
      "INSERT INTO public.marketplace_profiles (user_id, display_name) VALUES (public.current_app_user_id(), 'Duplicate')",
    ),
  'duplicate marketplace profiles are rejected',
);

// ---------------------------------------------------------------------------
// Marketplace listings, specs, images
// ---------------------------------------------------------------------------
const carCategory = (
  await db.query("SELECT id FROM public.marketplace_categories WHERE slug='electric-cars'")
).rows[0].id;
const listing = (
  await db.query(
    `INSERT INTO public.marketplace_listings
       (seller_id, category_id, listing_type, title, description, price, condition, city, status)
     VALUES (public.current_app_user_id(), $1, 'vehicle', 'Nissan Leaf 2021', 'Healthy battery pack and full service history.', 4500000, 'USED', 'Lahore', 'DRAFT')
     RETURNING *`,
    [carCategory],
  )
).rows[0];
check('a seller can create a draft listing');

await denied(
  () =>
    db.query(
      `INSERT INTO public.marketplace_listings
         (seller_id, category_id, listing_type, title, description, price, condition, city, status)
       VALUES ((SELECT id FROM public.users WHERE supabase_uid='${bobUid}'), $1, 'vehicle', 'Forged listing', 'Attempting to sell under another account.', 1, 'USED', 'Lahore', 'DRAFT')`,
      [carCategory],
    ),
  'a user cannot create a listing for another seller',
);

await asAnon();
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_listings')).rows.length,
  0,
);
check('draft listings are hidden from anonymous browsers');

await asUser(bobUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_listings')).rows.length,
  0,
);
assert.equal(
  (
    await db.query(
      "UPDATE public.marketplace_listings SET title='Hijacked' WHERE id=$1 RETURNING id",
      [listing.id],
    )
  ).rows.length,
  0,
);
check('another user cannot read or edit a draft listing');

await asUser(aliceUid);
await db.query(
  `INSERT INTO public.marketplace_vehicle_specs
     (listing_id, model_year, battery_capacity_kwh, range_km, battery_health_percent)
   VALUES ($1, 2021, 40, 270, 92)`,
  [listing.id],
);
await db.query(
  `INSERT INTO public.marketplace_listing_images
     (listing_id, storage_path, mime_type, size_bytes, is_primary)
   VALUES ($1, $2, 'image/jpeg', 204800, true)`,
  [listing.id, `${aliceUid}/${listing.id}/front.jpg`],
);
await db.query(
  "UPDATE public.marketplace_listings SET status='ACTIVE', published_at=now() WHERE id=$1",
  [listing.id],
);
check('the seller can add specifications and photographs');

await asAnon();
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_listings')).rows.length,
  1,
);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_vehicle_specs')).rows.length,
  1,
);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_listing_images')).rows.length,
  1,
);
check('active listings, specifications and photographs are publicly readable');

// ---------------------------------------------------------------------------
// Favorites and inquiries
// ---------------------------------------------------------------------------
await asUser(bobUid);
await db.query(
  'INSERT INTO public.marketplace_favorites (user_id, listing_id) VALUES (public.current_app_user_id(), $1)',
  [listing.id],
);
check('a buyer can favourite another seller listing');

await asUser(aliceUid);
await denied(
  () =>
    db.query(
      'INSERT INTO public.marketplace_favorites (user_id, listing_id) VALUES (public.current_app_user_id(), $1)',
      [listing.id],
    ),
  'a seller cannot favourite their own listing',
);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_favorites')).rows.length,
  0,
);
check('favorites are private to the buyer');

await asUser(bobUid);
const inquiry = (
  await db.query(
    `INSERT INTO public.marketplace_inquiries
       (listing_id, buyer_id, seller_id, message)
     VALUES ($1, public.current_app_user_id(), (SELECT seller_id FROM public.marketplace_listings WHERE id=$1), 'Is the battery health report available?')
     RETURNING *`,
    [listing.id],
  )
).rows[0];
check('a buyer can create an inquiry for an active listing');

await denied(
  () =>
    db.query(
      `INSERT INTO public.marketplace_inquiries
         (listing_id, buyer_id, seller_id, message)
       VALUES ($1, public.current_app_user_id(), public.current_app_user_id(), 'Attempting to forge the seller.')`,
      [listing.id],
    ),
  'a buyer cannot forge the inquiry seller',
);

await asUser(aliceUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_inquiries')).rows.length,
  1,
);
check('the seller can read inquiries they received');

await asUser(bobUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_inquiries')).rows.length,
  1,
);
check('the buyer can read inquiries they sent');

await asUser(adminUid);
assert.equal(
  (await db.query('SELECT * FROM public.marketplace_inquiries')).rows.length,
  1,
);
check('platform admins can read marketplace inquiries');

// ---------------------------------------------------------------------------
// Service-provider profiles, specializations, areas
// ---------------------------------------------------------------------------
await asUser(aliceUid);
const provider = (
  await db.query(
    `INSERT INTO public.service_provider_profiles
       (user_id, display_name, business_name, city, area, years_experience)
     VALUES (public.current_app_user_id(), 'Alice EV Services', 'Alice EV Workshop', 'Lahore', 'DHA', 6)
     RETURNING *`,
  )
).rows[0];
check('a user can create a service-provider profile');

const batteryCategory = (
  await db.query("SELECT id FROM public.service_categories WHERE slug='battery-repair'")
).rows[0].id;
await db.query(
  'INSERT INTO public.service_provider_specializations (provider_id, category_id) VALUES ($1, $2)',
  [provider.id, batteryCategory],
);
await db.query(
  `INSERT INTO public.service_provider_areas
     (provider_id, city, area, radius_km, is_primary)
   VALUES ($1, 'Lahore', 'DHA', 25, true)`,
  [provider.id],
);
check('a provider can add specializations and service areas');

await asAnon();
assert.equal(
  (await db.query('SELECT * FROM public.service_provider_profiles')).rows.length,
  1,
);
assert.equal(
  (await db.query('SELECT * FROM public.service_provider_specializations')).rows.length,
  1,
);
assert.equal(
  (await db.query('SELECT * FROM public.service_provider_areas')).rows.length,
  1,
);
check('active provider profiles are publicly discoverable');

await asUser(bobUid);
assert.equal(
  (
    await db.query(
      "UPDATE public.service_provider_profiles SET display_name='Hijacked' WHERE id=$1 RETURNING id",
      [provider.id],
    )
  ).rows.length,
  0,
);
await denied(
  () =>
    db.query(
      'INSERT INTO public.service_provider_specializations (provider_id, category_id) VALUES ($1, $2)',
      [provider.id, batteryCategory],
    ),
  'another user cannot edit provider specializations',
);

// ---------------------------------------------------------------------------
// Private verification workflow
// ---------------------------------------------------------------------------
await asUser(aliceUid);
const verification = (
  await db.query(
    `INSERT INTO public.service_provider_verifications
       (provider_id, legal_name, identity_document_path)
     VALUES ($1, 'Alice', $2)
     RETURNING *`,
    [provider.id, `${aliceUid}/verification/identity.pdf`],
  )
).rows[0];
assert.equal(verification.status, 'DRAFT');
assert.equal(
  (
    await db.query(
      'SELECT verification_status FROM public.service_provider_profiles WHERE id=$1',
      [provider.id],
    )
  ).rows[0].verification_status,
  'UNVERIFIED',
);
check('a provider can create a private verification draft');

await db.query(
  `UPDATE public.service_provider_verifications
      SET status='PENDING', submitted_at=now()
    WHERE id=$1`,
  [verification.id],
);
assert.equal(
  (
    await db.query(
      'SELECT verification_status FROM public.service_provider_profiles WHERE id=$1',
      [provider.id],
    )
  ).rows[0].verification_status,
  'PENDING',
);
check('submitting verification updates the public profile badge');

await asUser(bobUid);
assert.equal(
  (await db.query('SELECT * FROM public.service_provider_verifications')).rows.length,
  0,
);
check('another user cannot read private verification documents');

await asUser(adminUid);
assert.equal(
  (await db.query('SELECT * FROM public.service_provider_verifications')).rows.length,
  1,
);
await db.query(
  `UPDATE public.service_provider_verifications
      SET status='APPROVED', reviewed_by=(SELECT id FROM public.users WHERE supabase_uid='${adminUid}'), reviewed_at=now()
    WHERE id=$1`,
  [verification.id],
);
assert.equal(
  (
    await db.query(
      'SELECT verification_status FROM public.service_provider_profiles WHERE id=$1',
      [provider.id],
    )
  ).rows[0].verification_status,
  'VERIFIED',
);
check('an admin can approve verification and the profile becomes VERIFIED');

await asUser(aliceUid);
assert.equal(
  (
    await db.query(
      "UPDATE public.service_provider_verifications SET legal_name='Changed after approval' WHERE id=$1 RETURNING id",
      [verification.id],
    )
  ).rows.length,
  0,
);
check('an approved verification cannot be edited by the provider');

// ---------------------------------------------------------------------------
// Service listings
// ---------------------------------------------------------------------------
const serviceListing = (
  await db.query(
    `INSERT INTO public.service_listings
       (provider_id, category_id, title, description, pricing_type, price, duration_minutes, is_mobile, city, area, status)
     VALUES ($1, $2, 'Battery health inspection', 'Full battery diagnostics with a written health report.', 'FIXED', 7500, 90, true, 'Lahore', 'DHA', 'DRAFT')
     RETURNING *`,
    [provider.id, batteryCategory],
  )
).rows[0];
check('a provider can create a draft service listing');

await asAnon();
assert.equal(
  (await db.query('SELECT * FROM public.service_listings')).rows.length,
  0,
);
check('draft service listings are hidden from anonymous browsers');

await asUser(aliceUid);
await db.query(
  "UPDATE public.service_listings SET status='ACTIVE', published_at=now() WHERE id=$1",
  [serviceListing.id],
);
await asAnon();
assert.equal(
  (await db.query('SELECT * FROM public.service_listings')).rows.length,
  1,
);
check('active service listings are publicly readable');

await asUser(bobUid);
assert.equal(
  (
    await db.query(
      "UPDATE public.service_listings SET title='Hijacked' WHERE id=$1 RETURNING id",
      [serviceListing.id],
    )
  ).rows.length,
  0,
);
check('another user cannot edit a service listing');

// ---------------------------------------------------------------------------
// Storage buckets and object policies
// ---------------------------------------------------------------------------
await asService();
assert.equal(
  (
    await db.query(
      "SELECT public FROM storage.buckets WHERE id='marketplace-listings'",
    )
  ).rows[0].public,
  true,
);
assert.equal(
  (
    await db.query(
      "SELECT public FROM storage.buckets WHERE id='service-provider-verification'",
    )
  ).rows[0].public,
  false,
);
check('listing images are public and verification documents are private');

await asUser(aliceUid);
await db.query(
  "INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('marketplace-listings', $1, $2)",
  [`${aliceUid}/1/front.jpg`, { mimetype: 'image/jpeg', size: 204800 }],
);
check('a seller can upload to their own listing folder');

await denied(
  () =>
    db.query(
      "INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('marketplace-listings', $1, '{}')",
      [`${bobUid}/1/stolen.jpg`],
    ),
  'a seller cannot upload into another seller folder',
);

await asAnon();
assert.equal(
  (
    await db.query(
      "SELECT * FROM storage.objects WHERE bucket_id='marketplace-listings'",
    )
  ).rows.length,
  1,
);
check('public listing photographs are anonymously readable');

await asUser(aliceUid);
await db.query(
  "INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('service-provider-verification', $1, $2)",
  [`${aliceUid}/verification/identity.pdf`, { mimetype: 'application/pdf', size: 1024 }],
);
check('a provider can upload a private verification document');

await asUser(bobUid);
assert.equal(
  (
    await db.query(
      "SELECT * FROM storage.objects WHERE bucket_id='service-provider-verification'",
    )
  ).rows.length,
  0,
);
await denied(
  () =>
    db.query(
      "INSERT INTO storage.objects (bucket_id, name, metadata) VALUES ('service-provider-verification', $1, '{}')",
      [`${aliceUid}/verification/stolen.pdf`],
    ),
  'another user cannot upload into a provider verification folder',
);

await asUser(aliceUid);
assert.equal(
  (
    await db.query(
      "SELECT * FROM storage.objects WHERE bucket_id='service-provider-verification'",
    )
  ).rows.length,
  1,
);
check('the provider can read their own private verification document');

// ---------------------------------------------------------------------------
// Existing roles remain untouched
// ---------------------------------------------------------------------------
await asService();
const roles = await db.query(
  'SELECT role FROM public.user_roles WHERE user_id=$1 ORDER BY role',
  [aliceUid],
);
assert.deepEqual(
  roles.rows.map((row) => row.role),
  ['driver'],
);
check('marketplace activity does not change charging portal roles');

await db.close();
console.log(
  `Passed ${passed} PostgreSQL marketplace/service-provider checks. No live database was used.`,
);
