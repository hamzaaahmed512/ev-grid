const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ts=require('../frontend/node_modules/typescript');
const exportsModel={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('frontend/lib/discovery.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsModel, URLSearchParams});
const {filterLocations,distanceKm,connectorKey,rankLocationsByDistance,chargerDirectionsUrl}=exportsModel;
let checks=0;const check=(name,fn)=>{fn();checks++;console.log('✓ '+name);};
const defaults={query:'',city:'',kind:'',charging:'',connector:'',minPower:0,maxPrice:null,available:false,minRating:0,amenity:''};
const rows=[{id:1,name:'Home',city:'Lahore',address:'Approximate area',type:'P2P',rating:4.5,amenities:['Wi-Fi'],connectors:[{id:1,charging_type:'AC',connector_type:'Type2',max_power_kw:22,price_per_kwh:50,status:'AVAILABLE'}]},
{id:2,name:'Business',city:'Karachi',type:'B2P',rating:3,connectors:[{id:2,charging_type:'DC',connector_type:'CCS2',max_power_kw:120,price_per_kwh:100,status:'OFFLINE'}]},
{id:3,name:'Mixed units',city:'Lahore',type:'B2P',connectors:[{id:3,charging_type:'AC',connector_type:'Type 2',max_power_kw:7,price_per_kwh:40,status:'AVAILABLE'},{id:4,charging_type:'DC',connector_type:'CCS2',max_power_kw:180,price_per_kwh:150,status:'OFFLINE'}]},
{id:4,name:'Existing listing',city:'Lahore',connectors:[]}];
const find=changes=>Array.from(filterLocations(rows,{...defaults,...changes}),s=>s.id);
check('existing locations without ports remain discoverable until equipment filters are selected',()=>assert.deepEqual(find({}),[1,2,3,4]));
check('host and commercial filters distinguish actual catalog types',()=>{assert.deepEqual(find({kind:'P2P'}),[1]);assert.deepEqual(find({kind:'B2P'}),[2,3]);});
check('connector variants normalize without inventing compatibility',()=>{assert.equal(connectorKey('Type_2'),'type2');assert.deepEqual(find({connector:'Type 2'}),[1,3]);});
check('all equipment constraints must match the same physical port',()=>assert.deepEqual(find({charging:'DC',available:true}),[]));
check('price, power and availability filters compose correctly',()=>assert.deepEqual(find({maxPrice:60,minPower:11,available:true}),[1]));
check('search, city, amenities and real ratings compose correctly',()=>assert.deepEqual(find({query:'home',city:'Lahore',amenity:'Wi-Fi',minRating:4}),[1]));
check('unknown ratings do not satisfy minimum rating',()=>assert.deepEqual(find({minRating:1}),[1,2]));
check('distance is zero for identical positions and plausible for nearby points',()=>{assert.equal(distanceKm({lat:31,lng:74},{lat:31,lng:74}),0);const d=distanceKm({lat:31,lng:74},{lat:31.01,lng:74});assert.ok(d>1&&d<1.2);});
check('nearest locations come first and unknown coordinates go last',()=>{
  const stations = [
    {...rows[0],latitude:32,longitude:74},
    {...rows[1],latitude:null,longitude:74},
    {...rows[2],latitude:31.01,longitude:74},
    {...rows[3],latitude:95,longitude:74},
  ];
  assert.deepEqual(Array.from(rankLocationsByDistance(stations,{lat:31,lng:74}),r=>r.station.id),[3,1,2,4]);
  assert.deepEqual(Array.from(rankLocationsByDistance(stations,null),r=>r.station.id),[1,2,3,4]);
});
check('directions request driving navigation to the public charger from the device location',()=>{
  const url = new URL(chargerDirectionsUrl({latitude:31,longitude:74}));
  assert.equal(url.origin + url.pathname,'https://www.google.com/maps/dir/');
  assert.equal(url.searchParams.get('api'),'1');
  assert.equal(url.searchParams.get('destination'),'31,74');
  assert.equal(url.searchParams.get('travelmode'),'driving');
  assert.equal(url.searchParams.get('dir_action'),'navigate');
  assert.equal(url.searchParams.has('origin'),false);
});
check('directions require valid public coordinates',()=>{
  assert.equal(chargerDirectionsUrl({latitude:31,longitude:74,approximate_location:true}),null);
  assert.equal(chargerDirectionsUrl({latitude:null,longitude:74}),null);
  assert.equal(chargerDirectionsUrl({latitude:95,longitude:74}),null);
});
console.log(`Passed ${checks} discovery checks with test-only fixtures.`);
