process.on('uncaughtException',error=>{console.error(error.message,error.code,error.where);process.exit(1)});
process.on('unhandledRejection',error=>{console.error(error.message, error.code, error.position, error.where);process.exit(1)});
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const db = new PGlite(); let passed = 0;
const host='10000000-0000-4000-8000-000000000001', operator='10000000-0000-4000-8000-000000000002', admin='10000000-0000-4000-8000-000000000003', driver='10000000-0000-4000-8000-000000000004';
const check=(label,value=true)=>{assert.ok(value);passed++;console.log('✓ '+label);};

await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text, email_confirmed_at timestamptz,raw_app_meta_data jsonb);
CREATE TABLE users(id serial PRIMARY KEY,supabase_uid uuid,name text,phone text,city text,profile_image_url text);
CREATE TABLE stations(id serial PRIMARY KEY,owner_id integer REFERENCES users(id),name text,type text,address text,latitude numeric,longitude numeric,is_active boolean DEFAULT true,open_time time,close_time time);
CREATE TABLE connectors(id serial PRIMARY KEY,station_id integer REFERENCES stations(id));
CREATE TABLE vehicles(id serial PRIMARY KEY,user_id integer REFERENCES users(id),make text,model text,year integer,connector_type text,max_power_kw numeric,battery_capacity_kwh numeric,nickname text);
CREATE TABLE bookings(id serial PRIMARY KEY,user_id integer REFERENCES users(id),station_id integer REFERENCES stations(id),connector_id integer REFERENCES connectors(id),start_time timestamptz,end_time timestamptz,status text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.uid',true),'')::uuid$$;
CREATE FUNCTION public.current_app_user_id() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$SELECT id FROM public.users WHERE supabase_uid=auth.uid() LIMIT 1$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.role',true),'')$$;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
GRANT SELECT ON storage.objects TO authenticated;
INSERT INTO auth.users(id) VALUES('${host}'),('${operator}'),('${admin}'),('${driver}');
INSERT INTO users(supabase_uid,name) VALUES('${host}','Host'),('${operator}','Operator'),('${admin}','Administrator'),('${driver}','Driver');
INSERT INTO stations(owner_id,name,type) VALUES(1,'Host location','P2P'),(2,'Business station','B2P');
INSERT INTO connectors(station_id) VALUES(1),(2);`);
await db.exec(`ALTER TABLE stations ADD COLUMN city text, ADD COLUMN status text DEFAULT 'AVAILABLE', ADD COLUMN price_per_kwh numeric, ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE connectors ADD COLUMN connector_type text DEFAULT 'Type 2', ADD COLUMN price_per_kwh numeric, ADD COLUMN status text DEFAULT 'AVAILABLE', ADD COLUMN is_active boolean DEFAULT true;
UPDATE stations SET address='Legacy public',latitude=31.5,longitude=74.3;`);
for(const name of ['20261128_role_foundation','20261128_partner_onboarding','20261128_admin_verification','20261128_partner_workspaces','20261129_platform_integration']) {
 const sql=await readFile(new URL(`../db/migrations/${name}.sql`,import.meta.url),'utf8');try { await db.exec(sql);await db.exec(sql); } catch(e) { console.error(name,e.message,e.code,'position',e.position); process.exit(1); }
}
await db.exec(await readFile(new URL('../db/migrations/20261130_testing_environment.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../db/migrations/20261130_testing_environment.sql',import.meta.url),'utf8'));
for(let i=0;i<2;i++)await db.exec(await readFile(new URL('../db/migrations/20261130_testing_environment_fix.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../db/migrations/20261202_public_listing_photos.sql',import.meta.url),'utf8'));
check('vehicle link is added to legacy bookings',(await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='bookings' AND column_name='vehicle_id'")).rows.length===1);
const datasetId='b4b4a485-455c-4dba-97f8-5aaba96a10e1';
const roster=['admin','gulberg','dha','johartown','bahria','modeltown','wapdatown','lakecity','askari','valencia','faisaltown','driver1','driver2','pendinghost','pendingstation','rejected','suspended'].map((key,i)=>({key,email:key+'@evgrid.example',id:'20000000-0000-4000-8000-'+String(i+1).padStart(12,'0')}));
for(const a of roster){
 await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data) VALUES($1,$2,now(),$3)",[a.id,a.email,{evgrid_dataset_id:datasetId}]);
 await db.query('INSERT INTO users(supabase_uid,name) VALUES($1,$2)',[a.id,a.key]);
 await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'driver') ON CONFLICT DO NOTHING",[a.id]);
}
await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')",[roster[0].id]);
const locations=JSON.parse(await readFile(new URL('./fixtures/lahore-locations.json',import.meta.url),'utf8'));
await db.exec("SELECT set_config('request.role','service_role',false)");
console.log((await db.query('SELECT seed_evgrid_testing_dataset($1) result',[{datasetId,accounts:roster,locations}])).rows);

const asUser=async uid=>{await db.exec('RESET ROLE');await db.query("SELECT set_config('request.uid',$1,false),set_config('request.role','authenticated',false)",[uid]);await db.exec('SET ROLE authenticated');};
const denied=async(fn,label)=>{await assert.rejects(fn);check(label);};
check('unpublished legacy stations are excluded from public discovery without being deleted',(await db.query('SELECT catalog_discovery(NULL,NULL) result')).rows[0].result.length===10&&(await db.query('SELECT count(*) n FROM stations WHERE testing_dataset_id IS NULL')).rows[0].n===2);
check('exactly ten labelled public testing locations',(await db.query('SELECT catalog_discovery(NULL,NULL) result')).rows[0].result.filter(s=>s.is_demo).length===10);
check('seed is idempotent',(await db.query('SELECT seed_evgrid_testing_dataset($1) result',[{datasetId,accounts:roster,locations}])).rows[0].result.alreadySeeded);
const booking=(await db.query("SELECT id FROM bookings WHERE testing_dataset_id=$1 AND status='CONFIRMED' AND user_id=(SELECT id FROM users WHERE supabase_uid=$2) ORDER BY id LIMIT 1",[datasetId,roster[11].id])).rows[0].id;
await asUser(roster[12].id);await denied(()=>db.query("SELECT simulate_testing_booking($1,'pay')",[booking]),'another driver cannot simulate your booking');
await denied(()=>db.query('SELECT testing_admin_report()'),'drivers cannot read administrative records');
await asUser(roster[11].id);
await db.query("SELECT simulate_testing_booking($1,'pay')",[booking]);await db.query("SELECT simulate_testing_booking($1,'pay')",[booking]);
await db.query("SELECT simulate_testing_booking($1,'start')",[booking]);await db.query("SELECT simulate_testing_booking($1,'complete')",[booking]);
await db.query("SELECT write_station_review($1,5,'Simulated full workflow completed.')",[booking]);
check('driver can simulate payment, charge completion and review');
await asUser(roster[0].id);const report=(await db.query('SELECT testing_admin_report() result')).rows[0].result;check('administrator can inspect scoped bookings, sessions and payouts',report.bookings.length===30&&report.payouts.length===3);
await db.query("SELECT testing_payout_action('approve',NULL,$1)",[report.payouts[0].id]);check('administrator can approve a simulated payout');
await db.exec("RESET ROLE;SELECT set_config('request.role','service_role',false)");
console.log((await db.query('SELECT reset_evgrid_testing_dataset($1) result',[datasetId])).rows);
check('reset preserves legacy stations and real accounts',(await db.query('SELECT count(*) n FROM stations')).rows[0].n===2 && (await db.query('SELECT count(*) n FROM auth.users')).rows[0].n===21);
check('reset can run twice',(await db.query('SELECT reset_evgrid_testing_dataset($1) result',[datasetId])).rows[0].result.reset);
check('dataset can be seeded again',(await db.query('SELECT seed_evgrid_testing_dataset($1) result',[{datasetId,accounts:roster,locations}])).rows[0].result.publicLocations===10);

await db.exec(await readFile(new URL('../db/migrations/20261130_portal_separation.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../db/migrations/20261130_portal_separation.sql',import.meta.url),'utf8'));
await db.exec(await readFile(new URL('../db/migrations/20261130_portal_identity_fix.sql',import.meta.url),'utf8'));
check('every account has at most one active portal',(await db.query("SELECT user_id FROM user_roles WHERE revoked_at IS NULL GROUP BY user_id HAVING count(*)>1")).rows.length===0);
await db.exec("GRANT SELECT ON users,bookings TO authenticated;ALTER TABLE users ENABLE ROW LEVEL SECURITY;CREATE POLICY fixture_booking_read ON bookings FOR SELECT TO authenticated USING(true);GRANT SELECT,INSERT,UPDATE,DELETE ON vehicles TO authenticated;GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;CREATE POLICY fixture_vehicle_owner ON vehicles FOR ALL TO authenticated USING(true) WITH CHECK(true)");
await asUser(roster[1].id);
check('station accounts have only the station portal',(await db.query('SELECT account_portal() portal')).rows[0].portal==='station_operator');
check('station accounts cannot enter the host role',!(await db.query("SELECT partner_has_role('host') allowed")).rows[0].allowed);
await denied(()=>db.query("INSERT INTO vehicles(user_id,make,model,year,connector_type,max_power_kw,battery_capacity_kwh) VALUES((SELECT id FROM users WHERE supabase_uid=auth.uid()),'x','x',2026,'Type 2',22,60)"),'station accounts cannot create driver vehicles');
await db.exec("RESET ROLE;SELECT set_config('request.role','service_role',false)");
await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'driver') ON CONFLICT(user_id,role) DO UPDATE SET revoked_at=NULL",[roster[1].id]);
await asUser(roster[1].id);
check('a stale driver grant cannot reactivate driver access',(await db.query("SELECT role FROM user_roles WHERE user_id=auth.uid() AND revoked_at IS NULL")).rows.length===1);
check('station workspace still returns owned bookings',(await db.query("SELECT read_partner_operations('station',1,NULL,NULL) result")).rows[0]?.result!==null);
await asUser(roster[6].id);check('host accounts have only the host portal',(await db.query('SELECT account_portal() portal')).rows[0].portal==='host');
check('host cannot use station privileges',!(await db.query("SELECT partner_has_role('station') allowed")).rows[0].allowed);
await asUser(roster[16].id);check('suspended partners cannot fall back to a driver portal',(await db.query('SELECT account_portal() portal')).rows[0].portal===null);
await asUser(roster[11].id);check('driver can resolve identity without profile visibility',(await db.query('SELECT current_app_user_id() id')).rows[0].id>0&&(await db.query('SELECT id FROM users')).rows.length===0);
check('driver booking reads survive private-profile RLS',(await db.query('SELECT id FROM bookings')).rows.length>0);
check('driver retains only the driver portal',(await db.query('SELECT account_portal() portal')).rows[0].portal==='driver');
await asUser(roster[0].id);check('administrator retains only the admin portal',(await db.query('SELECT account_portal() portal')).rows[0].portal==='admin');
await denied(()=>db.query("SELECT partner_platform_report('host')"),'admin cannot impersonate a host');

await asUser(roster[11].id);
const future=(await db.query("SELECT id,station_id,connector_id,vehicle_id,user_id FROM bookings WHERE testing_dataset_id=$1 AND status='CONFIRMED' AND user_id=public.current_app_user_id() ORDER BY id LIMIT 1",[datasetId])).rows[0];
await db.exec("RESET ROLE; SELECT set_config('request.role','service_role',false)");
const addition=(await db.query("INSERT INTO bookings(user_id,station_id,connector_id,vehicle_id,start_time,end_time,status) VALUES($1,$2,$3,$4,now()+interval '50 days',now()+interval '50 days 1 hour','CONFIRMED') RETURNING id",[future.user_id,future.station_id,future.connector_id,future.vehicle_id])).rows[0].id;
await asUser(roster[11].id);await db.query("SELECT simulate_testing_booking($1,'pay')",[addition]);await db.query("SELECT simulate_testing_booking($1,'start')",[addition]);await db.query("SELECT simulate_testing_booking($1,'complete')",[addition]);await db.query("SELECT write_station_review($1,5,'Driver-only lifecycle works.')",[addition]);
check('driver payment, session and review continue working after portal separation');

await db.exec('RESET ROLE');
const photoLocations = (await db.query(`
  SELECT DISTINCT ON (s.type) s.id AS station_id, s.type, r.id, r.owner_id, r.version
  FROM stations s JOIN partner_workspace_resources r ON r.id=s.partner_location_id
  WHERE catalog_station_visible(s.id) ORDER BY s.type,s.id
`)).rows;
assert.deepEqual(photoLocations.map(location => location.type), ['B2P', 'P2P']);
for (const location of photoLocations) {
  await db.exec('RESET ROLE');
  const paths = ['first', 'second'].map(file => `${location.owner_id}/listing/${location.id}/${file}.webp`);
  for (const path of paths) {
    await db.query("INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('partner-verification',$1,'{\"mimetype\":\"image/webp\",\"size\":100}')", [path]);
  }
  const privatePhoto = (await db.query(
    "INSERT INTO partner_resource_photos(resource_id,path,filename,mime,size) VALUES($1,$2,'private.jpg','image/jpeg',100) RETURNING id",
    [location.id, `private/${location.id}.jpg`],
  )).rows[0].id;
  await asUser(location.owner_id);
  let version = location.version;
  const upload = async path => (await db.query(
    "SELECT manage_partner_listing_photo($1,$2,'upload',NULL,$3,'photo.webp','image/webp',100) AS id",
    [location.id, version++, path],
  )).rows[0].id;
  const mutate = (action, photoId, expectedVersion) => db.query(
    'SELECT manage_partner_listing_photo($1,$2,$3,$4,NULL,NULL,NULL,NULL)',
    [location.id, expectedVersion, action, photoId],
  );
  const catalog = async () => (await db.query(
    'SELECT catalog_discovery($1,NULL)->0 AS listing', [location.station_id],
  )).rows[0].listing;
  const first = await upload(paths[0]);
  const second = await upload(paths[1]);
  assert.deepEqual((await catalog()).photo_ids, [first, second]);
  await denied(() => mutate('primary', second, version - 1), `${location.type} stale primary change is rejected`);
  await denied(() => mutate('primary', privatePhoto, version), `${location.type} verification photo cannot become public`);
  await asUser(roster[11].id);
  await denied(() => mutate('primary', second, version), `${location.type} another account cannot change the primary photo`);
  await asUser(location.owner_id);
  await mutate('primary', second, version++);
  assert.equal((await catalog()).photo_id, second);
  assert.deepEqual((await catalog()).photo_ids, [second, first]);
  await db.exec('RESET ROLE; SET ROLE service_role');
  const photoPath = async photoId => (await db.query(
    'SELECT catalog_listing_photo($1,$2) AS photo', [location.station_id, photoId],
  )).rows[0].photo?.path;
  assert.equal(await photoPath(null), paths[1]);
  assert.equal(await photoPath(privatePhoto), undefined);
  await asUser(location.owner_id);
  await mutate('remove', second, version++);
  assert.equal((await catalog()).photo_id, first);
  await db.query('SELECT publish_partner_location($1,$2,false,NULL)', [location.id, version]);
  assert.equal(await catalog(), null);
  await db.exec('RESET ROLE; SET ROLE service_role');
  assert.equal(await photoPath(first), undefined);
  check(`${location.type} public gallery honors primary selection, deletion and unpublishing`);
}
await db.close();

