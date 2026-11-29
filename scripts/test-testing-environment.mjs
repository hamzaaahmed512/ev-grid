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
CREATE TABLE bookings(vehicle_id integer REFERENCES vehicles(id),id serial PRIMARY KEY,user_id integer REFERENCES users(id),station_id integer REFERENCES stations(id),connector_id integer REFERENCES connectors(id),start_time timestamptz,end_time timestamptz,status text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.uid',true),'')::uuid$$;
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
await db.close();

