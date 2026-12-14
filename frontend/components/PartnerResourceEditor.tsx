'use client';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Building2, Clock3, KeyRound, LocateFixed, MapPin, PlugZap, Zap } from 'lucide-react';
import { connectors } from '@/lib/partner-schema';
import type { Resource, ResourceData } from '@/lib/workspace-types';
import SuggestedPriceHint from './SuggestedPriceHint';
import styles from './PartnerResourceEditor.module.css';

const LocationMap = dynamic(() => import('./PartnerLocation'), { ssr: false, loading: () => <div className={styles.mapLoading} role="status">Loading map…</div> });

type Props = { resource?: Resource; type: 'location' | 'charger'; locations: Resource[]; parent?: string; busy: boolean; save: (body: object) => Promise<boolean>; cancel: () => void };

const emptyLocation = { name: '', address: '', city: '', latitude: '', longitude: '', accessInstructions: '', parkingInstructions: '', amenities: [] };
const emptyCharger = { name: '', manufacturer: '', model: '', serial: '', chargingType: 'AC', connectors: [], power: '', ports: '1', price: '' };

function Card({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return <section className={styles.card}>
    <header><span className={styles.cardIcon} aria-hidden="true">{icon}</span><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div></header>
    <div className={styles.grid}>{children}</div>
  </section>;
}

export default function PartnerResourceEditor({ resource, type, locations, parent: initialParent, busy, save, cancel }: Props) {
  const [data, setData] = useState<ResourceData>(resource?.data || (type === 'location' ? emptyLocation : emptyCharger));
  const [parent, setParent] = useState(resource?.parent_id || initialParent || locations[0]?.id || '');
  const [enabled, setEnabled] = useState(resource?.enabled ?? true);
  const [manualStatus, setManualStatus] = useState(resource?.manual_status || 'available');
  const priceInputRef = useRef<HTMLInputElement>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');
  const set = (key: string, value: string | string[]) => setData(d => ({ ...d, [key]: value }));

  function locate() {
    if (!navigator.geolocation) { setLocateError('Your browser can’t share its location. Tap the map instead.'); return; }
    setLocating(true); setLocateError('');
    navigator.geolocation.getCurrentPosition(
      p => { setData(d => ({ ...d, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) })); setLocating(false); },
      () => { setLocateError('Location access wasn’t allowed. Tap the map instead.'); setLocating(false); },
      { timeout: 15000, enableHighAccuracy: true });
  }

  function field(key: string, label: string, options: { type?: string; required?: boolean; wide?: boolean; hint?: string; placeholder?: string; rows?: number; suffix?: string; max?: number; min?: number; maxValue?: number; integer?: boolean } = {}) {
    const { type: inputType = 'text', required = true, wide, hint, placeholder, rows, suffix, min, maxValue, integer } = options;
    const max = options.max ?? (inputType === 'textarea' ? 500 : 80);
    const text = String(data[key] ?? '');
    const near = inputType !== 'number' && text.length >= max * 0.8;
    const id = `resource-${key}`;
    return <div className={styles.field} data-wide={wide || undefined} key={key}>
      <label htmlFor={id}>{label}{!required && <span className={styles.optional}>Optional</span>}</label>
      {inputType === 'textarea'
        ? <textarea id={id} rows={rows || 3} maxLength={max} value={text} placeholder={placeholder} onChange={e => set(key, e.target.value)} required={required} />
        : <div className={styles.inputWrap} data-suffix={suffix || undefined}>
          <input id={id} ref={key === 'price' ? priceInputRef : undefined} type={inputType} required={required} maxLength={inputType === 'number' ? undefined : max} placeholder={placeholder}
            min={min} max={maxValue} step={inputType === 'number' ? (integer ? 1 : 'any') : undefined} inputMode={inputType === 'number' ? (integer ? 'numeric' : 'decimal') : undefined}
            value={text} onChange={e => set(key, e.target.value)} />
          {suffix && <span aria-hidden="true">{suffix}</span>}
        </div>}
      {(hint || near) && <div className={styles.fieldFoot}>{hint && <small>{hint}</small>}{near && <small className={styles.counter} data-full={text.length >= max || undefined}>{text.length}/{max}</small>}</div>}
    </div>;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await save({ action: 'resource', id: resource?.id || null, version: resource?.version || 0, type, parent: type === 'charger' ? parent : null, data, enabled, manualStatus })) cancel();
  }

  const chosen = (data.connectors as string[]) || [];
  const title = `${resource ? 'Edit' : 'Add'} ${type}`;

  return (
    <form className={styles.editor} onSubmit={submit}>
      <header className={styles.top}>
        <span className={styles.topIcon} aria-hidden="true">{type === 'location' ? <Building2 size={22} /> : <PlugZap size={22} />}</span>
        <div>
          <h1>{resource ? String(resource.data.name || title) : title}</h1>
          <p>{type === 'location'
            ? 'Where drivers charge. If this location is live, saving updates the listing straight away.'
            : 'One charger per connector type. Add a separate charger for each different port type.'}</p>
        </div>
      </header>

      <fieldset disabled={busy} className={styles.body}>
        {type === 'location' ? <>
          <Card icon={<Building2 size={18} />} title="Basics" hint="How drivers see this location.">
            {field('name', 'Location name', { max: 60, placeholder: 'e.g. EV Grid DHA Power Hub' })}
            {field('city', 'City', { max: 40, placeholder: 'e.g. Lahore' })}
            {field('address', 'Full address', { type: 'textarea', wide: true, rows: 2, max: 200, placeholder: 'Street, block, area', hint: 'Shared with drivers only after they book.' })}
          </Card>

          <Card icon={<MapPin size={18} />} title="Map pin" hint="Tap the map or drag the pin to the exact charger spot.">
            <div className={styles.map} data-wide>
              <button type="button" className={styles.locate} onClick={locate} disabled={locating}><LocateFixed size={16} aria-hidden="true" />{locating ? 'Finding you…' : 'Use my location'}</button>
              {locateError && <p className={styles.error} role="alert">{locateError}</p>}
              <LocationMap latitude={String(data.latitude ?? '')} longitude={String(data.longitude ?? '')} onChange={(lat, lng) => setData(d => ({ ...d, latitude: lat, longitude: lng }))} />
            </div>
            {field('latitude', 'Latitude', { type: 'number', min: -90, maxValue: 90, placeholder: '31.4697' })}
            {field('longitude', 'Longitude', { type: 'number', min: -180, maxValue: 180, placeholder: '74.4097' })}
          </Card>

          <Card icon={<KeyRound size={18} />} title="Access & parking" hint="Shown to drivers with a booking.">
            {field('accessInstructions', 'Access instructions', { type: 'textarea', required: false, max: 300, placeholder: 'e.g. Enter from Gate 2, tell the guard you’re charging' })}
            {field('parkingInstructions', 'Parking', { type: 'textarea', required: false, max: 300, placeholder: 'e.g. Bay 3 next to the generator room' })}
            <div className={styles.field} data-wide>
              <label htmlFor="resource-amenities">Amenities<span className={styles.optional}>Optional</span></label>
              <input id="resource-amenities" maxLength={200} placeholder="e.g. Café, Restroom, Wi-Fi" value={(data.amenities as string[] || []).join(', ')}
                onChange={e => set('amenities', e.target.value.split(',').map(v => v.trim()).filter(Boolean))} />
              <small>Separate with commas.</small>
            </div>
          </Card>
        </> : <>
          <Card icon={<PlugZap size={18} />} title="Charger" hint="Which unit is this?">
            <div className={styles.field} data-wide>
              <label htmlFor="resource-parent">Location</label>
              <select id="resource-parent" required disabled={!!resource} value={parent} onChange={e => setParent(e.target.value)}>
                {!locations.length && <option value="">Add a location first</option>}
                {locations.map(location => <option key={location.id} value={location.id}>{String(location.data.name)}</option>)}
              </select>
              {resource && <small>A charger can’t move to another location.</small>}
            </div>
            {field('name', 'Charger name', { max: 50, placeholder: 'e.g. Bay 1 fast charger' })}
            {field('serial', 'Serial number', { max: 40, placeholder: 'From the charger’s label' })}
            {field('manufacturer', 'Manufacturer', { max: 40, placeholder: 'e.g. ABB' })}
            {field('model', 'Model', { max: 40, placeholder: 'e.g. Terra 54' })}
          </Card>

          <Card icon={<Zap size={18} />} title="Power & price">
            <div className={styles.field}>
              <span className={styles.label} id="charging-type">Charging type</span>
              <div className={styles.segmented} role="radiogroup" aria-labelledby="charging-type">
                {['AC', 'DC'].map(value => <button key={value} type="button" role="radio" aria-checked={data.chargingType === value} onClick={() => set('chargingType', value)}>
                  {value}<small>{value === 'AC' ? 'Slower, home & destination' : 'Fast charging'}</small>
                </button>)}
              </div>
            </div>
            {field('ports', 'Number of ports', { type: 'number', integer: true, min: 1, maxValue: 20, placeholder: '1' })}
            {field('power', 'Maximum power', { type: 'number', suffix: 'kW', min: 1, maxValue: 400, placeholder: '60' })}
            <div className={styles.field}>
              {field('price', 'Price per kWh', { type: 'number', suffix: 'PKR', min: 0, maxValue: 1000, placeholder: '95' })}
              <SuggestedPriceHint stationId={parent || resource?.id || 'partner-charger'} baseTariff={String(data.price || '')}
                onAccept={suggested => set('price', String(suggested))} onEdit={() => priceInputRef.current?.focus()} />
            </div>
            <div className={styles.field} data-wide>
              <span className={styles.label}>Connector type</span>
              <div className={styles.chips} role="group" aria-label="Connector types">
                {connectors.map(connector => <label key={connector} className={styles.chip} data-on={chosen.includes(connector) || undefined}>
                  <input type="checkbox" checked={chosen.includes(connector)}
                    onChange={e => set('connectors', e.target.checked ? [...chosen, connector] : chosen.filter(v => v !== connector))} />
                  {connector}
                </label>)}
              </div>
              <small>Pick the one connector this charger has. Publishing needs exactly one.</small>
            </div>
          </Card>
        </>}

        <Card icon={<Clock3 size={18} />} title="Availability">
          <div className={styles.field}>
            <label htmlFor="resource-status">Current status</label>
            <select id="resource-status" value={manualStatus} onChange={e => setManualStatus(e.target.value)}>
              <option value="available">Available</option><option value="offline">Offline</option><option value="maintenance">Under maintenance</option>
            </select>
          </div>
          <label className={styles.toggle}>
            <input type="checkbox" role="switch" checked={enabled} onChange={e => setEnabled(e.target.checked)} />
            <span aria-hidden="true" />
            <div><strong>Taking bookings</strong><small>Drivers can book it once the location is published.</small></div>
          </label>
        </Card>
      </fieldset>

      <footer className={styles.saveBar}>
        <button type="button" className={styles.secondary} onClick={cancel} disabled={busy}>Cancel</button>
        <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : resource ? 'Save changes' : `Add ${type}`}</button>
      </footer>
    </form>
  );
}
