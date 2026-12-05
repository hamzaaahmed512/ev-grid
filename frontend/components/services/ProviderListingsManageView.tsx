'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Edit3,
  ImagePlus,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  formatServicePrice,
  PricingType,
  resolveServiceMediaUrl,
  ServiceCategory,
  ServiceListing,
  ServiceProviderProfile,
  servicesApi,
  ServicesApiError,
  SUPPORTED_EV_TYPES,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';
import { ConfirmServiceDialog } from './ServicesShell';

function ServiceListingsManager({ profile }: { profile: ServiceProviderProfile }) {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create/edit drawer state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [supportedEvTypes, setSupportedEvTypes] = useState<string[]>(['Electric Cars']);
  const [pricingType, setPricingType] = useState<PricingType>('FIXED');
  const [price, setPrice] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('90');
  const [offersWorkshop, setOffersWorkshop] = useState(profile.offers_workshop);
  const [offersOnsite, setOffersOnsite] = useState(profile.offers_onsite);
  const [city, setCity] = useState(profile.city);
  const [area, setArea] = useState(profile.area || '');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<ServiceListing | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, mine] = await Promise.all([
        servicesApi.listCategories(),
        servicesApi.getMyListings(undefined, false),
      ]);
      setCategories(cats);
      if (cats.length > 0 && categoryId === 0) setCategoryId(cats[0].id);
      setListings(mine);
    } catch (err) {
      setError(
        err instanceof ServicesApiError ? err.message : 'Unable to load your EV service listings.',
      );
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openNewForm() {
    setEditingId(null);
    setCategoryId(categories[0]?.id || 0);
    setTitle('');
    setDescription('');
    setSupportedEvTypes(['Electric Cars']);
    setPricingType('FIXED');
    setPrice('');
    setDurationMinutes('90');
    setOffersWorkshop(profile.offers_workshop);
    setOffersOnsite(profile.offers_onsite);
    setCity(profile.city);
    setArea(profile.area || '');
    setImages([]);
    setShowForm(true);
    setError(null);
    setNotice(null);
  }

  function openEditForm(item: ServiceListing) {
    setEditingId(item.id);
    setCategoryId(item.category_id);
    setTitle(item.title);
    setDescription(item.description);
    setSupportedEvTypes(item.supported_ev_types?.length ? item.supported_ev_types : ['Electric Cars']);
    setPricingType(item.pricing_type);
    setPrice(item.price != null ? String(item.price) : '');
    setDurationMinutes(item.duration_minutes != null ? String(item.duration_minutes) : '');
    setOffersWorkshop(item.offers_workshop);
    setOffersOnsite(item.offers_onsite);
    setCity(item.city);
    setArea(item.area || '');
    setImages(item.images || []);
    setShowForm(true);
    setError(null);
    setNotice(null);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    setError(null);
    try {
      const paths: string[] = [];
      for (const file of files.slice(0, 6 - images.length)) {
        const path = await servicesApi.uploadServiceMediaImage(file, 'service-packages');
        paths.push(path);
      }
      setImages((prev) => [...prev, ...paths].slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!categoryId || !title.trim() || !description.trim() || !city.trim()) {
      setError('Category, EV service title, description, and city are required.');
      return;
    }
    if (!offersWorkshop && !offersOnsite) {
      setError('Enable workshop delivery, on-site delivery, or both.');
      return;
    }
    if (pricingType !== 'QUOTE_REQUIRED' && pricingType !== 'QUOTE' && (!price || Number(price) <= 0)) {
      setError('Enter a valid PKR price for Fixed or Starting From pricing.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        category_id: categoryId,
        title: title.trim(),
        description: description.trim(),
        supported_ev_types: supportedEvTypes,
        pricing_type: pricingType,
        price: pricingType === 'QUOTE_REQUIRED' || pricingType === 'QUOTE' ? null : Number(price),
        duration_minutes: durationMinutes ? Number(durationMinutes) : null,
        offers_workshop: offersWorkshop,
        offers_onsite: offersOnsite,
        images,
        city: city.trim(),
        area: area.trim() || null,
      };

      if (editingId) {
        await servicesApi.updateListing(editingId, payload);
        setNotice('EV service package updated.');
      } else {
        await servicesApi.createListing(payload);
        setNotice(
          profile.verification_status === 'VERIFIED'
            ? 'EV service created as Draft. Click Activate when ready to publish.'
            : 'Draft EV service saved. Activation unlocks once your profile verification is approved.',
        );
      }
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Failed to save EV service.');
    } finally {
      setSaving(false);
    }
  }

  async function runStateAction(
    listingId: number,
    action: 'activate' | 'deactivate' | 'archive',
  ) {
    setBusyId(listingId);
    setError(null);
    setNotice(null);
    try {
      if (action === 'activate') {
        await servicesApi.activateListing(listingId);
        setNotice('Service activated and visible in the public EV Services directory.');
      } else if (action === 'deactivate') {
        await servicesApi.deactivateListing(listingId);
        setNotice('Service paused.');
      } else {
        await servicesApi.archiveListing(listingId);
        setNotice('Service archived.');
        setArchiveTarget(null);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to update service status.');
    } finally {
      setBusyId(null);
    }
  }

  const isVerified = profile.verification_status === 'VERIFIED';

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

      <div className="svc-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0 }}>Your EV Service Packages ({listings.length})</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: '#64748b' }}>
              Create EV diagnostic, battery, motor, conversion, and charger service offerings.
            </p>
          </div>
          <button type="button" className="mp-btn-primary" onClick={openNewForm}>
            <Plus size={16} />
            <span>New EV Service</span>
          </button>
        </div>

        {showForm ? (
          <form
            onSubmit={handleSaveService}
            style={{
              border: '1px solid #cbd5e1',
              borderRadius: 14,
              padding: 18,
              marginBottom: 20,
              background: '#f8fafc',
            }}
          >
            <h3 style={{ marginTop: 0 }}>
              {editingId ? 'Edit EV Service Package' : 'Create EV Service Package'}
            </h3>
            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="svc-cat">EV Specialization Category *</label>
                <select
                  id="svc-cat" required
                  className="mp-select"
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mp-field">
                <label htmlFor="svc-title">Service Title *</label>
                <input
                  id="svc-title" minLength={5} maxLength={160}
                  className="mp-input"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. High-Voltage Battery Cell Balancing & SoH Report"
                />
              </div>
              <div className="mp-field">
                <label htmlFor="svc-pricing-type">Pricing Model *</label>
                <select
                  id="svc-pricing-type"
                  className="mp-select"
                  value={pricingType}
                  onChange={(e) => setPricingType(e.target.value as PricingType)}
                >
                  <option value="FIXED">FIXED (Exact price in PKR)</option>
                  <option value="STARTING_FROM">STARTING_FROM (Starts at PKR)</option>
                  <option value="QUOTE_REQUIRED">QUOTE_REQUIRED (Inspection quote)</option>
                </select>
              </div>
              {pricingType !== 'QUOTE_REQUIRED' && pricingType !== 'QUOTE' ? (
                <div className="mp-field">
                  <label htmlFor="svc-price">Price (PKR) *</label>
                  <input
                    id="svc-price" required step="0.01"
                    className="mp-input"
                    type="number"
                    min={1}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </div>
              ) : null}
              <div className="mp-field">
                <label htmlFor="svc-duration">Estimated Duration (minutes)</label>
                <input
                  id="svc-duration"
                  className="mp-input"
                  type="number"
                  min={15}
                  max={4800}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </div>
              <div className="mp-field">
                <label htmlFor="svc-city">City *</label>
                <input
                  id="svc-city" maxLength={100}
                  className="mp-input"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            <div className="mp-field" style={{ marginTop: 12 }}>
              <label htmlFor="svc-desc">Detailed EV Scope &amp; Diagnostic Steps *</label>
              <textarea
                id="svc-desc" minLength={20} maxLength={5000}
                className="mp-textarea"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe tools used, supported battery chemistries/chargers, and deliverables."
              />
            </div>

            <div className="mp-field" style={{ marginTop: 12 }}>
              <label>Supported EV Types</label>
              <div className="svc-checkbox-grid">
                {SUPPORTED_EV_TYPES.map((evType) => {
                  const checked = supportedEvTypes.includes(evType);
                  return (
                    <label key={evType} className={`svc-checkbox-card${checked ? ' is-selected' : ''}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSupportedEvTypes((prev) =>
                            prev.includes(evType)
                              ? prev.filter((x) => x !== evType)
                              : [...prev, evType],
                          )
                        }
                      />
                      <span>{evType}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="svc-checkbox-grid" style={{ marginTop: 12 }}>
              <label className={`svc-checkbox-card${offersWorkshop ? ' is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={offersWorkshop}
                  onChange={(e) => setOffersWorkshop(e.target.checked)}
                />
                <span>Available at EV Workshop</span>
              </label>
              <label className={`svc-checkbox-card${offersOnsite ? ' is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={offersOnsite}
                  onChange={(e) => setOffersOnsite(e.target.checked)}
                />
                <span>Available On-site (Mobile Dispatch)</span>
              </label>
            </div>

            <div className="mp-field" style={{ marginTop: 12 }}>
              <label>Service Photos (Optional)</label>
              <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                <ImagePlus size={15} />
                <span>{uploading ? 'Uploading...' : 'Upload service images'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => void handleImageUpload(e)}
                />
              </label>
              {images.length > 0 ? (
                <div className="svc-portfolio-grid" style={{ marginTop: 10 }}>
                  {images.map((img, idx) => {
                    const url = resolveServiceMediaUrl(img);
                    return (
                      <div key={img} className="svc-portfolio-tile" style={{ position: 'relative' }}>
                        {url ? <img src={url} alt={`Service ${idx + 1}`} /> : null}
                        <button
                          type="button"
                          onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            border: 'none',
                            borderRadius: 999,
                            background: 'rgba(15,23,42,0.75)',
                            color: '#fff',
                            padding: 5,
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <button type="button" className="mp-btn-outline" onClick={() => setShowForm(false)}>
                Cancel
              </button>
              <button type="submit" className="mp-btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Service'}
              </button>
            </div>
          </form>
        ) : null}

        {loading ? (
          <div className="mp-skeleton-box" style={{ height: 180 }} />
        ) : listings.length === 0 ? (
          <div className="mp-state-card">
            <h3>No EV services yet</h3>
            <p>
              Create your first EV diagnostic, battery, motor, or charging installation package.
            </p>
            <button type="button" className="mp-btn-primary" onClick={openNewForm}>
              Create EV Service
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {listings.map((item) => (
              <div key={item.id} className="mp-seller-item" style={{ alignItems: 'center' }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1rem' }}>{item.title}</strong>
                    <span
                      className={`svc-badge ${
                        item.status === 'ACTIVE'
                          ? 'svc-badge-verified'
                          : item.status === 'PAUSED'
                            ? 'svc-badge-pending'
                            : 'svc-badge-unverified'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: 4 }}>
                    {item.category?.name || 'EV Service'} •{' '}
                    {formatServicePrice(item.pricing_type, item.price)}
                    {item.duration_minutes ? ` • ~${item.duration_minutes} mins` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="mp-btn-outline"
                    onClick={() => openEditForm(item)}
                  >
                    <Edit3 size={14} />
                    <span>Edit</span>
                  </button>

                  {item.status !== 'ACTIVE' ? (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      disabled={!isVerified || busyId === item.id}
                      title={
                        isVerified
                          ? 'Publish service publicly'
                          : 'Provider verification approval is required before activating public services'
                      }
                      onClick={() => void runStateAction(item.id, 'activate')}
                    >
                      <PlayCircle size={14} />
                      <span>{isVerified ? 'Activate' : 'Locked until verified'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mp-btn-outline"
                      disabled={busyId === item.id}
                      onClick={() => void runStateAction(item.id, 'deactivate')}
                    >
                      <PauseCircle size={14} />
                      <span>Pause</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="mp-btn-danger"
                    disabled={busyId === item.id}
                    onClick={() => setArchiveTarget(item)}
                  >
                    <Archive size={14} />
                    <span>Archive</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmServiceDialog
        open={Boolean(archiveTarget)}
        title="Archive EV Service Package?"
        message={
          archiveTarget
            ? `Archiving "${archiveTarget.title}" hides it from public EV discovery.`
            : ''
        }
        confirmLabel="Archive Service"
        danger
        busy={busyId != null}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) void runStateAction(archiveTarget.id, 'archive');
        }}
      />
    </div>
  );
}

export function ProviderListingsManageView() {
  return (
    <ProviderDashboardLayout
      title="Manage EV Services"
      subtitle="Create, edit, pause, activate, and archive your workshop or mobile EV service offerings."
    >
      {({ profile }) => <ServiceListingsManager profile={profile} />}
    </ProviderDashboardLayout>
  );
}
