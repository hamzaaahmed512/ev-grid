'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  CalendarCheck,
  Clock,
  LayoutDashboard,
  ShieldAlert,
  ShieldCheck,
  Star,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { LoadingState } from '@/components/Interface';
import { useAuth } from '@/lib/auth-context';
import {
  ServiceProviderProfile,
  ServiceProviderVerification,
  servicesApi,
  ServicesApiError,
} from '@/lib/api/services';
import { ServicesAuthPrompt } from './ServicesShell';

const DASHBOARD_TABS = [
  { href: '/services/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/services/dashboard/profile', label: 'Profile & Areas', icon: UserCheck, exact: false },
  { href: '/services/dashboard/listings', label: 'EV Services', icon: Wrench, exact: false },
  { href: '/services/dashboard/bookings', label: 'Bookings', icon: CalendarCheck, exact: false },
  { href: '/services/dashboard/availability', label: 'Availability', icon: Clock, exact: false },
  { href: '/services/dashboard/reviews', label: 'Reviews', icon: Star, exact: false },
];

export interface ProviderDashboardContextData {
  profile: ServiceProviderProfile;
  verification: ServiceProviderVerification | null;
  refresh: () => Promise<void>;
}

export function ProviderStatusBanner({
  profile,
  verification,
}: {
  profile: ServiceProviderProfile;
  verification: ServiceProviderVerification | null;
}) {
  const status = profile.verification_status;

  if (status === 'VERIFIED') {
    return (
      <div className="svc-status-alert is-verified" role="status">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <ShieldCheck size={19} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Verified EV Specialist</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              Your profile is published in the public EV Services directory and your active EV
              services are visible to drivers across Pakistan.
            </p>
          </div>
        </div>
        <Link href={`/services/${profile.id}`} className="mp-btn-outline">
          View public profile
        </Link>
      </div>
    );
  }

  if (status === 'PENDING') {
    return (
      <div className="svc-status-alert is-pending" role="status">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Clock size={19} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Verification Application Pending Review</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              Our admin team is reviewing your EV specialist credentials. You can prepare draft
              EV service listings now, but unapproved providers cannot publish public services until
              approved.
            </p>
          </div>
        </div>
        <Link href="/services/register" className="mp-btn-outline">
          Inspect verification docs
        </Link>
      </div>
    );
  }

  if (status === 'REJECTED') {
    return (
      <div className="svc-status-alert is-rejected" role="alert">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <AlertTriangle size={19} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Verification Application Rejected</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              {verification?.rejection_reason
                ? `Reason: ${verification.rejection_reason}`
                : 'Your EV verification submission was rejected. Update your certifications or documents and resubmit for review.'}
            </p>
          </div>
        </div>
        <Link href="/services/register" className="mp-btn-primary">
          Update &amp; Resubmit
        </Link>
      </div>
    );
  }

  if (status === 'SUSPENDED') {
    return (
      <div className="svc-status-alert is-suspended" role="alert">
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <ShieldAlert size={19} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Provider Account Suspended</strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              {verification?.rejection_reason
                ? `Note: ${verification.rejection_reason}`
                : 'Your provider profile and public EV services are currently hidden from public discovery.'}
            </p>
          </div>
        </div>
        <Link href="/services/register" className="mp-btn-outline">
          Review verification status
        </Link>
      </div>
    );
  }

  return (
    <div className="svc-status-alert is-unverified" role="status">
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <AlertTriangle size={19} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Verification Not Submitted Yet</strong>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
            Upload your identity or EV workshop certification documents and submit your application
            for verification before activating public EV services.
          </p>
        </div>
      </div>
      <Link href="/services/register" className="mp-btn-primary">
        Submit Verification
      </Link>
    </div>
  );
}

export function ProviderDashboardLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: (ctx: ProviderDashboardContextData) => React.ReactNode;
}) {
  const pathname = usePathname() || '/services/dashboard';
  const { user, loading: authLoading } = useAuth();

  const [profile, setProfile] = useState<ServiceProviderProfile | null>(null);
  const [verification, setVerification] = useState<ServiceProviderVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [notRegistered, setNotRegistered] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProvider = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    setNotRegistered(false);
    try {
      const myProfile = await servicesApi.getMyProfile();
      setProfile(myProfile);
      try {
        const myVerif = await servicesApi.getMyVerification();
        setVerification(myVerif);
      } catch {
        setVerification(null);
      }
    } catch (err) {
      if (err instanceof ServicesApiError && err.status === 404) {
        setNotRegistered(true);
        setProfile(null);
      } else {
        setError(
          err instanceof ServicesApiError
            ? err.message
            : 'Unable to load your EV provider dashboard.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadProvider();
    }
  }, [authLoading, loadProvider, user]);

  if (authLoading) {
    return (
      <div className="mp-wrap" style={{ paddingTop: 32 }}>
        <LoadingState label="Checking your EV Grid session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <ServicesAuthPrompt
        title="Sign in to open your EV Provider Dashboard"
        description="Manage your verified EV technician profile, workshop hours, service areas, and EV service packages."
        redirectPath={pathname}
      />
    );
  }

  if (loading) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-skeleton-box" style={{ height: 54, marginBottom: 18 }} />
          <div className="mp-skeleton-box" style={{ height: 110, marginBottom: 18 }} />
          <div className="mp-skeleton-box" style={{ height: 280 }} />
        </div>
      </div>
    );
  }

  if (notRegistered || !profile) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-state-card">
            <h2>No EV Service Provider Profile Yet</h2>
            <p>
              Apply as an EV mechanic, battery technician, motor specialist, charger installer, or
              diagnostic workshop to unlock the provider dashboard.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Link href="/services/register" className="mp-btn-primary">
                Apply as an EV Provider
              </Link>
              <Link href="/services" className="mp-btn-outline">
                Browse EV Services
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-state-card" role="alert">
            <h3>Dashboard failed to load</h3>
            <p>{error}</p>
            <button type="button" className="mp-btn-primary" onClick={() => void loadProvider()}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mp-page">
      <div className="mp-wrap">
        <div className="mp-section-head" style={{ marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: '1.65rem', color: '#0f172a' }}>{title}</h1>
            <p style={{ margin: 0 }}>{subtitle}</p>
          </div>
          {profile.verification_status === 'VERIFIED' ? (
            <Link href="/services/dashboard/listings" className="mp-btn-primary">
              + Create EV Service
            </Link>
          ) : null}
        </div>

        <nav className="svc-dash-tabs" aria-label="Provider dashboard sections">
          {DASHBOARD_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`svc-dash-tab${active ? ' is-active' : ''}`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        <ProviderStatusBanner profile={profile} verification={verification} />

        {children({ profile, verification, refresh: loadProvider })}
      </div>
    </div>
  );
}
