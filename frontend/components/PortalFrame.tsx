'use client';
import Link from 'next/link';
import Image from 'next/image';
import {usePathname, useRouter} from 'next/navigation';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {ArrowUpRight,Bell,Building2,CalendarClock,CalendarDays,Car,ChartNoAxesCombined,ChevronRight,Clock,FileCheck2,Heart,LayoutDashboard,LogOut,MapPin,Menu,MessageCircle,PlugZap,Route,Settings,ShieldCheck,Star,Store,UserRound,Wallet,Wrench,X} from 'lucide-react';
import {useMessageUnread} from '@/lib/use-message-unread';
import {useAuth} from '@/lib/auth-context';
import {avatarSource} from '@/lib/navigation';
import {portalRole,type AccountRole} from '@/lib/roles';
import {portalLinks,portalLabels,type PortalLink} from '@/lib/portal-navigation';
import {activeModule,moduleLink,modules} from '@/lib/module-navigation';
const icons:Record<string,typeof LayoutDashboard>={overview:LayoutDashboard,locations:Building2,chargers:PlugZap,bookings:CalendarDays,messages:MessageCircle,calendar:CalendarClock,analytics:ChartNoAxesCombined,earnings:Wallet,reviews:Star,explore:MapPin,journey:Route,vehicles:Car,history:Clock,saved:Heart,applications:FileCheck2,settings:Settings,listings:Store,inquiries:MessageCircle,services:Wrench,profile:UserRound};
type PortalWorkspace = "seller" | "provider";
type Props={workspace?:PortalWorkspace;children:ReactNode;role?:AccountRole;title?:string;active?:string;links?:PortalLink[];onNavigate?:(page:string)=>void};
export default function PortalFrame({children,workspace,role:suppliedRole,title,active,links:suppliedLinks,onNavigate}:Props){
 const auth=useAuth(),pathname=usePathname(),router=useRouter(),role=suppliedRole||portalRole(auth.roles);
 const [failedPicture,setFailedPicture]=useState<string>();
 const links=suppliedLinks||(role?portalLinks[role]:[]),label=workspace === "seller" ? "Seller portal" : workspace === "provider" ? "Provider portal" : role ? portalLabels[role] : "Your account";
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const unread = useMessageUnread(auth.user?.id, role === 'driver' || role === 'host' || role === 'station_operator');
 const previousUnread = useRef<{ account: typeof auth.user; count: number } | null>(null);
 const [newMessage, setNewMessage] = useState(false);
 useEffect(() => {
  if (unread === undefined) return;
  const previous = previousUnread.current;
  previousUnread.current = { account: auth.user, count: unread };
  if (previous && previous.account?.id === auth.user?.id && unread > previous.count) setNewMessage(true);
 }, [unread, auth.user]);
 useEffect(() => {
  if (!newMessage) return;
  const timer = window.setTimeout(() => setNewMessage(false), 5000);
  return () => window.clearTimeout(timer);
 }, [newMessage]);
 const unreadLabel = unread ? `${unread} unread ${unread === 1 ? 'message' : 'messages'}` : undefined;
 const drawer=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 const selected=(item:PortalLink)=>workspace ? pathname === item.href : active?item.action===active||item.label.toLowerCase()===active.toLowerCase():!item.href.includes('?')&&(pathname===item.href||item.href!=='/business'&&item.href!=='/dashboard/host'&&item.href!=='/dashboard/station'&&item.href!=='/dashboard/driver'&&pathname.startsWith(item.href+'/'));
 const current=links.find(selected);
 // Internal page keys ("Dashboard", "Find Chargers", "Favorites") show as the menu label so the header matches the sidebar.
 const heading=(current&&title&&(title===current.action||title.toLowerCase()===current.label.toLowerCase())?current.label:title)||current?.label||(pathname==='/profile'?'Profile':pathname==='/settings'?'Settings':pathname==='/notifications'?'Notifications':pathname==='/application-status'?'Verification':label);
 useEffect(()=>setOpen(false),[pathname,active]);
 useEffect(()=>{
  if(!open)return;
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';drawer.current?.showModal();
  const resize=()=>{if(window.innerWidth>=1100)setOpen(false);};window.addEventListener('resize',resize);
  return()=>{drawer.current?.close();document.body.style.overflow=overflow;window.removeEventListener('resize',resize);trigger.current?.focus();};
 },[open]);
 async function logout(){setBusy(true);setError('');try{await auth.logout();router.push('/login');}catch{setError('We could not sign you out. Please try again.');setBusy(false);}}
 function renderLink(item: PortalLink) {
  const Icon = icons[item.icon] || LayoutDashboard;
  const isActive = selected(item);
  const props = { className: isActive ? 'is-active' : '', 'aria-current': isActive ? 'page' as const : undefined };
  const content = <><Icon size={19} aria-hidden="true"/><span>{item.label}</span>{item.icon === 'messages' && !!unread ? <span className="message-unread-badge" aria-label={unreadLabel}>{unread > 99 ? '99+' : unread}</span> : isActive && <span className="portal-active-dot"/>}</>;
  if (onNavigate && item.action) {
   const action = item.action;
   return <button key={item.href} type="button" {...props} onClick={() => {onNavigate(action);setOpen(false);}}>{content}</button>;
  }
  return <Link key={item.href} {...props} href={item.href} onClick={() => setOpen(false)}>{content}</Link>;
 }

 const groups = workspace ? [{label: workspace === 'seller' ? 'Selling' : 'Services', icons: links.map(item => item.icon)}] : role === 'driver'
  ? [{label:'Charging', icons:['overview','explore','journey','bookings','messages','saved']}, {label:'Garage', icons:['vehicles','history']}]
  : role === 'host' || role === 'station_operator'
   ? [{label:'Operations', icons:['overview','locations','chargers','bookings','messages','calendar']}, {label:'Performance', icons:['analytics','earnings','reviews']}]
   : [{label:'Moderation', icons:['applications','reviews']}, {label:'Configuration', icons:['settings']}];
 const usedIcons = new Set(groups.flatMap(group => group.icons));
 const navigationGroups = [
  ...groups.map(group => ({label:group.label, links:links.filter(item => group.icons.includes(item.icon))})),
  {label:'Workspace', links:links.filter(item => !usedIcons.has(item.icon))},
 ].filter(group => group.links.length);
 const currentModule = activeModule(pathname);
 const moduleIcons = { charging: PlugZap, marketplace: Store, services: Wrench };
 const nav = () => <>
  <div className="portal-brand-row">
   <Link className="portal-brand" href="/" aria-label="EV Grid home"><span><Image src="/ev-grid-logo-teal.webp?v=2" width={39} height={39} sizes="39px" alt=""/></span><strong>EV Grid<span>.</span></strong></Link>
   <span className="portal-edition">{label}</span>
  </div>
  <nav className="portal-navigation" aria-label={`${label} navigation`}>
   {navigationGroups.map(group => <div key={group.label}>
    <p className="portal-nav-label">{group.label}</p>
    <div className="portal-links">{group.links.map(renderLink)}</div>
   </div>)}
  </nav>
  <div className="portal-account-nav">
   <p className="portal-nav-label">Account</p>
   <Link href="/profile" aria-current={pathname==='/profile'?'page':undefined}><UserRound size={18}/> Profile</Link>
   <Link href="/settings" aria-current={pathname==='/settings'?'page':undefined}><Settings size={18}/> Settings</Link>
   <Link href="/notifications" aria-current={pathname==='/notifications'?'page':undefined}><Bell size={18}/> Notifications</Link>
   {(role==='host'||role==='station_operator')&&<Link href="/application-status" aria-current={pathname==='/application-status'?'page':undefined}><ShieldCheck size={18}/> Verification</Link>}
   {role==='station_operator'&&!suppliedLinks&&<Link href="/business/stations"><Building2 size={18}/> Station management</Link>}
  </div>
  <div className="portal-sidebar-end">
   <Link href="/">Back to website <ArrowUpRight size={15}/></Link>
   {auth.user && <button disabled={busy} onClick={logout}><LogOut size={17}/>{busy?'Signing out…':'Sign out'}</button>}
  </div>
 </>;
 const initials=(auth.user?.name||'EV').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
 const picture=avatarSource(auth.user?.profile_image_url);
 return (
  <div className="portal-frame" data-portal={workspace || role || 'account'}>
   <a className="skip-link" href={`#${id}-content`}>Skip to main content</a>
   <aside className="portal-sidebar">{nav()}</aside>
   <dialog
    ref={drawer}
    id={`${id}-navigation`}
    className="portal-drawer"
    aria-label={`${label} menu`}
    onClose={() => setOpen(false)}
    onCancel={() => setOpen(false)}
    onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}
   >
    <div>
     <button className="icon-button portal-drawer-close" aria-label="Close navigation" onClick={() => setOpen(false)}><X size={22}/></button>
     {nav()}
    </div>
   </dialog>
   <div className="portal-body">
    <header className="portal-topbar">
     <div className="portal-topbar-start">
      <button ref={trigger} className="icon-button portal-menu-trigger" aria-label="Open portal navigation" aria-expanded={open} aria-controls={`${id}-navigation`} onClick={() => setOpen(true)}><Menu size={22}/></button>
      <div className="portal-breadcrumb"><span>{label}</span><ChevronRight size={14} aria-hidden="true"/><strong>{heading}</strong></div>
      {role === 'driver' && !workspace && <span className="driver-header-markhor" aria-hidden="true" />}
     </div>
     <div className="portal-topbar-end">
      {!auth.user && workspace ? (
       <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="btn btn-primary btn-sm">Sign in</Link>
      ) : (
       <>
        <Link href="/notifications" className="portal-header-icon" aria-label={unreadLabel ? `Open notifications, ${unreadLabel}` : 'Open notifications'}>
         <Bell size={19}/>
         {!!unread && <span className="message-unread-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
        </Link>
        <Link href="/profile" className="portal-user" aria-label="Open profile">
         <span className="portal-avatar">{picture && picture !== failedPicture
          // eslint-disable-next-line @next/next/no-img-element -- uploaded or preset avatar
          ? <img src={picture} alt="" width={44} height={44} onError={() => setFailedPicture(picture)}/>
          : initials}</span>
         <span><strong>{auth.user?.name || 'EV Grid account'}</strong><small>{label}</small></span>
        </Link>
       </>
      )}
     </div>
     {(role !== 'driver' || modules.length > 1) && <nav className="portal-module-nav" aria-label="Main sections">
      {modules.map(module => {
       const { id } = module;
       const Icon = moduleIcons[id];
       const { href, label } = moduleLink(module, role === 'driver');
       const isCurrent = currentModule === id && (id !== 'charging' || role === 'driver');
       return <Link key={id} href={href} aria-current={isCurrent ? 'location' : undefined}>
        <Icon size={17} aria-hidden="true"/><span>{label}</span>
       </Link>;
      })}
     </nav>}
    </header>
    <main className="portal-content" id={`${id}-content`} tabIndex={-1}>
     {newMessage && <div className="toast message-notification-toast" role="status">
      New reservation message <Link href="/messages" onClick={() => setNewMessage(false)}>Open Messages</Link>
      <button type="button" aria-label="Dismiss message notification" onClick={() => setNewMessage(false)}><X size={16}/></button>
     </div>}
     {error && <p className="ui-notice error" role="alert">{error}</p>}
     {children}
    </main>
    <footer className="portal-footer">
     <span>EV Grid <span>·</span> Charge. Share. Go.</span>
     <Link href="/partner-policy">Platform policies <ArrowUpRight size={13}/></Link>
    </footer>
   </div>
  </div>
 );
}
