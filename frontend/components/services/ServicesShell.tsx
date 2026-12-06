'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarDays,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import PortalFrame from '@/components/PortalFrame';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';
import '@/app/marketplace/marketplace-ui.css';
import '@/app/services/services-ui.css';

const SUBNAV_LINKS = [
  { href: '/services', label: 'Find specialists', icon: Search, exact: true },
  { href: '/services/appointments', label: 'My appointments', icon: CalendarDays, exact: false },
];

export function ServicesShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/services';
  const currentLink = SUBNAV_LINKS.find(({ href, exact }) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`),
  );

  if (pathname === "/services/dashboard" || pathname.startsWith("/services/dashboard/")) {
    return (
      <PortalFrame workspace="provider" links={[
        { href: "/services/dashboard", label: "Overview", icon: "overview" },
        { href: "/services/dashboard/profile", label: "Profile & areas", icon: "profile" },
        { href: "/services/dashboard/listings", label: "EV services", icon: "services" },
        { href: "/services/dashboard/bookings", label: "Bookings", icon: "bookings" },
        { href: "/services/dashboard/availability", label: "Availability", icon: "calendar" },
        { href: "/services/dashboard/reviews", label: "Reviews", icon: "reviews" },
      ]}>{children}</PortalFrame>
    );
  }

  return (
    <div className="mp-shell">
      <PublicSiteHeader active="Services" />

      <nav className="mp-subnav svc-subnav" data-public-secondary-nav aria-label="EV Services navigation">
        <div className="mp-subnav-inner">
          <div className="mp-subnav-links">
            {SUBNAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = currentLink === item;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`mp-subnav-link${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
          <div className="mp-subnav-actions">
            <Link href="/services/dashboard/listings" className="mp-btn-outline">
              <Wrench size={14} />
              <span>Provider dashboard</span>
            </Link>
          </div>
        </div>
      </nav>

      <main className="mp-main" id="public-content" tabIndex={-1}>{children}</main>
      <MarketplaceFooter />
    </div>
  );
}

export function ServicesAuthPrompt({
  title,
  description,
  redirectPath,
}: {
  title: string;
  description: string;
  redirectPath?: string;
}) {
  const loginHref = redirectPath
    ? `/login?redirect=${encodeURIComponent(redirectPath)}`
    : '/login';

  return (
    <div className="mp-wrap" style={{ paddingTop: 32, paddingBottom: 48 }}>
      <div className="mp-state-card">
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: '#ecfdf5',
            color: '#047857',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 14,
          }}
        >
          <ShieldCheck size={24} />
        </div>
        <h2>{title}</h2>
        <p>{description}</p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Link href={loginHref} className="mp-btn-primary">
            Sign in to EV Grid
          </Link>
          <Link href="/register" className="mp-btn-outline">
            Create an account
          </Link>
          <Link href="/services" className="mp-btn-ghost">
            Browse EV Specialists
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ConfirmServiceDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div className="mp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="svc-modal-title">
      <div className="mp-modal-card">
        <h3 id="svc-modal-title">{title}</h3>
        <p>{message}</p>
        <div className="mp-modal-actions">
          <button type="button" className="mp-btn-outline" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'mp-btn-danger' : 'mp-btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
