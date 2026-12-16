"use client";
import {usePathname} from 'next/navigation';
import PortalFrame from '@/components/PortalFrame';
export default function DashboardLayout({children}:{children:React.ReactNode}){
 const pathname=usePathname();
 return ['/dashboard/bookings','/dashboard/sessions','/dashboard/vehicles','/dashboard/journey','/dashboard/reviews'].includes(pathname)?<PortalFrame role="driver">{children}</PortalFrame>:children;
}
