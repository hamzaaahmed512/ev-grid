"use client";
import BusinessGuard from '@/components/business/BusinessGuard';
import PortalFrame from '@/components/PortalFrame';
import {businessLinks} from '@/lib/portal-navigation';
export default function BusinessLayout({children}:{children:React.ReactNode}){
 return <PortalFrame role="station_operator" links={businessLinks}><BusinessGuard><div className="business-content">{children}</div></BusinessGuard></PortalFrame>;
}
