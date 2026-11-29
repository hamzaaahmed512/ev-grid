import fs from 'node:fs';
import path from 'node:path';
import {configuration,createClient,datasetId,root,accounts,writePrivateGuide} from './lib/demo-config.mjs';

// Only the explicitly provisioned fixture's presentation is changed. Keep provenance,
// simulation boundaries, private access warnings and financial journals intact.
try {
 const config=configuration();
 if(!config.anonKey)throw Error('The local public Supabase key is required.');
 const filename=path.join(root,'.private/evgrid-testing/credentials.json');
 const credentials=JSON.parse(fs.readFileSync(filename,'utf8'));
 if(credentials.datasetId!==datasetId)throw Error('Credential dataset mismatch.');
 const signIn=async key=>{
  const email=key+'@evgrid.example',stored=credentials.accounts[email];
  if(!stored?.id)throw Error('Created account identity is missing.');
  const client=createClient(config.url,config.anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const result=await client.auth.signInWithPassword({email,password:stored.password});
  if(result.error||result.data.user.id!==stored.id)throw Error('Account verification failed for '+key);
  return client;
 };
 const admin=await signIn('admin');
 const locations=JSON.parse(fs.readFileSync(path.join(root,'scripts/fixtures/lahore-locations.json'),'utf8'));
 for(const location of locations){
  const owner=await signIn(location.key);
  const query=await owner.from('partner_workspace_resources').select('*').eq('testing_dataset_id',datasetId).eq('resource_type','location').single();
  if(query.error)throw query.error;const resource=query.data;
  const payload={...resource.data,name:location.name,address:location.neighborhood+', Lahore',amenities:resource.data.amenities||[]};
  if(JSON.stringify(payload)!==JSON.stringify(resource.data)){
   const save=await owner.rpc('save_partner_resource',{partner_kind:location.kind,resource:resource.id,expected_version:resource.version,resource_type:'location',parent:null,payload,is_enabled:resource.enabled,manual_state:resource.manual_status});
   if(save.error)throw save.error;
  }
  const app=await admin.from('partner_applications').select('version').eq('id',resource.application_id).single();if(app.error)throw app.error;
  const review=await admin.rpc('review_partner_application',{application:resource.application_id,expected_version:app.data.version,decision:'approve_asset',feedback:'Presentation update to the existing fictional fixture. No real identity or electrical-safety certification is asserted.',asset:resource.review_id,safety:true});
  if(review.error)throw review.error;
  const updated=await owner.from('partner_workspace_resources').select('version').eq('id',resource.id).single();if(updated.error)throw updated.error;
  const publication=await owner.rpc('publish_partner_location',{location:resource.id,expected_version:updated.data.version,wants_public:true,existing_station:null});if(publication.error)throw publication.error;
  await owner.auth.signOut({scope:'local'});
  console.log('Listing presentation updated: '+location.key);
 }
 const orgs=await config.client.from('organizations').select('id,name').eq('testing_dataset_id',datasetId);if(orgs.error)throw orgs.error;
 for(const org of orgs.data){const result=await config.client.from('organizations').update({name:org.name.replace(/^\[Demo\]\s*/,'')}).eq('id',org.id).eq('testing_dataset_id',datasetId);if(result.error)throw result.error;}
 await admin.auth.signOut({scope:'local'});
 writePrivateGuide({credentials,filename,dir:path.dirname(filename)});
 console.log('Names and area descriptions updated. Unknown factual fields and simulation boundaries were preserved.');
}catch(error){console.error('Listing update failed: '+(error.code||'setup')+' '+error.message);process.exitCode=1;}
