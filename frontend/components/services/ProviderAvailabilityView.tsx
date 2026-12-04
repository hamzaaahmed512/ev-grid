'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, MapPin, Plus, Trash2 } from 'lucide-react';
import {
  ServiceArea,
  ServiceProviderProfile,
  servicesApi,
  ServicesApiError,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

function AvailabilityManager({
  profile,
  onRefresh,
}: {
  profile: ServiceProviderProfile;
  onRefresh: () => Promise<void>;
}) {
  const [areas, setAreas] = useState<ServiceArea[]>(profile.areas || []);
  const [workshopHours, setWorkshopHours] = useState(
    profile.workshop_hours || 'Mon-Sat 09:00 - 18:00 PKT',
  );
  const [newCity, setNewCity] = useState(profile.city);
  const [newArea, setNewArea] = useState('');
  const [newRadius, setNewRadius] = useState('20');
  const [savingHours, setSavingHours] = useState(false);
  const [savingArea, setSavingArea] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAreas = useCallback(async () => {
    try {
      const list = await servicesApi.listMyAreas();
      setAreas(list);
    } catch {
      // Keep fallback areas from profile
    }
  }, []);

  useEffect(() => {
    void loadAreas();
  }, [loadAreas]);

  async function handleSaveHours(e: React.FormEvent) {
    e.preventDefault();
    setSavingHours(true);
    setError(null);
    setNotice(null);
    try {
      await servicesApi.updateMyProfile({ workshop_hours: workshopHours.trim() || null });
      await onRefresh();
      setNotice('Workshop operating hours saved.');
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to save workshop hours.');
    } finally {
      setSavingHours(false);
    }
  }

  async function handleAddArea(e: React.FormEvent) {
    e.preventDefault();
    if (!newCity.trim()) {
      setError('Enter a city for the EV service area.');
      return;
    }
    setSavingArea(true);
    setError(null);
    setNotice(null);
    try {
      await servicesApi.createArea({
        city: newCity.trim(),
        area: newArea.trim() || null,
        radius_km: Number(newRadius) || 15,
        is_primary: areas.length === 0,
      });
      setNewArea('');
      await loadAreas();
      setNotice('EV coverage area added.');
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to add coverage area.');
    } finally {
      setSavingArea(false);
    }
  }

  async function handleDeleteArea(areaId: number) {
    setError(null);
    try {
      await servicesApi.deleteArea(areaId);
      await loadAreas();
      setNotice('Coverage area removed.');
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to remove coverage area.');
    }
  }

  return (
    <div>
      {error ? (
        <div className="svc-status-alert is-rejected" role="alert">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        </div>
      ) : null}
      {notice ? (
        <div className="svc-status-alert is-verified" role="status">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <CheckCircle2 size={18} />
            <span>{notice}</span>
          </div>
        </div>
      ) : null}

      <div className="svc-profile-layout">
        <section className="svc-panel">
          <h2>Workshop Operating Hours (PKT)</h2>
          <form onSubmit={handleSaveHours} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              aria-label="Workshop hours"
              className="mp-input"
              style={{ flex: '1 1 280px' }}
              value={workshopHours}
              onChange={(e) => setWorkshopHours(e.target.value)}
              placeholder="Mon-Sat 09:00 - 18:00 PKT"
            />
            <button type="submit" className="mp-btn-primary" disabled={savingHours}>
              {savingHours ? 'Saving...' : 'Save Hours'}
            </button>
          </form>

          <div
            style={{
              marginTop: 18,
              padding: 14,
              borderRadius: 12,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '0.88rem',
              color: '#475569',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
              <Clock size={15} />
              <span>Day-by-day Booking Slot Calendar (Milestone 6)</span>
            </div>
            Per-day slot intervals, blocked holiday dates, and time-off management connect to the
            appointment reservation engine in Milestone 6.
          </div>
        </section>

        <section className="svc-panel">
          <h2>EV Dispatch &amp; Service Areas ({areas.length})</h2>
          <form onSubmit={handleAddArea} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
            <input
              aria-label="Coverage city"
              className="mp-input"
              placeholder="City (e.g. Lahore)"
              value={newCity}
              onChange={(e) => setNewCity(e.target.value)}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
              <input
                aria-label="Coverage area"
                className="mp-input"
                placeholder="Area (e.g. DHA Phase 6)"
                value={newArea}
                onChange={(e) => setNewArea(e.target.value)}
              />
              <input
                aria-label="Radius in kilometers"
                className="mp-input"
                type="number"
                min={1}
                max={250}
                value={newRadius}
                onChange={(e) => setNewRadius(e.target.value)}
              />
            </div>
            <button type="submit" className="mp-btn-outline" disabled={savingArea}>
              <Plus size={15} />
              <span>{savingArea ? 'Adding...' : 'Add EV Service Area'}</span>
            </button>
          </form>

          {areas.length === 0 ? (
            <p style={{ margin: 0, color: '#64748b', fontSize: '0.88rem' }}>
              No custom service coverage zones added yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {areas.map((item) => (
                <div key={item.id} className="mp-seller-item" style={{ padding: '10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <MapPin size={15} color="#047857" />
                    <span>
                      <strong>{item.area ? `${item.area}, ${item.city}` : item.city}</strong> •{' '}
                      {item.radius_km} km
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mp-btn-ghost"
                    aria-label="Delete service area"
                    onClick={() => void handleDeleteArea(item.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function ProviderAvailabilityView() {
  return (
    <ProviderDashboardLayout
      title="Workshop Hours & Service Coverage"
      subtitle="Manage your operating schedule and cities/areas served for on-site EV dispatch."
    >
      {({ profile, refresh }) => <AvailabilityManager profile={profile} onRefresh={refresh} />}
    </ProviderDashboardLayout>
  );
}
