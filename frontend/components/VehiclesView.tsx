'use client';

import { useState, useEffect, useRef, type FormEvent } from 'react';
import Link from 'next/link';
import { BatteryCharging, Car, Check, Edit3, Gauge, MapPin, Plus, Route, Star, Trash2, X, Zap } from 'lucide-react';
import {
  vehicleApi,
  setPrimaryVehicle,
  type ApiVehicle,
  type VehicleCreateInput,
  type VehicleUpdateInput,
  ApiError,
} from '../lib/api';
import { useAuth } from '../lib/auth-context';
import { ErrorNotice, LoadingState } from './Interface';
import styles from './VehiclesView.module.css';

export const CONNECTOR_OPTIONS = [
  { value: 'CCS2', label: 'CCS2 (Combined Charging System 2)' },
  { value: 'CCS1', label: 'CCS1 (Combined Charging System 1)' },
  { value: 'TYPE2', label: 'Type 2 (Mennekes)' },
  { value: 'TYPE1', label: 'Type 1 (J1772)' },
  { value: 'CHADEMO', label: 'CHAdeMO' },
  { value: 'GB/T', label: 'GB/T (China Standard)' },
  { value: 'TESLA', label: 'Tesla (NACS / Proprietary)' },
];

interface VehiclesViewProps {
  notify: (msg: string) => void;
  onNavigateToAuth?: () => void;
}

export default function VehiclesView({ notify, onNavigateToAuth }: VehiclesViewProps) {
  const { user, loading: authLoading } = useAuth();

  const [vehicles, setVehicles] = useState<ApiVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<ApiVehicle | null>(null);
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState<number>(2024);
  const [batteryCapacity, setBatteryCapacity] = useState<string>('75.0');
  const [connectorType, setConnectorType] = useState('CCS2');
  const [maxPower, setMaxPower] = useState<string>('50.0');
  const [nickname, setNickname] = useState('');
  const [rangeKm, setRangeKm] = useState<string>('');
  const [color, setColor] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);

  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete State
  const [deleteConfirmVehicle, setDeleteConfirmVehicle] = useState<ApiVehicle | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Action loading for setting primary
  const [settingPrimaryId, setSettingPrimaryId] = useState<number | null>(null);

  const fetchVehicles = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await vehicleApi.list();
      setVehicles(data);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Please sign in to view and manage your vehicles.');
        } else {
          setError(err.detail || 'Failed to load vehicles from server.');
        }
      } else {
        setError('Network error: Unable to reach the API server.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      if (user) {
        fetchVehicles();
      } else {
        setVehicles([]);
        setLoading(false);
      }
    }
  }, [authLoading, user]);

  const openAddModal = () => {
    setEditingVehicle(null);
    setMake('');
    setModel('');
    setYear(new Date().getFullYear());
    setBatteryCapacity('60.0');
    setConnectorType('CCS2');
    setMaxPower('50.0');
    setNickname('');
    setRangeKm('');
    setColor('');
    setLicensePlate('');
    setIsPrimary(vehicles.length === 0);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (vehicle: ApiVehicle) => {
    setEditingVehicle(vehicle);
    setMake(vehicle.make);
    setModel(vehicle.model);
    setYear(vehicle.year);
    setBatteryCapacity(String(vehicle.battery_capacity_kwh));
    setConnectorType(vehicle.connector_type);
    setMaxPower(vehicle.max_power_kw ? String(vehicle.max_power_kw) : '50.0');
    setNickname(vehicle.nickname || '');
    setRangeKm(vehicle.range_km ? String(vehicle.range_km) : '');
    setColor(vehicle.color || '');
    setLicensePlate(vehicle.license_plate || '');
    setIsPrimary(Boolean(vehicle.is_primary));
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (formSubmitting) return;
    setModalOpen(false);
    setEditingVehicle(null);
    setFormError(null);
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedMake = make.trim();
    const trimmedModel = model.trim();
    const parsedCapacity = parseFloat(batteryCapacity);
    const parsedMaxPower = maxPower.trim() ? parseFloat(maxPower) : undefined;
    const parsedRange = rangeKm.trim() ? parseInt(rangeKm, 10) : undefined;

    if (!trimmedMake) {
      setFormError('Vehicle make is required.');
      return;
    }
    if (!trimmedModel) {
      setFormError('Vehicle model is required.');
      return;
    }
    if (year < 1990 || year > 2030) {
      setFormError('Year must be between 1990 and 2030.');
      return;
    }
    if (isNaN(parsedCapacity) || parsedCapacity <= 0) {
      setFormError('Battery capacity must be greater than 0 kWh.');
      return;
    }
    if (parsedMaxPower !== undefined && (isNaN(parsedMaxPower) || parsedMaxPower <= 0)) {
      setFormError('Max power must be greater than 0 kW.');
      return;
    }
    if (parsedRange !== undefined && (isNaN(parsedRange) || parsedRange <= 0)) {
      setFormError('Driving range must be greater than 0 km.');
      return;
    }

    setFormSubmitting(true);
    try {
      if (editingVehicle) {
        const updatePayload: VehicleUpdateInput = {
          make: trimmedMake,
          model: trimmedModel,
          year,
          battery_capacity_kwh: parsedCapacity,
          connector_type: connectorType,
          max_power_kw: parsedMaxPower ?? 50.0,
          nickname: nickname.trim() || null,
          range_km: parsedRange ?? null,
          color: color.trim() || null,
          license_plate: licensePlate.trim() || null,
          is_primary: isPrimary,
        };

        const updated = await vehicleApi.update(editingVehicle.id, updatePayload);
        setVehicles((prev) =>
          prev.map((v) => {
            if (v.id === editingVehicle.id) return updated;
            if (updated.is_primary) return { ...v, is_primary: false };
            return v;
          })
        );
        notify(`${updated.make} ${updated.model} updated successfully`);
      } else {
        const createPayload: VehicleCreateInput = {
          make: trimmedMake,
          model: trimmedModel,
          year,
          battery_capacity_kwh: parsedCapacity,
          connector_type: connectorType,
          max_power_kw: parsedMaxPower ?? 50.0,
          nickname: nickname.trim() || null,
          range_km: parsedRange ?? null,
          color: color.trim() || null,
          license_plate: licensePlate.trim() || null,
          is_primary: isPrimary,
        };

        const created = await vehicleApi.create(createPayload);
        setVehicles((prev) => {
          if (created.is_primary) {
            return [created, ...prev.map((v) => ({ ...v, is_primary: false }))];
          }
          return [created, ...prev];
        });
        notify(`${created.make} ${created.model} added to your garage!`);
      }
      closeModal();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setFormError(err.detail || 'Failed to save vehicle.');
      } else {
        setFormError('An unexpected network error occurred.');
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSetPrimary = async (vehicleId: number) => {
    setSettingPrimaryId(vehicleId);
    try {
      const updated = await setPrimaryVehicle(vehicleId);
      setVehicles((prev) =>
        prev.map((v) => ({
          ...v,
          is_primary: v.id === vehicleId,
        }))
      );
      notify(`${updated.make} ${updated.model} is now your primary vehicle!`);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        notify(`Error: ${err.detail}`);
      } else {
        notify('Failed to set primary vehicle.');
      }
    } finally {
      setSettingPrimaryId(null);
    }
  };

  const handleDeleteVehicle = async () => {
    if (!deleteConfirmVehicle) return;
    setDeleting(true);
    try {
      await vehicleApi.delete(deleteConfirmVehicle.id);
      const remaining = vehicles.filter((v) => v.id !== deleteConfirmVehicle.id);
      // Backend automatically sets remaining vehicle to primary if deleted vehicle was primary
      if (deleteConfirmVehicle.is_primary && remaining.length > 0) {
        remaining[0].is_primary = true;
      }
      setVehicles(remaining);
      notify(`${deleteConfirmVehicle.make} ${deleteConfirmVehicle.model} removed`);
      setDeleteConfirmVehicle(null);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        notify(`Error: ${err.detail}`);
      } else {
        notify('Failed to delete vehicle.');
      }
    } finally {
      setDeleting(false);
    }
  };

  // Fleet stats calculation
  const primaryVehicle = vehicles.find((v) => v.is_primary) || (vehicles.length > 0 ? vehicles[0] : null);
  const otherVehicles = vehicles.filter((v) => v !== primaryVehicle);

  const dialogRoot=useRef<HTMLDivElement>(null);
  const modalState=useRef({busy:false,remove:false});modalState.current={busy:formSubmitting||deleting,remove:!!deleteConfirmVehicle};
  useEffect(()=>{
    if(!modalOpen&&!deleteConfirmVehicle)return;
    const root=dialogRoot.current,dialog=root?.querySelector<HTMLElement>('[role="dialog"],[role="alertdialog"]');if(!dialog)return;
    const previous=document.activeElement as HTMLElement|null,overflow=document.body.style.overflow;document.body.style.overflow='hidden';
    const siblings=Array.from(root!.children).filter(item=>!item.classList.contains('modal-backdrop')) as HTMLElement[];const oldInert=siblings.map(item=>item.inert);siblings.forEach(item=>{item.inert=true;});
    const items=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')).filter(item=>item.getClientRects().length>0);
    const frame=requestAnimationFrame(()=>items()[0]?.focus());
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!modalState.current.busy){event.preventDefault();if(modalState.current.remove)setDeleteConfirmVehicle(null);else closeModal();}if(event.key==='Tab'){const nodes=items(),first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){event.preventDefault();first?.focus();}}};
    document.addEventListener('keydown',key);return()=>{cancelAnimationFrame(frame);document.removeEventListener('keydown',key);document.body.style.overflow=overflow;siblings.forEach((item,index)=>{item.inert=oldInert[index];});previous?.focus();};
  },[modalOpen,!!deleteConfirmVehicle]);

  return (
    <div className={styles.page} ref={dialogRoot}>
      <header className={styles.header}>
        <div>
          <h1>My vehicles</h1>
          <p>{vehicles.length
            ? `${vehicles.length} ${vehicles.length === 1 ? 'vehicle' : 'vehicles'} · we use your primary car to match compatible chargers`
            : 'Add your car so we can show chargers that fit it.'}</p>
        </div>
        {vehicles.length > 0 && <button type="button" className={styles.primaryButton} onClick={openAddModal} disabled={!user}>
          <Plus size={18} aria-hidden="true" />Add vehicle
        </button>}
      </header>

      {error && <ErrorNotice message={error} retry={user ? fetchVehicles : onNavigateToAuth ?? fetchVehicles} />}

      {loading ? <LoadingState label="Loading your vehicles…" />
        : !vehicles.length ? !error && (
          <section className={styles.empty}>
            <span className={styles.emptyIcon}><Car size={32} aria-hidden="true" /></span>
            <h2>Add your first vehicle</h2>
            <p>Tell us about your EV and we&apos;ll highlight chargers with the right plug, estimate charging times and speed up booking.</p>
            <button type="button" className={styles.primaryButton} onClick={openAddModal} disabled={!user}>
              <Plus size={18} aria-hidden="true" />Add vehicle
            </button>
          </section>
        ) : <>
          {primaryVehicle && <PrimaryVehicle vehicle={primaryVehicle} onEdit={() => openEditModal(primaryVehicle)} />}

          <section className={styles.garage} aria-labelledby="garage-title">
            <h2 id="garage-title" className={styles.sectionTitle}>
              {otherVehicles.length ? 'Other vehicles' : 'Your garage'}
            </h2>
            <ul className={styles.grid}>
              {otherVehicles.map((v) => (
                <li key={v.id} className={styles.card}>
                  <div className={styles.cardTop}>
                    <span className={styles.carIcon} aria-hidden="true"><Car size={22} /></span>
                    <div className={styles.cardTitle}>
                      <h3>{v.make} {v.model}</h3>
                      <p>{[v.nickname && `“${v.nickname}”`, v.year, v.color].filter(Boolean).join(' · ')}</p>
                    </div>
                    {v.license_plate && <span className={styles.plate}>{v.license_plate}</span>}
                  </div>
                  <dl className={styles.miniSpecs}>
                    <div><dt>Battery</dt><dd>{Number(v.battery_capacity_kwh)} kWh</dd></div>
                    <div><dt>Range</dt><dd>{v.range_km ? `${v.range_km} km` : '—'}</dd></div>
                    <div><dt>Max charge</dt><dd>{v.max_power_kw ? `${Number(v.max_power_kw)} kW` : '—'}</dd></div>
                    <div><dt>Plug</dt><dd>{connectorLabel(v.connector_type)}</dd></div>
                  </dl>
                  <div className={styles.cardActions}>
                    <button type="button" className={styles.setPrimary} onClick={() => handleSetPrimary(v.id)} disabled={settingPrimaryId === v.id}>
                      <Star size={15} aria-hidden="true" />{settingPrimaryId === v.id ? 'Updating…' : 'Make primary'}
                    </button>
                    <button type="button" className={styles.iconButton} onClick={() => openEditModal(v)} aria-label={`Edit ${v.make} ${v.model}`} title="Edit">
                      <Edit3 size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className={`${styles.iconButton} ${styles.danger}`} onClick={() => setDeleteConfirmVehicle(v)} aria-label={`Remove ${v.make} ${v.model}`} title="Remove">
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
              <li>
                <button type="button" className={styles.addCard} onClick={openAddModal} disabled={!user}>
                  <span aria-hidden="true"><Plus size={22} /></span>
                  <strong>Add another vehicle</strong>
                  <small>Switch between cars when you book</small>
                </button>
              </li>
            </ul>
            {primaryVehicle && <p className={styles.removePrimary}>
              Want to remove {primaryVehicle.make} {primaryVehicle.model}?{' '}
              <button type="button" onClick={() => setDeleteConfirmVehicle(primaryVehicle)}>Remove vehicle</button>
            </p>}
          </section>
        </>}

      {modalOpen && (
        <div className={styles.backdrop} onClick={(e) => { if (e.target === e.currentTarget && !formSubmitting) closeModal(); }}>
          <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="vehicle-form-title">
            <header className={styles.dialogHeader}>
              <div>
                <h2 id="vehicle-form-title">{editingVehicle ? 'Edit vehicle' : 'Add a vehicle'}</h2>
                <p>{editingVehicle ? `${editingVehicle.make} ${editingVehicle.model}` : 'Only make, model, year, battery and plug are required.'}</p>
              </div>
              <button type="button" className={styles.close} onClick={closeModal} disabled={formSubmitting} aria-label="Close dialog"><X size={20} /></button>
            </header>

            <form onSubmit={handleFormSubmit} className={styles.form}>
              <div className={styles.dialogBody}>
                {formError && <p className={styles.formError} role="alert">{formError}</p>}

                <fieldset>
                  <legend>Your car</legend>
                  <div className={styles.fields}>
                    <label><span>Make</span>
                      <input required type="text" placeholder="e.g. BYD, Tesla, Haval" value={make} onChange={(e) => setMake(e.target.value)} maxLength={50} autoComplete="off" />
                    </label>
                    <label><span>Model</span>
                      <input required type="text" placeholder="e.g. Atto 3, Model 3" value={model} onChange={(e) => setModel(e.target.value)} maxLength={50} autoComplete="off" />
                    </label>
                    <label><span>Year</span>
                      <input required type="number" min={1990} max={2030} value={year} onChange={(e) => setYear(parseInt(e.target.value) || 2024)} />
                    </label>
                    <label><span>Nickname <em>optional</em></span>
                      <input type="text" placeholder="e.g. Daily commuter" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={50} />
                    </label>
                  </div>
                </fieldset>

                <fieldset>
                  <legend>Charging</legend>
                  <div className={styles.plugs} role="radiogroup" aria-label="Charging plug">
                    {CONNECTOR_OPTIONS.map((opt) => (
                      <label key={opt.value} className={styles.plug}>
                        <input type="radio" name="connector" value={opt.value} checked={connectorType === opt.value} onChange={() => setConnectorType(opt.value)} />
                        <span><strong>{connectorLabel(opt.value)}</strong><small>{PLUG_HINTS[opt.value]}</small></span>
                      </label>
                    ))}
                  </div>
                  <div className={styles.fields}>
                    <label><span>Battery size</span>
                      <span className={styles.unit}><input required type="number" step="0.1" min="1" max="300" placeholder="60" value={batteryCapacity} onChange={(e) => setBatteryCapacity(e.target.value)} /><i>kWh</i></span>
                    </label>
                    <label><span>Max speed <em>optional</em></span>
                      <span className={styles.unit}><input type="number" step="0.1" min="1" max="500" placeholder="50" value={maxPower} onChange={(e) => setMaxPower(e.target.value)} /><i>kW</i></span>
                    </label>
                    <label><span>Range <em>optional</em></span>
                      <span className={styles.unit}><input type="number" min="1" max="2000" placeholder="420" value={rangeKm} onChange={(e) => setRangeKm(e.target.value)} /><i>km</i></span>
                    </label>
                  </div>
                </fieldset>

                <fieldset>
                  <legend>Details <em>optional</em></legend>
                  <div className={styles.fields}>
                    <label><span>Colour</span>
                      <input type="text" placeholder="e.g. Pearl white" value={color} onChange={(e) => setColor(e.target.value)} maxLength={30} />
                    </label>
                    <label><span>Number plate</span>
                      <input type="text" placeholder="e.g. LEA-1234" value={licensePlate} onChange={(e) => setLicensePlate(e.target.value)} maxLength={20} />
                    </label>
                  </div>
                </fieldset>

                <label className={styles.switch}>
                  <input type="checkbox" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
                  <span className={styles.track} aria-hidden="true" />
                  <span><strong>Primary vehicle</strong><small>Used to filter compatible chargers and pre-fill bookings</small></span>
                </label>
              </div>

              <footer className={styles.dialogFooter}>
                <button type="button" className={styles.secondaryButton} onClick={closeModal} disabled={formSubmitting}>Cancel</button>
                <button type="submit" className={styles.primaryButton} disabled={formSubmitting}>
                  {formSubmitting ? 'Saving…' : editingVehicle ? 'Save changes' : 'Add vehicle'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmVehicle && (
        <div className={styles.backdrop} onClick={(e) => { if (e.target === e.currentTarget && !deleting) setDeleteConfirmVehicle(null); }}>
          <div className={`${styles.dialog} ${styles.confirm}`} role="alertdialog" aria-modal="true" aria-labelledby="vehicle-delete-title" aria-describedby="vehicle-delete-text">
            <span className={styles.confirmIcon} aria-hidden="true"><Trash2 size={24} /></span>
            <h2 id="vehicle-delete-title">Remove this vehicle?</h2>
            <p id="vehicle-delete-text">
              <strong>{deleteConfirmVehicle.make} {deleteConfirmVehicle.model} ({deleteConfirmVehicle.year})</strong> will be removed from your garage.
              {deleteConfirmVehicle.is_primary && vehicles.length > 1 && ' Another of your vehicles will become primary.'} This can&apos;t be undone.
            </p>
            <div className={styles.confirmActions}>
              <button type="button" className={styles.secondaryButton} onClick={() => setDeleteConfirmVehicle(null)} disabled={deleting}>Keep vehicle</button>
              <button type="button" className={styles.dangerButton} onClick={handleDeleteVehicle} disabled={deleting}>{deleting ? 'Removing…' : 'Remove vehicle'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CONNECTOR_NAMES: Record<string, string> = { CCS2: 'CCS2', CCS1: 'CCS1', TYPE2: 'Type 2', TYPE1: 'Type 1', CHADEMO: 'CHAdeMO', 'GB/T': 'GB/T', TESLA: 'Tesla' };
const PLUG_HINTS: Record<string, string> = { CCS2: 'Most new EVs', CCS1: 'US-spec cars', TYPE2: 'AC home & public', TYPE1: 'Older AC cars', CHADEMO: 'Nissan, older Japanese', 'GB/T': 'Chinese-spec cars', TESLA: 'Tesla NACS' };
const connectorLabel = (value: string) => CONNECTOR_NAMES[value?.toUpperCase()] ?? value;

/** Rough 10–80% time at the car's peak speed; real sessions taper, so it's labelled as an estimate. */
function fastChargeMinutes(vehicle: ApiVehicle) {
  const battery = Number(vehicle.battery_capacity_kwh), power = Number(vehicle.max_power_kw);
  if (!battery || !power) return null;
  return Math.max(5, Math.round((battery * 0.7) / power * 60 * 1.15 / 5) * 5);
}

function PrimaryVehicle({ vehicle, onEdit }: { vehicle: ApiVehicle; onEdit: () => void }) {
  const minutes = fastChargeMinutes(vehicle);
  const efficiency = vehicle.range_km && Number(vehicle.battery_capacity_kwh)
    ? Math.round(Number(vehicle.battery_capacity_kwh) / vehicle.range_km * 1000) / 10 : null;
  return (
    <section className={styles.hero} aria-labelledby="primary-vehicle">
      <div className={styles.heroMain}>
        <p className={styles.eyebrow}><Star size={13} aria-hidden="true" />Primary vehicle</p>
        <h2 id="primary-vehicle">{vehicle.make} {vehicle.model}</h2>
        <p className={styles.heroMeta}>
          {[vehicle.nickname && `“${vehicle.nickname}”`, vehicle.year, vehicle.color].filter(Boolean).join(' · ')}
          {vehicle.license_plate && <span className={styles.heroPlate}>{vehicle.license_plate}</span>}
        </p>
        <div className={styles.heroActions}>
          <Link className={styles.lightButton} href={`/dashboard/driver?view=explore`}>
            <MapPin size={16} aria-hidden="true" />Find {connectorLabel(vehicle.connector_type)} chargers
          </Link>
          <button type="button" className={styles.ghostButton} onClick={onEdit}><Edit3 size={16} aria-hidden="true" />Edit</button>
        </div>
      </div>
      <dl className={styles.heroSpecs}>
        <div><dt><BatteryCharging size={16} aria-hidden="true" />Battery</dt><dd>{Number(vehicle.battery_capacity_kwh)}<small> kWh</small></dd></div>
        <div><dt><Route size={16} aria-hidden="true" />Range</dt><dd>{vehicle.range_km ? <>{vehicle.range_km}<small> km</small></> : '—'}</dd></div>
        <div><dt><Zap size={16} aria-hidden="true" />Max charge</dt><dd>{vehicle.max_power_kw ? <>{Number(vehicle.max_power_kw)}<small> kW</small></> : '—'}</dd></div>
        <div><dt><Check size={16} aria-hidden="true" />Plug</dt><dd>{connectorLabel(vehicle.connector_type)}</dd></div>
      </dl>
      {(minutes || efficiency) && <p className={styles.heroNote}>
        <Gauge size={15} aria-hidden="true" />
        {minutes && <>About {minutes} min for 10–80% at its top charging speed</>}
        {minutes && efficiency && ' · '}
        {efficiency && <>~{efficiency} kWh per 100 km</>}
      </p>}
    </section>
  );
}
