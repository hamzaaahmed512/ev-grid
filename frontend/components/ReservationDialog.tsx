'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { vehicleApi, bookingApi, type ApiStation, type ApiVehicle } from '@/lib/api';
import { ownerQueryClient } from '@/lib/query-client';
import { recommendationsApi } from '@/lib/api/recommendations';
import { connectorKey } from '@/lib/discovery';

const durations = [30, 60, 90, 120, 180];
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function quickTimes(start: string) {
  const date = new Date(start);
  if (!Number.isFinite(date.getTime())) return [];
  const day = start.slice(0, 10);
  const minute = Math.ceil((date.getHours() * 60 + date.getMinutes()) / 30) * 30;
  return Array.from({ length: 4 }, (_, index) => minute + index * 30)
    .filter(value => value < 24 * 60)
    .map(value => `${day}T${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`);
}

type Props = { station: ApiStation; isOpen: boolean; onClose: () => void; onSuccess: () => void };

export default function ReservationDialog({ station, isOpen, onClose, onSuccess }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [vehicles, setVehicles] = useState<ApiVehicle[]>([]);
  const [vehicle, setVehicle] = useState('');
  const [connector, setConnector] = useState('');
  const [start, setStart] = useState('');
  const [timeAnchor, setTimeAnchor] = useState('');
  const [duration, setDuration] = useState(60);
  const [suggestedDuration, setSuggestedDuration] = useState<number | null>(null);
  const [estimatingSlot, setEstimatingSlot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    setConnector('');
    setError('');
    setLoading(true);
    setSuggestedDuration(null);
    const time = new Date(Date.now() + 3600000);
    const initialStart = new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setStart(initialStart);
    setTimeAnchor(initialStart);
    setDuration(window.matchMedia('(max-width: 700px)').matches ? 30 : 60);
    vehicleApi
      .list()
      .then(rows => {
        if (alive) {
          setVehicles(rows);
          setVehicle(String(rows[0]?.id || ''));
        }
      })
      .catch(() => {
        if (alive) setError('Sign in and add a vehicle to reserve this charger.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      dialog.current?.close();
      previous?.focus();
    };
  }, [isOpen, station.id]);

  const chosen = useMemo(() => vehicles.find(v => String(v.id) === vehicle), [vehicles, vehicle]);
  const ports = useMemo(() => station.connectors || [], [station.connectors]);
  const selectedPort = useMemo(() => ports.find(p => String(p.id) === connector), [ports, connector]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    const maxPortPower = ports.reduce((max, p) => Math.max(max, Number(p.max_power_kw) || 0), 0);
    const chargerPower = Number(selectedPort?.max_power_kw) || maxPortPower || 50;
    const vehicleMaxKw = Number(chosen?.max_power_kw) || 11;
    const batteryKwh = Number(chosen?.battery_capacity_kwh ?? chosen?.battery_kwh);
    const kwhRequested = Number.isFinite(batteryKwh) && batteryKwh > 0
      ? Math.max(10, Math.min(80, Math.round(batteryKwh * 0.5)))
      : 24;

    setEstimatingSlot(true);
    recommendationsApi
      .slotDuration(
        {
          kwh_requested: kwhRequested,
          charger_power_kw: chargerPower,
          vehicle_max_kw: vehicleMaxKw,
          start_time: start ? new Date(start).toISOString() : undefined,
        },
        controller.signal
      )
      .then(res => {
        if (controller.signal.aborted) return;
        const slot = Number(res.suggested_slot_minutes);
        if (Number.isFinite(slot) && slot > 0) {
          setSuggestedDuration(slot);
          setDuration(slot);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSuggestedDuration(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setEstimatingSlot(false);
      });

    return () => controller.abort();
  }, [isOpen, station.id, connector, vehicle, start]);

  const durationOptions = useMemo(() => {
    const set = new Set(durations);
    if (suggestedDuration != null && suggestedDuration > 0) {
      set.add(suggestedDuration);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [suggestedDuration]);

  const durationIndex = durationOptions.indexOf(duration);
  const times = quickTimes(timeAnchor);
  const compatible = (type: string) => !chosen || connectorKey(type) === connectorKey(chosen.connector_type);
  if (!isOpen) return null;

  return (
    <dialog
      ref={dialog}
      className="platform-dialog platform-booking"
      aria-labelledby="reserve-title"
      onCancel={event => {
        if (busy) event.preventDefault();
        else onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div>
        <button
          className="btn btn-outline platform-dialog-close"
          type="button"
          aria-label="Close reservation"
          disabled={busy}
          onClick={onClose}
        >
          ×
        </button>
        <div className="eyebrow">PLAN YOUR CHARGE</div>
        <h2 id="reserve-title">Reserve a charging slot</h2>
        <p>
          {station.name} · {station.city}
        </p>
        {station.approximate_location && (
          <p className="small-note">The exact private address opens to your booked account within 24 hours of arrival.</p>
        )}
        {error && (
          <p className="partner-alert" role="alert">
            {error}
          </p>
        )}
        {loading ? (
          <p role="status">Loading your vehicles…</p>
        ) : vehicles.length ? (
          <form
            onSubmit={async e => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                await bookingApi.create({
                  vehicle_id: Number(vehicle),
                  connector_id: Number(connector),
                  start_time: new Date(start).toISOString(),
                  duration_minutes: duration,
                });
                // The cached booking list is now out of date.
                ownerQueryClient.removeQueries({ queryKey: ['driver-bookings'] });
                onSuccess();
                onClose();
              } catch (e) {
                const cause = e as { detail?: string; message?: string };
                setError(cause.detail || cause.message || 'This reservation could not be saved.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset disabled={busy}>
              <label>
                Vehicle
                <select
                  required
                  value={vehicle}
                  onChange={e => {
                    setVehicle(e.target.value);
                    setConnector('');
                  }}
                >
                  {vehicles.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.make} {v.model} · {v.connector_type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Charging port
                <select required value={connector} onChange={e => setConnector(e.target.value)}>
                  <option value="">Choose a compatible port</option>
                  {ports.map(c => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={!compatible(c.connector_type) || c.status !== 'AVAILABLE'}
                    >
                      {c.connector_type} · {c.max_power_kw} kW · PKR {c.price_per_kwh} / kWh
                      {!compatible(c.connector_type)
                        ? ' · incompatible'
                        : c.status !== 'AVAILABLE'
                        ? ' · unavailable'
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Start time · Your local time
                <input
                  type="datetime-local"
                  required
                  value={start}
                  onChange={e => {
                    setStart(e.target.value);
                    setTimeAnchor(e.target.value);
                  }}
                />
              </label>
              {times.length > 0 && (
                <div className="booking-quick-times" role="group" aria-label="Set start time">
                  {times.map(time => (
                    <button key={time} type="button" aria-pressed={start === time} onClick={() => setStart(time)}>
                      {clock.format(new Date(time))}
                    </button>
                  ))}
                </div>
              )}
              <label className="booking-duration-select">
                Duration {estimatingSlot ? '· Estimating…' : suggestedDuration ? `· Suggested: ${suggestedDuration} min` : ''}
                <select value={duration} onChange={e => setDuration(Number(e.target.value))}>
                  {durationOptions.map(v => (
                    <option value={v} key={v}>
                      {v} minutes{v === suggestedDuration ? ' (Suggested)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <div className="booking-duration-stepper" role="group" aria-label="Duration">
                <span>Duration{suggestedDuration === duration ? ' (Suggested)' : ''}</span>
                <button
                  type="button"
                  aria-label="Decrease duration"
                  disabled={durationIndex <= 0}
                  onClick={() => setDuration(durationOptions[durationIndex - 1])}
                >
                  −
                </button>
                <output aria-live="polite">{duration} min</output>
                <button
                  type="button"
                  aria-label="Increase duration"
                  disabled={durationIndex < 0 || durationIndex >= durationOptions.length - 1}
                  onClick={() => setDuration(durationOptions[durationIndex + 1])}
                >
                  +
                </button>
              </div>
              <p className="small-note">
                Availability is checked again when you confirm. This creates a reservation; payment is not collected
                here. Final charging cost depends on measured energy.
              </p>
              <button className="btn btn-primary" disabled={busy}>
                {busy ? 'Reserving…' : 'Confirm reservation'}
              </button>
            </fieldset>
          </form>
        ) : (
          <p>
            Add a vehicle in <Link href="/dashboard/vehicles">your garage</Link> before reserving.
          </p>
        )}
      </div>
    </dialog>
  );
}
