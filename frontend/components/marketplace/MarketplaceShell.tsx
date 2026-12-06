'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CarFront,
  Compass,
  Heart,
  Lock,
  Package,
  PlusCircle,
  X,
} from 'lucide-react';
import PortalFrame from '@/components/PortalFrame';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';
import '@/app/marketplace/marketplace-ui.css';

const NAV_LINKS = [
  { href: '/marketplace', label: 'Browse', icon: Compass, exact: true },
  { href: '/marketplace/vehicles', label: 'Vehicles', icon: CarFront, exact: false },
  { href: '/marketplace/parts', label: 'Parts', icon: Package, exact: false },
  { href: '/marketplace/favorites', label: 'Favorites', icon: Heart, exact: false },
] as const;

export function MarketplaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  if (pathname === "/marketplace/seller" || pathname.startsWith("/marketplace/seller/") || pathname === "/marketplace/sell") {
    return (
      <PortalFrame workspace="seller" links={[
        { href: "/marketplace/seller", label: "Overview", icon: "overview" },
        { href: "/marketplace/seller/listings", label: "My listings", icon: "listings" },
        { href: "/marketplace/seller/inquiries", label: "Inquiries", icon: "inquiries" },
        { href: "/marketplace/sell", label: "Sell EV or part", icon: "vehicles" },
      ]}>{children}</PortalFrame>
    );
  }

  return (
    <>
      <PublicSiteHeader active="Marketplace" />
      <nav className="mp-subnav mp-marketplace-subnav" data-public-secondary-nav aria-label="Marketplace navigation">
        <div className="mp-wrap mp-subnav-inner">
          <div className="mp-subnav-links">
            {NAV_LINKS.map(({ href, label, icon: Icon, exact }) => {
              const active = exact
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  className="mp-subnav-link"
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
          <Link href="/marketplace/sell" className="btn btn-primary btn-sm mp-marketplace-sell">
            <PlusCircle size={16} aria-hidden="true" />
            Sell EV or Part
          </Link>
        </div>
      </nav>
      <main id="public-content" tabIndex={-1}>
        {children}
      </main>
      <MarketplaceFooter showSearch={false} />
    </>
  );
}

export function MarketplaceAuthPrompt({
  title,
  description,
  nextPath,
}: {
  title: string;
  description: string;
  nextPath: string;
}) {
  return (
    <section className="mp-wrap mp-page">
      <div className="partner-panel ui-route-state center-text">
        <span className="icon-tile" style={{ marginInline: 'auto', marginBottom: 14 }}>
          <Lock size={20} aria-hidden="true" />
        </span>
        <h1>{title}</h1>
        <p className="muted" style={{ fontSize: 14, maxWidth: 460, marginInline: 'auto' }}>
          {description}
        </p>
        <div className="inline-actions center" style={{ marginTop: 22 }}>
          <Link
            href={`/login?next=${encodeURIComponent(nextPath)}`}
            className="btn btn-primary"
          >
            Log in to continue
          </Link>
          <Link
            href={`/login?signup=1&next=${encodeURIComponent(nextPath)}`}
            className="btn btn-outline"
          >
            Create account
          </Link>
          <Link href="/marketplace" className="btn btn-ghost">
            Back to marketplace
          </Link>
        </div>
      </div>
    </section>
  );
}

export function ConfirmActionDialog({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      className="platform-dialog"
      style={{ maxWidth: 460 }}
      aria-labelledby="mp-confirm-title"
      onCancel={event => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div>
        <button
          type="button"
          className="icon-button platform-dialog-close"
          aria-label="Close confirmation dialog"
          disabled={busy}
          onClick={onCancel}
        >
          <X size={18} />
        </button>
        <h2 id="mp-confirm-title">{title}</h2>
        <p style={{ color: 'var(--muted)', lineHeight: 1.65 }}>{description}</p>
        <div className="inline-actions" style={{ justifyContent: 'flex-end', marginTop: 24 }}>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
