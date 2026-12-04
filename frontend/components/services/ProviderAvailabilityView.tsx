'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarOff, CheckCircle2, Clock, MapPin, Plus, Trash2 } from 'lucide-react';
import {
  AvailabilityRuleInput,
  formatKarachiDateTime,
  ServiceArea,
  ServiceProviderProfile,
  servicesApi,
  ServicesApiError,
  TimeOffBlock,
  todayKarachiDateString,
  WEEKDAY_NAMES_PKT,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

function AvailabilityManager({
  profile,
  onRefresh,
}: {
  profile: ServiceProviderProfile;
  onRefresh: () => Promise<void>;
}) {
  const [rules, setRules] = useState<AvailabilityRuleInput[]>(() =>
    WEEKDAY_NAMES_PKT.map((_, idx) => ({
      day_of_week: idx,
      is_working: idx < 6,
      start_time: '09:00',
      end_time: '18:00',
      slot_duration_minutes: 60,
      buffer_minutes: 0,
    })),
  );
  const [timeOff, setTimeOff] = useState<TimeOffBlock[]>([]);
  const [areas, setAreas] = useState<ServiceArea[]>(profile.areas || []);

  // Time-off form
  const [offDate, setOffDate] = useState(todayKarachiDateString);
  const [offStartTime, setOffStartTime] = useState('09:00');
  const [offEndTime, setOffEndTime] = useState('18:00');
  const [offReason, setOffReason] = useState('');
  const [allDayOff, setAllDayOff] = useState(true);

  // Service area form
  const [newCity, setNewCity] = useState(profile.city);
  const [newArea, setNewArea] = useState('');
  const [newRadius, setNewRadius] = useState('20');

  const [savingRules, setSavingRules] = useState(false);
  const [savingOff, setSavingOff] = useState(false);
  const [savingArea, setSavingArea] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAvailability = useCallback(async () => {
    try {
      const [avail, areaRows] = await Promise.all([
        servicesApi.getMyAvailability(),
        servicesApi.listMyAreas().catch(() => profile.areas || []),
      ]);
      setRules(
        avail.rules.map((r) => ({
          day_of_week: r.day_of_week,
          is_working: r.is_working,
          start_time: r.start_time,
          end_time: r.end_time,
          slot_duration_minutes: r.slot_duration_minutes,
          buffer_minutes: r.buffer_minutes,
        })),
      );
      setTimeOff(avail.time_off);
      setAreas(areaRows);
    } catch {
      // Fallback gracefully
    }
  }, [profile.areas]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  function updateRule(day: number, patch: Partial<AvailabilityRuleInput>) {
    setRules((prev) =>
      prev.map((r) => (r.day_of_week === day ? { ...r, ...patch } : r)),
    );
  }

  async function handleSaveRules(e: React.FormEvent) {
    e.preventDefault();
    setSavingRules(true);
    setError(null);
    setNotice(null);
    try {
      await servicesApi.updateMyAvailabilityRules(rules);
      await onRefresh();
      await loadAvailability();
      setNotice('Working days, Pakistan-time hours, and slot intervals saved.');
    } catch (err) {
      setError(
        err instanceof ServicesApiError
          ? err.message
          : 'Unable to update working hours.',
      );
    } finally {
      setSavingRules(false);
    }
  }

  async function handleAddTimeOff(e: React.FormEvent) {
    e.preventDefault();
    setSavingOff(true);
    setError(null);
    setNotice(null);
    try {
      const startIso = `${offDate}T${allDayOff ? '00:00' : offStartTime}:00+05:00`;
      const endIso = `${offDate}T${allDayOff ? '23:59' : offEndTime}:00+05:00`;
      await servicesApi.addMyTimeOff({
        start_at: new Date(startIso).toISOString(),
        end_at: new Date(endIso).toISOString(),
        reason: offReason.trim() || null,
        is_all_day: allDayOff,
      });
      setOffReason('');
      await loadAvailability();
      setNotice('Unavailable date / time off block added.');
    } catch (err) {
      setError(
        err instanceof ServicesApiError ? err.message : 'Unable to add time off block.',
      );
    } finally {
      setSavingOff(false);
    }
  }

  async function handleDeleteTimeOff(id: number) {
    setError(null);
    try {
      await servicesApi.deleteMyTimeOff(id);
      await loadAvailability();
      setNotice('Time-off block removed.');
    } catch (err) {
      setError(
        err instanceof ServicesApiError ? err.message : 'Unable to delete time off.',
      );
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
      await loadAvailability();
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
      await loadAvailability();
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

      <section className="svc-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Clock size={18} color="#047857" />
          <h2 style={{ margin: 0 }}>Weekly Working Days &amp; Hours (Pakistan Standard Time)</h2>
        </div>
        <form onSubmit={handleSaveRules}>
          <div style={{ display: 'grid', gap: 10 }}>
            {rules.map((rule) => (
              <div
                key={rule.day_of_week}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: rule.is_working ? '#ffffff' : '#f8fafc',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 130, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={rule.is_working}
                    onChange={(e) =>
                      updateRule(rule.day_of_week, { is_working: e.target.checked })
                    }
                  />
                  <span>{WEEKDAY_NAMES_PKT[rule.day_of_week]}</span>
                </label>

                <input
                  aria-label={`${WEEKDAY_NAMES_PKT[rule.day_of_week]} start time`}
                  className="mp-input"
                  type="time"
                  style={{ width: 125 }}
                  disabled={!rule.is_working}
                  value={rule.start_time}
                  onChange={(e) =>
                    updateRule(rule.day_of_week, { start_time: e.target.value })
                  }
                />
                <span>to</span>
                <input
                  aria-label={`${WEEKDAY_NAMES_PKT[rule.day_of_week]} end time`}
                  className="mp-input"
                  type="time"
                  style={{ width: 125 }}
                  disabled={!rule.is_working}
                  value={rule.end_time}
                  onChange={(e) =>
                    updateRule(rule.day_of_week, { end_time: e.target.value })
                  }
                />

                <select
                  aria-label={`${WEEKDAY_NAMES_PKT[rule.day_of_week]} slot duration`}
                  className="mp-select"
                  style={{ width: 145 }}
                  disabled={!rule.is_working}
                  value={rule.slot_duration_minutes}
                  onChange={(e) =>
                    updateRule(rule.day_of_week, {
                      slot_duration_minutes: Number(e.target.value),
                    })
                  }
                >
                  <option value={30}>30 min slots</option>
                  <option value={60}>60 min slots</option>
                  <option value={90}>90 min slots</option>
                  <option value={120}>120 min slots</option>
                </select>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="mp-btn-primary" disabled={savingRules}>
              {savingRules ? 'Saving schedule...' : 'Save Weekly Schedule'}
            </button>
          </div>
        </form>
      </section>

      <div className="svc-profile-layout">
        <section className="svc-panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <CalendarOff size={18} color="#b45309" />
            <h2 style={{ margin: 0 }}>Unavailable Dates &amp; Time Off ({timeOff.length})</h2>
          </div>

          <form onSubmit={handleAddTimeOff} style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'center' }}>
              <input
                aria-label="Time off date"
                className="mp-input"
                type="date"
                min={todayKarachiDateString()}
                value={offDate}
                onChange={(e) => setOffDate(e.target.value)}
                required
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.86rem' }}>
                <input
                  type="checkbox"
                  checked={allDayOff}
                  onChange={(e) => setAllDayOff(e.target.checked)}
                />
                <span>All day</span>
              </label>
            </div>
            {!allDayOff ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input
                  aria-label="Time off start"
                  className="mp-input"
                  type="time"
                  value={offStartTime}
                  onChange={(e) => setOffStartTime(e.target.value)}
                />
                <input
                  aria-label="Time off end"
                  className="mp-input"
                  type="time"
                  value={offEndTime}
                  onChange={(e) => setOffEndTime(e.target.value)}
                />
              </div>
            ) : null}
            <input
              aria-label="Reason"
              className="mp-input"
              value={offReason}
              onChange={(e) => setOffReason(e.target.value)}
              placeholder="Holiday, workshop maintenance, or personal time off"
            />
            <button type="submit" className="mp-btn-outline" disabled={savingOff}>
              <Plus size={15} />
              <span>{savingOff ? 'Blocking...' : 'Block Unavailable Date / Time'}</span>
            </button>
          </form>

          {timeOff.length === 0 ? (
            <p style={{ margin: 0, color: '#64748b', fontSize: '0.88rem' }}>
              No upcoming time-off blocks scheduled.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {timeOff.map((b) => (
                <div key={b.id} className="mp-seller-item" style={{ padding: '10px 12px' }}>
                  <div>
                    <strong style={{ fontSize: '0.86rem' }}>
                      {b.start_pkt || formatKarachiDateTime(b.start_at)} –{' '}
                      {b.end_pkt || formatKarachiDateTime(b.end_at)}
                    </strong>
                    {b.reason ? (
                      <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{b.reason}</div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="mp-btn-ghost"
                    aria-label="Remove time off"
                    onClick={() => void handleDeleteTimeOff(b.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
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
      title="Working Hours, Time Off & Coverage"
      subtitle="Manage your working days, Pakistan-time slot availability, unavailable dates, and dispatch areas."
    >
      {({ profile, refresh }) => <AvailabilityManager profile={profile} onRefresh={refresh} />}
    </ProviderDashboardLayout>
  );
}
