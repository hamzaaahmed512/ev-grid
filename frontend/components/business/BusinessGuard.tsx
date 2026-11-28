'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ShieldAlert, ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';

interface BusinessGuardProps {
  children: React.ReactNode;
}

export default function BusinessGuard({ children }: BusinessGuardProps) {
  const { user, loading: authLoading, roles, rolesLoading } = useAuth();
  const router = useRouter();

  const [roleChecking, setRoleChecking] = useState<boolean>(true);
  const [accessDenied, setAccessDenied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    async function checkRole() {
      if (authLoading || rolesLoading) return;
      if (!user) { router.push('/login'); return; }
      if (!active) return;
      setAccessDenied(!roles.includes('station_operator'));
      setRoleChecking(false);
    }

    checkRole();

    return () => {
      active = false;
    };
  }, [user, authLoading, roles, rolesLoading, router]);

  if (authLoading || roleChecking) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Loader2 size={36} className="animate-spin text-green-700" style={{ color: 'var(--green)' }} />
        <p style={{ color: 'var(--muted)', fontSize: 14 }}>Verifying business permissions…</p>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: '#fee2e2', color: '#dc2626', display: 'grid', placeItems: 'center', marginBottom: 20 }}>
          <ShieldAlert size={32} />
        </div>
        <div className="eyebrow" style={{ color: '#dc2626' }}>Access Restricted</div>
        <h1 style={{ fontSize: 28, marginBottom: 12 }}>Business Owner Access Required</h1>
        <p style={{ color: 'var(--muted)', maxWidth: 480, lineHeight: 1.6, marginBottom: 24 }}>
          This portal is reserved for registered EV station operators and business owners. Your account currently holds the <strong>{roles.join(', ') || 'driver'}</strong> role.
        </p>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link href="/" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ArrowLeft size={16} /> Return to Driver Portal
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
