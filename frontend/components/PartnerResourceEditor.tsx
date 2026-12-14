'use client';
import { useRef, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';
import { LocateFixed } from 'lucide-react';
import { connectors } from '@/lib/partner-schema';
import type { Resource, ResourceData } from '@/lib/workspace-types';
import SuggestedPriceHint from './SuggestedPriceHint';

const LocationMap = dynamic(() => import('./PartnerLocation'), { ssr: false, loading: () => <p role="status" className="small-note">Loading map…</p> });

type Props = { resource?: Resource; type: 'location' | 'charger'; locations: Resource[]; parent?: string; busy: boolean; save: (body: object) => Promise<boolean>; cancel: () => void };

export default function PartnerResourceEditor({ resource, type, locations, parent: initialParent, busy, save, cancel }: Props) {
  const [data, setData] = useState<ResourceData>(resource?.data || (type === 'location' ? { name: '', address: '', city: '', latitude: '', longitude: '', accessInstructions: '', parkingInstructions: '', amenities: [] } : { name: '', manufacturer: '', model: '', serial: '', chargingType: 'AC', connectors: [], power: '', ports: '1', price: '' }));
  const [parent, setParent] = useState(resource?.parent_id || initialParent || locations[0]?.id || '');
  const [enabled, setEnabled] = useState(resource?.enabled ?? true);
  const [manualStatus, setManualStatus] = useState(resource?.manual_status || 'available');
  const priceInputRef = useRef<HTMLInputElement>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState('');
  function locate() {
    if (!navigator.geolocation) { setLocateError('Your browser can’t share its location. Tap the map instead.'); return; }
    setLocating(true); setLocateError('');
    navigator.geolocation.getCurrentPosition(
      p => { setData(d => ({ ...d, latitude: p.coords.latitude.toFixed(6), longitude: p.coords.longitude.toFixed(6) })); setLocating(false); },
      () => { setLocateError('Location access wasn’t allowed. Tap the map instead.'); setLocating(false); },
      { timeout: 15000, enableHighAccuracy: true });
  }

  function field(key: string, label: string, inputType = 'text', required = true) {
    return (
      <label key={key}>
        {label}
        {inputType === 'textarea' ? (
          <textarea rows={3} maxLength={4000} value={String(data[key] || '')} onChange={e => setData({ ...data, [key]: e.target.value })} required={required} />
        ) : (
          <input
            ref={key === 'price' ? priceInputRef : undefined}
            type={inputType}
            required={required}
            maxLength={150}
            step={inputType === 'number' ? 'any' : undefined}
            value={String(data[key] || '')}
            onChange={e => setData({ ...data, [key]: e.target.value })}
          />
        )}
      </label>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await save({ action: 'resource', id: resource?.id || null, version: resource?.version || 0, type, parent: type === 'charger' ? parent : null, data, enabled, manualStatus })) cancel();
  }

  return (
    <section className="partner-panel workspace-editor">
      <h2>{resource ? 'Edit' : 'Add'} {type === 'location' ? 'location' : 'charger'}</h2>
      <p className="small-note">If this location is live, saving updates the listing straight away. Choose one connector type per charger; add a separate charger for each different port type.</p>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="workspace-fields">
            {field('name', type === 'location' ? 'Location name' : 'Charger name')}
            {type === 'location' ? (
              <>
                {field('address', 'Complete private address', 'textarea')}
                {field('city', 'City')}
                <div className="workspace-map">
                  <div className="workspace-map-head">
                    <div><strong>Pin on the map</strong><small>Tap the map or drag the pin to the exact charger spot.</small></div>
                    <button type="button" className="btn btn-outline" onClick={locate} disabled={locating}><LocateFixed size={16} aria-hidden="true" />{locating ? 'Finding you…' : 'Use my location'}</button>
                  </div>
                  {locateError && <p className="small-note" role="alert">{locateError}</p>}
                  <LocationMap latitude={String(data.latitude ?? '')} longitude={String(data.longitude ?? '')} onChange={(lat, lng) => setData(d => ({ ...d, latitude: lat, longitude: lng }))} />
                </div>
                {field('latitude', 'Latitude (filled in from the pin)', 'number')}
                {field('longitude', 'Longitude (filled in from the pin)', 'number')}
                {field('accessInstructions', 'Private access instructions', 'textarea', false)}
                {field('parkingInstructions', 'Parking instructions', 'textarea', false)}
                <label>
                  Amenities (comma separated)
                  <input maxLength={1000} value={(data.amenities as string[] || []).join(', ')} onChange={e => setData({ ...data, amenities: e.target.value.split(',').map(v => v.trim()).filter(Boolean) })} />
                </label>
              </>
            ) : (
              <>
                <label>
                  Location
                  <select required disabled={!!resource} value={parent} onChange={e => setParent(e.target.value)}>
                    {!locations.length && <option value="">Add a location first</option>}
                    {locations.map(location => <option key={location.id} value={location.id}>{String(location.data.name)}</option>)}
                  </select>
                </label>
                {field('manufacturer', 'Manufacturer')}
                {field('model', 'Model')}
                {field('serial', 'Serial / identifier')}
                <label>
                  Charging type
                  <select value={String(data.chargingType)} onChange={e => setData({ ...data, chargingType: e.target.value })}><option>AC</option><option>DC</option></select>
                </label>
                {field('power', 'Maximum power (kW)', 'number')}
                {field('ports', 'Number of ports', 'number')}
                <div>
                  {field('price', 'Proposed price per kWh (PKR)', 'number')}
                  <SuggestedPriceHint
                    stationId={parent || resource?.id || 'partner-charger'}
                    baseTariff={String(data.price || '')}
                    onAccept={(suggested) => setData({ ...data, price: String(suggested) })}
                    onEdit={() => priceInputRef.current?.focus()}
                  />
                </div>
                <div className="workspace-wide">
                  <strong>Connector types</strong>
                  <div className="partner-choices">
                    {connectors.map(connector => (
                      <label key={connector}>
                        <input
                          type="checkbox"
                          checked={(data.connectors as string[] || []).includes(connector)}
                          onChange={e => setData({ ...data, connectors: e.target.checked ? [...data.connectors as string[], connector] : (data.connectors as string[]).filter(v => v !== connector) })}
                        />
                        {connector}
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
            <label className="workspace-check"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Enabled (drivers can book it once published)</label>
            <label>
              Current status
              <select value={manualStatus} onChange={e => setManualStatus(e.target.value)}><option value="available">Available</option><option value="offline">Offline</option><option value="maintenance">Maintenance</option></select>
            </label>
          </div>
          <div className="inline-actions">
            <button className="btn btn-primary">{busy ? 'Saving…' : 'Save changes'}</button>
            <button className="btn btn-outline" type="button" onClick={cancel}>Cancel</button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
