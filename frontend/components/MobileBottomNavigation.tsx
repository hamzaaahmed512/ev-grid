'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CalendarDays, Compass, Heart, MessageCircle, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useMessageUnread } from '@/lib/use-message-unread';
import { savedStationsHref } from '@/lib/navigation';

export default function MobileBottomNavigation() {
  const auth = useAuth(); const pathname = usePathname(); const params = useSearchParams();
  const available = !!auth.user && auth.roles.includes('driver');
  const unread = useMessageUnread(auth.user?.id, available);
  useEffect(() => {
    document.documentElement.classList.toggle('ev-has-bottom-nav', available);
    return () => document.documentElement.classList.remove('ev-has-bottom-nav');
  }, [available]);
  if (!available || pathname.startsWith('/login') || pathname.startsWith('/collaborator/register')) return null;
  const selected = pathname === '/messages' ? 'Messages' : pathname === '/profile' ? 'Profile' : pathname === '/dashboard/bookings' ? 'Bookings' : pathname === '/dashboard/driver' && params.get('view') === 'saved' ? 'Saved' : pathname === '/' ? 'Explore' : '';
  return <nav className="ev-bottom-nav" aria-label="Mobile shortcuts">{[
    { label: 'Explore', href: '/?section=Find%20Chargers', icon: Compass },
    { label: 'Bookings', href: '/dashboard/bookings', icon: CalendarDays },
    { label: 'Messages', href: '/messages', icon: MessageCircle },
    { label: 'Saved', href: savedStationsHref, icon: Heart },
    { label: 'Profile', href: '/profile', icon: UserRound },
  ].map(({ label, href, icon: Icon }) => <Link key={label} href={href} aria-current={selected === label ? 'page' : undefined}><Icon size={20}/><span>{label}</span>{label === 'Messages' && !!unread && <span className="message-unread-badge"
    aria-label={`${unread} unread ${unread === 1 ? 'message' : 'messages'}`}>{unread > 99 ? '99+' : unread}</span>}</Link>)}</nav>;
}
