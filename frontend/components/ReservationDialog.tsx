'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ApiError, vehicleApi, bookingApi, type ApiStation, type ApiVehicle } from '@/lib/api';
import { ownerQueryClient } from '@/lib/query-client';
import { recommendationsApi } from '@/lib/api/recommendations';
import { connectorKey } from '@/lib/discovery';

const durations = [30, 60, 90, 120, 180];
const CONNECTORS = ['CCS2', 'TYPE2', 'CHADEMO', 'GB/T', 'CCS1', 'TYPE1', 'TESLA'];
const pkr = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
type Port = NonNullable<ApiStation['connectors']>[number];

/** Rough energy and cost for a slot: charging power limited by the car, capped at most of the battery. */
function estimate(port: Port | undefined, car: ApiVehicle | undefined, minutes: number) {
  const price = Number(port?.price_per_kwh);
  const portKw = Number(port?.max_power_kw);
  if (!port || !(price >= 0) || !(portKw > 0)) return null;
  const carKw = Number(car?.max_power_kw);
  const kw = carKw > 0 ? Math.min(portKw, carKw) : portKw;
  let kwh = kw * (minutes / 60) * 0.9;
  const battery = Number(car?.battery_capacity_kwh ?? car?.battery_kwh);
  if (battery > 0) kwh = Math.min(kwh, battery * 0.8);
  return { kwh: Math.max(1, Math.round(kwh)), cost: Math.round(kwh * price), price };
}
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
  const [signedOut, setSignedOut] = useState(false);
  const [newCar, setNewCar] = useState({ make: '', model: '', battery: '', connector: '' });
  const [savingCar, setSavingCar] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    setConnector('');
    setError('');
    setSignedOut(false);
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
          setVehicle(String((rows.find(v => v.is_primary) || rows[0])?.id || ''));
        }
      })
      .catch(e => {
        if (!alive) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setSignedOut(true);
        else setError('We couldn’t load your vehicles. Close this and try again.');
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
  const usable = ports.filter(p => compatible(p.connector_type) && p.status === 'AVAILABLE');
  // Pick the fastest port that fits the car, so most drivers never need to touch this field.
  useEffect(() => {
    if (!isOpen || loading) return;
    if (selectedPort && compatible(selectedPort.connector_type) && selectedPort.status === 'AVAILABLE') return;
    const best = [...usable].sort((a, b) => (Number(b.max_power_kw) || 0) - (Number(a.max_power_kw) || 0))[0];
    setConnector(best ? String(best.id) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, loading, vehicle, ports]);
  const quote = estimate(selectedPort, chosen, duration);
  const stationTypes = [...new Set(ports.map(p => p.connector_type))];
  const carTypes = [...stationTypes, ...CONNECTORS.filter(type => !stationTypes.some(t => connectorKey(t) === connectorKey(type)))];

  async function addCar(e: React.FormEvent) {
    e.preventDefault();
    const battery = Number(newCar.battery);
    if (!newCar.make.trim() || !newCar.model.trim() || !(battery > 0 && battery <= 250)) { setError('Enter the make, model and a battery size between 1 and 250 kWh.'); return; }
    setSavingCar(true); setError('');
    try {
      const created = await vehicleApi.create({ make: newCar.make.trim(), model: newCar.model.trim(), year: new Date().getFullYear(), battery_capacity_kwh: battery, connector_type: newCar.connector || carTypes[0] || 'CCS2', is_primary: true });
      setVehicles([created]); setVehicle(String(created.id));
    } catch (e) {
      setError(e instanceof ApiError ? `Your car couldn’t be saved. ${e.detail}` : 'Your car couldn’t be saved. Please try again.');
    } finally { setSavingCar(false); }
  }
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
        ) : signedOut ? (
          <div className="booking-signin">
            <p>Sign in to reserve this charger. We’ll bring you straight back here.</p>
            <Link className="btn btn-primary" href={`/login?reserve=${station.id}`}>Sign in to reserve</Link>
            <Link className="btn btn-outline" href={`/login?reserve=${station.id}&signup=1`}>Create a free account</Link>
          </div>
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
                  <option value="">{usable.length ? 'Choose a port' : 'No free port fits this car'}</option>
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
                {!usable.length ? <small className="booking-hint" data-tone="warn">None of the free ports here fit your {chosen?.connector_type} connector. Try another time or station.</small>
                  : usable.length > 1 ? <small className="booking-hint">We picked the fastest port that fits your car.</small> : null}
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
              {quote && <div className="booking-estimate" aria-live="polite">
                <span>Estimated cost</span>
                <strong>≈ PKR {pkr.format(quote.cost)}</strong>
                <small>About {quote.kwh} kWh at PKR {pkr.format(quote.price)}/kWh. You pay for the energy actually delivered, at the station.</small>
              </div>}
              <button className="btn btn-primary" disabled={busy || !connector}>
                {busy ? 'Reserving…' : 'Confirm reservation'}
              </button>
            </fieldset>
          </form>
        ) : (
          <form className="booking-add-car" onSubmit={addCar}>
            <p><strong>Add your car to continue.</strong> We use it to pick a port that fits and estimate the cost.</p>
            <fieldset disabled={savingCar}>
              <label>Make<input value={newCar.make} maxLength={60} placeholder="e.g. BYD" onChange={e => setNewCar({ ...newCar, make: e.target.value })} required /></label>
              <label>Model<input value={newCar.model} maxLength={60} placeholder="e.g. Atto 3" onChange={e => setNewCar({ ...newCar, model: e.target.value })} required /></label>
              <label>Battery (kWh)<input type="number" inputMode="decimal" min={1} max={250} step="0.1" value={newCar.battery} placeholder="e.g. 60" onChange={e => setNewCar({ ...newCar, battery: e.target.value })} required /></label>
              <label>Connector<select value={newCar.connector || carTypes[0] || ''} onChange={e => setNewCar({ ...newCar, connector: e.target.value })}>{carTypes.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
              <button className="btn btn-primary" disabled={savingCar}>{savingCar ? 'Saving…' : 'Save car and continue'}</button>
            </fieldset>
            <small>You can add more details later in <Link href="/dashboard/vehicles">My vehicles</Link>.</small>
          </form>
        )}
      </div>
    </dialog>
  );
}
