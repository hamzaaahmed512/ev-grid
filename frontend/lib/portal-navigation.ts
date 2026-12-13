import type { AccountRole } from './roles';
export type PortalLink = {label:string;href:string;icon:string;action?:string};
export const portalLabels: Record<AccountRole,string> = {driver:'Driver portal',host:'Host portal',station_operator:'Station portal',admin:'Administration'};
const partnerLinks=(kind:'host'|'station'):PortalLink[]=>[
 {label:'Overview',href:`/dashboard/${kind}`,icon:'overview'},
 {label:kind==='host'?'My locations':'Locations',href:`/dashboard/${kind}/locations`,icon:'locations'},
 {label:'Chargers',href:`/dashboard/${kind}/chargers`,icon:'chargers'},
 {label:'Bookings',href:`/dashboard/${kind}/bookings`,icon:'bookings'},
 {label:'Messages',href:'/messages',icon:'messages'},
 {label:'Availability',href:`/dashboard/${kind}/calendar`,icon:'calendar'},
 {label:'Analytics',href:`/dashboard/${kind}/analytics`,icon:'analytics'},
 {label:'Earnings',href:`/dashboard/${kind}/earnings`,icon:'earnings'},
 {label:'Reviews',href:`/dashboard/${kind}/reviews`,icon:'reviews'},
];
export const portalLinks: Record<AccountRole,PortalLink[]> = {
 driver:[
  {label:'Overview',href:'/dashboard/driver',icon:'overview',action:'Dashboard'},
  {label:'Find chargers',href:'/dashboard/driver?view=explore',icon:'explore',action:'Find Chargers'},
  {label:'Plan Your Journey',href:'/dashboard/journey',icon:'journey'},
  {label:'My bookings',href:'/dashboard/bookings',icon:'bookings'},
  {label:'Messages',href:'/messages',icon:'messages'},
  {label:'My vehicles',href:'/dashboard/vehicles',icon:'vehicles'},
  {label:'Charging history',href:'/dashboard/sessions',icon:'history'},
  {label:'Saved locations',href:'/dashboard/driver?view=saved',icon:'saved',action:'Favorites'},
 ],
 host:partnerLinks('host'),station_operator:partnerLinks('station'),
 admin:[{label:'Applications',href:'/admin/applications',icon:'applications'},{label:'Review moderation',href:'/admin/reviews',icon:'reviews'},{label:'Marketplace settings',href:'/admin/settings',icon:'settings'}],
};
export const businessLinks:PortalLink[]=[{label:'Overview',href:'/business',icon:'overview'},{label:'Stations',href:'/business/stations',icon:'locations'},{label:'Bookings',href:'/business/bookings',icon:'bookings'},{label:'Messages',href:'/messages',icon:'messages'},{label:'Earnings',href:'/business/earnings',icon:'earnings'}];
