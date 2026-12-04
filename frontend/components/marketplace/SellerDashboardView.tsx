'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  LayoutDashboard,
  MessageSquare,
  PlusCircle,
  Save,
  UserCheck,
} from 'lucide-react';
import { ErrorNotice, LoadingState, PageHeading } from '@/components/Interface';
import { MarketplaceAuthPrompt } from './MarketplaceShell';
import {
  marketplaceApi,
  MarketplaceApiError,
  type MarketplaceInquiry,
  type MarketplaceListing,
  type MarketplaceProfile,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';

export default function SellerDashboardView() {
  const { user, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [inquiries, setInquiries] = useState<MarketplaceInquiry[]>([]);

  const [displayName, setDisplayName] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const loadSellerHub = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [profileRes, myListings, myInquiries] = await Promise.all([
        marketplaceApi.getMyProfile().catch(err => {
          if (err instanceof MarketplaceApiError && err.status === 404) return null;
          throw err;
        }),
        marketplaceApi.getMyListings(undefined, false),
        marketplaceApi.listInquiries({ box: 'received' }),
      ]);
      setProfile(profileRes);
      setDisplayName(profileRes?.display_name || user.name || '');
      setCity(profileRes?.city || user.city || '');
      setBio(profileRes?.bio || '');
      setListings(myListings);
      setInquiries(myInquiries);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load your seller dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadSellerHub();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadSellerHub]);

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMsg('');
    if (displayName.trim().length < 2) {
      setProfileMsg('Display name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      const saved = await marketplaceApi.upsertMyProfile({
        display_name: displayName.trim(),
        city: city.trim() || null,
        bio: bio.trim() || null,
      });
      setProfile(saved);
      setProfileMsg('Seller profile saved.');
    } catch (err) {
      setProfileMsg(
        err instanceof MarketplaceApiError ? err.message : 'Could not save profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  }

  if (authLoading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading seller dashboard" />
      </section>
    );
  }

  if (!user) {
    return (
      <MarketplaceAuthPrompt
        title="Sign in to access Seller Hub"
        description="Manage your EV & parts listings, view buyer inquiries, and update your seller profile."
        nextPath="/marketplace/seller"
      />
    );
  }

  if (loading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading seller dashboard" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="mp-wrap mp-page">
        <ErrorNotice message={error} retry={loadSellerHub} />
      </section>
    );
  }

  const activeCount = listings.filter(l => l.status === 'ACTIVE').length;
  const draftCount = listings.filter(l => l.status === 'DRAFT').length;
  const soldCount = listings.filter(l => l.status === 'SOLD').length;
  const openInquiriesCount = inquiries.filter(i => i.status === 'NEW' || i.status === 'READ').length;

  return (
    <section className="mp-wrap mp-page">
      <PageHeading
        eyebrow="Seller Hub"
        title="Manage your marketplace presence"
        description="Track active listings, respond to buyer inquiries, and keep your seller profile up to date."
        action={
          <Link href="/marketplace/sell" className="btn btn-primary">
            <PlusCircle size={16} aria-hidden="true" /> Create new listing
          </Link>
        }
      />

      <div className="mp-stats-grid">
        <div className="mp-stat-card">
          <span>Active listings</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="mp-stat-card">
          <span>Drafts</span>
          <strong>{draftCount}</strong>
        </div>
        <div className="mp-stat-card">
          <span>Marked sold</span>
          <strong>{soldCount}</strong>
        </div>
        <div className="mp-stat-card">
          <span>Open inquiries</span>
          <strong>{openInquiriesCount}</strong>
        </div>
      </div>

      <div className="mp-form-layout">
        <div style={{ display: 'grid', gap: 20 }}>
          <section className="partner-panel">
            <div className="mp-section-head" style={{ marginBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: '1.2rem' }}>Quick management</h2>
                <p>Jump straight to your listings or buyer messages.</p>
              </div>
            </div>
            <div className="inline-actions">
              <Link href="/marketplace/seller/listings" className="btn btn-outline">
                <LayoutDashboard size={16} aria-hidden="true" />
                Manage listings ({listings.length})
              </Link>
              <Link href="/marketplace/seller/inquiries" className="btn btn-outline">
                <MessageSquare size={16} aria-hidden="true" />
                Seller inquiries ({inquiries.length})
              </Link>
              <Link href="/marketplace/sell" className="btn btn-primary">
                <PlusCircle size={16} aria-hidden="true" />
                New listing
              </Link>
            </div>
          </section>

          <section className="partner-panel">
            <div className="mp-section-head" style={{ marginBottom: 14 }}>
              <div>
                <h2 style={{ fontSize: '1.2rem' }}>Recent buyer inquiries</h2>
                <p>Latest messages received on your listings.</p>
              </div>
              <Link href="/marketplace/seller/inquiries" className="link-button">
                Open inbox <ArrowRight size={14} />
              </Link>
            </div>

            {inquiries.length === 0 ? (
              <p className="small-note" style={{ margin: 0 }}>
                No buyer inquiries received yet. Active listings with clear photos receive faster responses.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {inquiries.slice(0, 4).map(inq => (
                  <div
                    key={inq.id}
                    style={{
                      padding: 14,
                      border: '1px solid var(--line)',
                      borderRadius: 12,
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <strong style={{ fontSize: 14 }}>
                        {inq.listing_title || `Listing #${inq.listing_id}`}
                      </strong>
                      <span className="badge gray">{inq.status}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{inq.message}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="partner-panel">
          <h2 style={{ fontSize: '1.15rem', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={18} aria-hidden="true" /> Seller profile
          </h2>
          <p className="small-note" style={{ marginTop: 0 }}>
            {profile
              ? 'Public details displayed alongside your listings.'
              : 'Create your seller profile to publish listings.'}
          </p>

          <form onSubmit={handleProfileSave} style={{ display: 'grid', gap: 12 }}>
            <div className="mp-field">
              <label htmlFor="hub-display-name">Display name *</label>
              <input
                id="hub-display-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
              />
            </div>

            <div className="mp-field">
              <label htmlFor="hub-city">City</label>
              <input
                id="hub-city"
                type="text"
                maxLength={100}
                value={city}
                onChange={e => setCity(e.target.value)}
              />
            </div>

            <div className="mp-field">
              <label htmlFor="hub-bio">Bio</label>
              <textarea
                id="hub-bio"
                rows={3}
                maxLength={2000}
                value={bio}
                onChange={e => setBio(e.target.value)}
                placeholder="Tell buyers about your EVs, parts stock, or inspection hours."
              />
            </div>

            {profileMsg && (
              <p role="status" className="small-note" style={{ margin: 0, fontWeight: 700, color: 'var(--green)' }}>
                {profileMsg}
              </p>
            )}

            <button type="submit" className="btn btn-primary full" disabled={savingProfile}>
              <Save size={15} aria-hidden="true" />
              {savingProfile ? 'Saving profile…' : 'Save seller profile'}
            </button>
          </form>
        </section>
      </div>
    </section>
  );
}
