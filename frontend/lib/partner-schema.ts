export type PartnerKind = 'host' | 'station';
export type PartnerData = Record<string, string | boolean | string[] | Charger[]>;
export type Charger = { name: string; manufacturer: string; model: string; serial: string; chargingType: string; connectors: string[]; power: string; ports: string; price: string; availability: string };
export type Field = { key: string; label: string; type?: string; options?: string[]; required?: boolean; help?: string };
export type Step = { title: string; fields: Field[]; documents?: string[]; map?: boolean; equipment?: boolean; payout?: boolean; review?: boolean };
const field = (key: string, label: string, type = 'text', options?: string[], required = true, help?: string): Field => ({ key, label, type, options, required, help });
export const connectors = ['Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS'];
export const documentLabels: Record<string,string> = {
  profile:'Profile photograph', identityFront:'Identity document front', identityBack:'Identity document back', ownershipProof:'Ownership or charger authorization', safety:'Electrical installation / safety documentation', supporting:'Additional supporting document', chargerPhoto:'Charger photograph', parkingPhoto:'Parking area photograph', logo:'Business logo', authorization:'Representative authorization', businessRegistration:'Business registration certificate', tax:'Tax documents', stationOwnership:'Station ownership or lease', permit:'Permits / licenses', stationPhoto:'Station photograph',
};
const location = [field('address','Complete address','textarea'),field('latitude','Latitude','number'),field('longitude','Longitude','number')];
const timeFields = [field('openTime','Opening time','time'),field('closeTime','Closing time','time'),field('alwaysOpen','Open 24/7','checkbox',undefined,false)];
const identity = [field('identityType','Identity document type','select',['CNIC','Passport','National identity card']),field('identityNumber','Identity document number')];
export const hostSteps: Step[] = [
  {title:'Personal information',fields:[field('legalName','Full legal name'),field('phone','Phone number','tel'),field('country','Country','select',['Pakistan']),field('province','Province / state'),field('city','City'),...identity],documents:['profile']},
  {title:'Verification',fields:[field('ownership','Property ownership status','select',['Owner','Tenant with authorization','Authorized operator'])],documents:['identityFront','identityBack','ownershipProof','safety','supporting']},
  {title:'Charger location',fields:[field('listingName','Charger listing name'),...location,field('postalCode','Postal code'),field('parking','Parking availability','select',['Dedicated parking','Shared parking','Street parking']),field('parkingInstructions','Parking instructions','textarea',undefined,false),field('accessInstructions','Private access instructions','textarea')],map:true},
  {title:'Charger specifications',fields:[field('manufacturer','Charger manufacturer'),field('model','Charger model'),field('chargingType','Charging type','select',['AC','DC']),field('connectors','Connector types','multi',connectors),field('power','Maximum power (kW)','number'),field('ports','Number of ports','number'),field('vehicles','Supported vehicle types','multi',['Car','Motorcycle','Van','Bus','Truck']),field('smart','Charger operation','select',['Smart','Manual']),field('installation','Installation','select',['Indoor','Outdoor'])],documents:['chargerPhoto','parkingPhoto']},
  {title:'Pricing & availability',fields:[field('priceKwh','Price per kWh (PKR)','number'),field('hourlyPrice','Hourly price (PKR, if permitted)','number',undefined,false),field('minDuration','Minimum booking (minutes)','number'),field('maxDuration','Maximum booking (minutes)','number'),field('days','Available days','multi',['Mon','Tue','Wed','Thu','Fri','Sat','Sun']),...timeFields,field('bookingMode','Booking approval','select',['Manual approval','Instant booking']),field('cancellation','Cancellation policy','textarea'),field('blockedDates','Unavailable dates (YYYY-MM-DD, comma separated)','text',undefined,false)]},
  {title:'Payout setup',fields:[],payout:true},
  {title:'Review & submit',fields:[],review:true},
];
export const stationSteps: Step[] = [
  {title:'Business information',fields:[field('country','Operating country','select',['Pakistan']),field('businessName','Registered business name'),field('businessType','Business type','select',['Company','Sole proprietor','Partnership','Public organization']),field('registrationNumber','Business registration number'),field('taxNumber','NTN / tax number (if applicable)','text',undefined,false),field('businessEmail','Business email','email'),field('phone','Business phone','tel'),field('website','Business website','url'),field('businessAddress','Registered business address','textarea'),field('stationCount','Existing station count','number')],documents:['logo']},
  {title:'Authorized representative',fields:[field('representativeName','Full name'),field('designation','Designation'),field('representativePhone','Contact number','tel'),field('representativeEmail','Email address','email'),...identity],documents:['identityFront','identityBack','authorization']},
  {title:'Business verification',fields:[],documents:['businessRegistration','tax','stationOwnership','safety','permit','supporting']},
  {title:'First station',fields:[field('stationName','Station name'),field('description','Station description','textarea'),...location,...timeFields,field('supportContact','Customer support contact'),field('parkingSpaces','Total parking spaces','number'),field('accessibility','Accessibility information','textarea'),field('amenities','Amenities','multi',['Restrooms','Restaurants','Cafe','Waiting lounge','Wi-Fi','Security','CCTV','Covered parking','Convenience store','Wheelchair access'],false)],map:true,documents:['stationPhoto']},
  {title:'Charging equipment',fields:[],equipment:true,documents:['chargerPhoto']},
  {title:'Pricing & payouts',fields:[field('pricingNotes','Peak/off-peak, parking, idle fee and discount proposals','textarea',undefined,false,'Optional proposal only. These fees are not activated or charged during onboarding.'),field('cancellation','Cancellation policy','textarea')],payout:true},
  {title:'Review & submit',fields:[],review:true},
];
export const stepsFor = (kind: PartnerKind) => kind === 'host' ? hostSteps : stationSteps;
export const editable = (status: string) => ['draft','information_required','rejected'].includes(status);
export function initialData(): PartnerData { return {country:'Pakistan',privacyConsent:false,payoutDeferred:true}; }
export function validateStep(kind: PartnerKind, step: number, data: PartnerData): Record<string,string> {
  const errors: Record<string,string> = {};
  for (const f of stepsFor(kind)[step].fields) {
    const v = data[f.key];
    if (f.required && (v === undefined || v === '' || (Array.isArray(v) && !v.length))) errors[f.key] = 'This field is required.';
    if (typeof v === 'string' && v.length > 4000) errors[f.key] = 'Use 4,000 characters or fewer.';
    if (f.type === 'number' && v !== undefined && v !== '' && (!Number.isFinite(Number(v)) || Math.abs(Number(v))>1e9)) errors[f.key] = 'Enter a valid number.';
    if (f.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) errors[f.key] = 'Enter a valid email address.';
    if (f.type === 'url' && v) { try { if(!['http:','https:'].includes(new URL(String(v)).protocol)) throw Error(); } catch { errors[f.key]='Use a full https:// website address.'; } }
    if (f.options && v && (f.type==='multi' ? !Array.isArray(v) || v.some(x=>!f.options!.includes(String(x))) : !f.options.includes(String(v)))) errors[f.key]='Choose one of the available options.';
  }
  if(data.ports!==undefined && !Number.isInteger(Number(data.ports)))errors.ports='Use a whole number of ports.';
  for (const key of ['power','ports','minDuration','maxDuration']) if(data[key]!==undefined && Number(data[key])<=0) errors[key]='Must be greater than zero.';
  for (const key of ['priceKwh','hourlyPrice','stationCount','parkingSpaces']) if(data[key]!==undefined && Number(data[key])<0) errors[key]='Cannot be negative.';
  if (data.latitude!==undefined && (Number(data.latitude)<-90 || Number(data.latitude)>90)) errors.latitude='Use -90 to 90.';
  if (data.longitude!==undefined && (Number(data.longitude)<-180 || Number(data.longitude)>180)) errors.longitude='Use -180 to 180.';
  if (data.minDuration && data.maxDuration && Number(data.maxDuration)<Number(data.minDuration)) errors.maxDuration='Must be at least the minimum duration.';
  if (stepsFor(kind)[step].equipment) {
    const units = data.chargers;
    if (!Array.isArray(units) || !units.length || typeof units[0] !== 'object') errors.chargers='Add at least one complete charging unit.';
    else if(new Set((units as Charger[]).map(unit=>(unit.serial||'').trim())).size!==units.length) errors.chargers='Use a unique serial number for each charging unit.';
    else for(const unit of units as Charger[]) if(!unit.name?.trim() || !unit.serial?.trim() || !unit.manufacturer?.trim() || !unit.model?.trim() || !['AC','DC'].includes(unit.chargingType) || !unit.connectors?.length || unit.connectors.some(c=>!connectors.includes(c)) || !(Number(unit.power)>0) || !(Number(unit.ports)>=1) || unit.price==='' || !(Number(unit.price)>=0)) errors.chargers='Complete all charging unit details, connectors, power and price.';
  }
  return errors;
}
export function validateApplication(kind: PartnerKind, data: PartnerData) {
  return Object.assign({}, ...stepsFor(kind).map((_,i)=>validateStep(kind,i,data))) as Record<string,string>;
}
export function verifiedFileType(bytes: Uint8Array): string | null {
  if(bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff)return 'image/jpeg';
  if([137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))return 'image/png';
  const text = (start: number,end: number) => String.fromCharCode(...bytes.slice(start,end));
  if(text(0,4)==='RIFF' && text(8,12)==='WEBP')return 'image/webp';
  if(text(0,5)==='%PDF-')return 'application/pdf';
  return null;
}

export function validDraft(kind: PartnerKind, data: PartnerData): boolean {
  const fields=stepsFor(kind).flatMap(s=>s.fields);
  for(const [key,value] of Object.entries(data)) {
    if(['privacyConsent','acceptedPolicies','payoutDeferred'].includes(key)){if(typeof value!=='boolean')return false;continue;}
    if(key==='policyVersion'){if(typeof value!=='string'||value.length>100)return false;continue;}
    if(key==='chargers') {
      if(!Array.isArray(value)||value.length>20)return false;
      for(const unit of value) {
        if(!unit||typeof unit!=='object'||Array.isArray(unit))return false;
        if(!['name','manufacturer','model','serial','chargingType','power','ports','price','availability','connectors'].every(k=>Object.prototype.hasOwnProperty.call(unit,k)))return false;
        for(const [unitKey,unitValue] of Object.entries(unit)) {
          if(unitKey==='connectors'){if(!Array.isArray(unitValue)||unitValue.some(v=>typeof v!=='string'||!connectors.includes(v)))return false;}
          else if(!['name','manufacturer','model','serial','chargingType','power','ports','price','availability'].includes(unitKey)||typeof unitValue!=='string'||unitValue.length>4000)return false;
        }
      }
      continue;
    }
    const f=fields.find(f=>f.key===key);
    if(!f)return false;
    if(f.type==='checkbox'){if(typeof value!=='boolean')return false;}
    else if(f.type==='multi'){if(!Array.isArray(value)||value.some(v=>typeof v!=='string'||!f.options?.includes(v)))return false;}
    else if(typeof value!=='string'||value.length>4000)return false;
  }
  return true;
}
