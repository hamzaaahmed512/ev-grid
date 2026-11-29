import fs from 'node:fs';
import path from 'node:path';
import {configuration,privateCredentials,provisionAccounts,datasetId,root} from './lib/demo-config.mjs';
try{
 const config=configuration(),state=privateCredentials();
 const users=await provisionAccounts(config,state);
 if(process.argv.includes('--accounts-only'))console.log('Real authentication accounts created/reused. Private credentials: .private/evgrid-testing/DEMO_TESTING.md');
 else{
  const locations=JSON.parse(fs.readFileSync(path.join(root,'scripts/fixtures/lahore-locations.json'),'utf8'));
  const result=await config.client.rpc('seed_evgrid_testing_dataset',{payload:{datasetId,accounts:users,locations}});
  if(result.error)throw Error(`Dataset setup is unavailable (${result.error.code}). Apply the testing-environment migration first. Working accounts and private credentials are retained for a safe retry.`);
  console.log(JSON.stringify(result.data,null,2));console.log('Private credentials: .private/evgrid-testing/DEMO_TESTING.md');
 }
}catch(error){console.error(error.message);process.exitCode=1;}
