"use client";
import BusinessGuard from '@/components/business/BusinessGuard';
import PortalFrame from '@/components/PortalFrame';
// Older station records (from before the partner portal) are edited here, inside the normal station portal.
export default function BusinessLayout({children}:{children:React.ReactNode}){
 return <PortalFrame role="station_operator" title="Locations"><BusinessGuard><div className="business-content">{children}</div></BusinessGuard></PortalFrame>;
}
