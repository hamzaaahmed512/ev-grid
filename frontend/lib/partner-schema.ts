export type PartnerKind = 'host' | 'station';
export type PartnerData = Record<string, string | boolean | string[] | Charger[]>;
export type Charger = { name: string; manufacturer: string; model: string; serial: string; chargingType: string; connectors: string[]; power: string; ports: string; price: string };
export type Field = { key: string; label: string; type?: string; options?: string[]; required?: boolean; help?: string };
export type Step = { title: string; fields: Field[]; documents?: string[]; map?: boolean; equipment?: boolean; review?: boolean };
const field = (key: string, label: string, type = 'text', options?: string[], required = true, help?: string): Field => ({ key, label, type, options, required, help });
export const connectors = ['Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS'];
export const documentLabels: Record<string,string> = {
  profile:'Profile photograph', identityFront:'Identity document front', identityBack:'Identity document back', ownershipProof:'Ownership or charger authorization', safety:'Electrical installation / safety documentation', supporting:'Additional supporting document', chargerPhoto:'Charger photograph', parkingPhoto:'Parking area photograph', logo:'Business logo', authorization:'Representative authorization', businessRegistration:'Business registration certificate', tax:'Tax documents', stationOwnership:'Station ownership or lease', permit:'Permits / licenses', stationPhoto:'Station photograph',
};
const location = [field('address','Complete address','textarea'),field('latitude','Latitude','number'),field('longitude','Longitude','number')];
export const hostSteps: Step[] = [
  {title:'Contact & verification',fields:[field('legalName','Full legal name'),field('phone','Contact phone','tel')],documents:['identityFront','identityBack','ownershipProof','safety']},
  {title:'Charger location',fields:[field('listingName','Charger listing name'),field('city','City'),...location],map:true,documents:['parkingPhoto']},
  {title:'Charger details',fields:[field('manufacturer','Manufacturer'),field('model','Model'),field('chargingType','Charging type','select',['AC','DC']),field('connectors','Connector types','multi',connectors),field('power','Maximum power (kW)','number'),field('ports','Number of ports','number'),field('priceKwh','Price per kWh (PKR)','number')],documents:['chargerPhoto']},
  {title:'Review & submit',fields:[],review:true},
];
export const stationSteps: Step[] = [
  {title:'Business & verification',fields:[field('businessName','Registered business name'),field('representativeName','Authorized representative’s name'),field('phone','Contact phone','tel')],documents:['identityFront','identityBack','authorization','businessRegistration','stationOwnership','safety']},
  {title:'Station location',fields:[field('stationName','Station name'),field('city','City'),...location],map:true,documents:['stationPhoto']},
  {title:'Charging units',fields:[],equipment:true},
  {title:'Review & submit',fields:[],review:true},
];
export const stepsFor = (kind: PartnerKind) => kind === 'host' ? hostSteps : stationSteps;
export const editable = (status: string) => ['draft','information_required','rejected'].includes(status);
export function initialData(): PartnerData { return {country:'Pakistan',privacyConsent:false}; }

const coordinate = /^[+-]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/;
const decimal = /^[0-9]+(?:[.][0-9]+)?$/;
const positiveInteger = /^[1-9][0-9]*$/;
const phone = /^[+]?[0-9 ()-]+$/;
const chargerKeys = ['name','manufacturer','model','serial','chargingType','connectors','power','ports','price'] as const;
const metadata = ['country','privacyConsent','acceptedPolicies','policyVersion'];
const boundedNumber = (value: string, pattern: RegExp, min: number, max: number) =>
  pattern.test(value) && Number(value) >= min && Number(value) <= max;

export function cleanDraft(kind: PartnerKind, data: PartnerData): PartnerData {
  const keys = [...metadata, ...stepsFor(kind).flatMap(step => step.fields.map(f => f.key))];
  if (kind === 'station') keys.push('chargers');
  const clean = Object.fromEntries(Object.entries(data).filter(([key]) => keys.includes(key)));
  if (Array.isArray(clean.chargers)) {
    clean.chargers = (clean.chargers as Charger[]).map(unit =>
      unit && typeof unit === 'object' && !Array.isArray(unit)
        ? Object.fromEntries(Object.entries(unit).filter(([key]) => chargerKeys.some(allowed => allowed === key))) as Charger
        : unit);
  }
  return clean;
}

export function validateStep(kind: PartnerKind, step: number, data: PartnerData): Record<string,string> {
  const errors: Record<string,string> = {};
  const current = stepsFor(kind)[step];
  for (const f of current.fields) {
    const value = data[f.key];
    const v = typeof value === 'string' ? value.trim() : '';
    if (f.type === 'multi') {
      if (!Array.isArray(value) || !value.length || value.some(option => typeof option !== 'string' || !f.options?.includes(option))) {
        errors[f.key] = 'Choose at least one supported connector.';
      }
      continue;
    }
    if (!v) errors[f.key] = 'This field is required.';
    else if (v.length > (f.type === 'textarea' ? 500 : 150)) errors[f.key] = `Use ${f.type === 'textarea' ? 500 : 150} characters or fewer.`;
    else if (f.options && !f.options.includes(String(value))) errors[f.key] = 'Choose one of the available options.';
    else if (f.type === 'tel' && (!phone.test(v) || !/^\d{10,15}$/.test(v.replace(/[ ()+-]/g,'')))) errors[f.key] = 'Enter a phone number with 10 to 15 digits.';
    else if (f.type === 'number') {
      const message = numberError(f.key,String(value));
      if (message) errors[f.key] = message;
    }
  }
  if (current.equipment) {
    const units = data.chargers as Charger[] | undefined;
    if (!Array.isArray(units) || !units.length || units.length > 20) errors.chargers = 'Add between 1 and 20 charging units.';
    else {
      const serials = new Set<string>();
      units.forEach((unit,index) => {
        const prefix = `charger-${index}-`;
        for (const key of ['name','manufacturer','model','serial'] as const) {
          if (typeof unit?.[key] !== 'string' || !unit[key].trim()) errors[prefix+key] = 'This field is required.';
          else if (unit[key].length > 150) errors[prefix+key] = 'Use 150 characters or fewer.';
        }
        if (unit?.serial?.trim()) {
          const serial = unit.serial.trim();
          if (serials.has(serial)) errors[prefix+'serial'] = 'Use a unique serial number.';
          serials.add(serial);
        }
        if (!['AC','DC'].includes(unit?.chargingType)) errors[prefix+'chargingType'] = 'Choose AC or DC.';
        if (!Array.isArray(unit?.connectors) || !unit.connectors.length || unit.connectors.some(c => !connectors.includes(c))) errors[prefix+'connectors'] = 'Choose at least one supported connector.';
        for (const key of ['power','ports','price'] as const) {
          const message = numberError(key,unit?.[key] ?? '');
          if (message) errors[prefix+key] = message;
        }
      });
    }
  }
  return errors;
}

function numberError(key: string, value: string): string {
  if (!value) return 'This field is required.';
  if ((key === 'latitude' || key === 'longitude') && !boundedNumber(value,coordinate,key === 'latitude' ? -90 : -180,key === 'latitude' ? 90 : 180)) return key === 'latitude' ? 'Enter a latitude from -90 to 90.' : 'Enter a longitude from -180 to 180.';
  if (key === 'ports' && !boundedNumber(value,positiveInteger,1,1e9)) return 'Enter a positive whole number of ports.';
  if (key === 'power' && (!boundedNumber(value,decimal,0,1e9) || Number(value) === 0)) return 'Enter a positive power rating in kW.';
  if ((key === 'price' || key === 'priceKwh') && !boundedNumber(value,decimal,0,1e9)) return 'Enter a non-negative price in PKR.';
  return '';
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
    if(['privacyConsent','acceptedPolicies'].includes(key)){if(typeof value!=='boolean')return false;continue;}
    if(key==='country'){if(value!=='Pakistan')return false;continue;}
    if(key==='policyVersion'){if(typeof value!=='string'||value.length>100)return false;continue;}
    if(key==='chargers') {
      if(kind!=='station'||!Array.isArray(value)||value.length>20)return false;
      for(const unit of value) {
        if(!unit||typeof unit!=='object'||Array.isArray(unit))return false;
        if(!chargerKeys.every(k=>Object.prototype.hasOwnProperty.call(unit,k)))return false;
        for(const [unitKey,unitValue] of Object.entries(unit)) {
          if(unitKey==='connectors'){if(!Array.isArray(unitValue)||unitValue.some(v=>typeof v!=='string'||!connectors.includes(v)))return false;}
          else if(!chargerKeys.some(allowed=>allowed===unitKey)||typeof unitValue!=='string'||unitValue.length>4000)return false;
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
