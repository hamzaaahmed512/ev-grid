'use client';

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  ImagePlus,
  Rocket,
  Save,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { ErrorNotice, LoadingState, PageHeading } from '@/components/Interface';
import { MarketplaceAuthPrompt } from './MarketplaceShell';
import {
  MAX_MARKETPLACE_LISTING_IMAGES,
  marketplaceApi,
  MarketplaceApiError,
  resolveListingImageUrl,
  validateClientImageFile,
  type ListingCondition,
  type ListingImage,
  type MarketplaceCategory,
  type MarketplaceKind,
  type MarketplaceListing,
  type MarketplaceProfile,
  type MarketplaceSpecField,
  type PartSpec,
  type VehicleSpec,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';

interface QueuedImage {
  id: string;
  file: File;
  previewUrl: string;
  isPrimary: boolean;
}

const CONDITIONS: { value: ListingCondition; label: string }[] = [
  { value: 'USED', label: 'Used' },
  { value: 'NEW', label: 'New' },
  { value: 'REFURBISHED', label: 'Refurbished' },
  { value: 'FOR_PARTS', label: 'For parts' },
];

export default function ListingFormView({ editListingId }: { editListingId?: number }) {
  const { user, loading: authLoading } = useAuth();
  const isEditing = Number.isInteger(editListingId) && (editListingId ?? 0) > 0;

  const [initializing, setInitializing] = useState(true);
  const [initError, setInitError] = useState('');

  const [profile, setProfile] = useState<MarketplaceProfile | null>(null);
  const [sellerDisplayName, setSellerDisplayName] = useState('');
  const [sellerCity, setSellerCity] = useState('');

  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [specFields, setSpecFields] = useState<MarketplaceSpecField[]>([]);
  const [specLoading, setSpecLoading] = useState(false);

  const [listingType, setListingType] = useState<MarketplaceKind>('vehicle');
  const [categoryId, setCategoryId] = useState<number>(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState<ListingCondition>('USED');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [specValues, setSpecValues] = useState<Record<string, string>>({});

  const [existingImages, setExistingImages] = useState<ListingImage[]>([]);
  const [queuedImages, setQueuedImages] = useState<QueuedImage[]>([]);
  const [imageError, setImageError] = useState('');

  const [submittedFieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [touchedFields, setTouchedFields] = useState<Record<string, true>>({});
  const [submitError, setSubmitError] = useState('');
  const [submittingMode, setSubmittingMode] = useState<'draft' | 'publish' | null>(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const [savedListing, setSavedListing] = useState<MarketplaceListing | null>(null);
  const [draftListingId, setDraftListingId] = useState<number | null>(null);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      queuedImages.forEach(item => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredCategories = useMemo(
    () => categories.filter(c => c.kind === listingType),
    [categories, listingType],
  );

  const loadInitialData = useCallback(async () => {
    if (!user) return;
    setInitializing(true);
    setInitError('');
    try {
      const [cats, profileResult] = await Promise.all([
        marketplaceApi.listCategories(),
        marketplaceApi.getMyProfile().catch(err => {
          if (err instanceof MarketplaceApiError && err.status === 404) return null;
          throw err;
        }),
      ]);
      setCategories(cats);
      setProfile(profileResult);
      setSellerDisplayName(profileResult?.display_name || user.name || '');
      setSellerCity(profileResult?.city || user.city || '');
      if (!isEditing) {
        setCity(profileResult?.city || user.city || '');
        const firstVehicleCat = cats.find(c => c.kind === 'vehicle');
        if (firstVehicleCat) {
          setListingType('vehicle');
          setCategoryId(firstVehicleCat.id);
        }
      } else if (editListingId) {
        const existing = await marketplaceApi.getListing(editListingId);
        setListingType(existing.listing_type);
        setCategoryId(existing.category_id);
        setTitle(existing.title);
        setDescription(existing.description);
        setPrice(String(existing.price));
        setCondition(existing.condition);
        setBrand(existing.brand || '');
        setModel(existing.model || '');
        setCity(existing.city);
        setArea(existing.area || '');
        setExistingImages(existing.images || []);

        const specObj =
          existing.listing_type === 'vehicle'
            ? existing.vehicle_spec
            : existing.part_spec;
        const loadedSpecs: Record<string, string> = {};
        if (specObj) {
          for (const [k, v] of Object.entries(specObj)) {
            if (k === 'listing_id' || k === 'extra_attributes') continue;
            if (v !== null && v !== undefined) loadedSpecs[k] = String(v);
          }
          if (specObj.extra_attributes) {
            for (const [k, v] of Object.entries(specObj.extra_attributes)) {
              if (v !== null && v !== undefined) loadedSpecs[k] = String(v);
            }
          }
        }
        setSpecValues(loadedSpecs);
      }
    } catch (err) {
      setInitError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load listing editor data.',
      );
    } finally {
      setInitializing(false);
    }
  }, [user, isEditing, editListingId]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadInitialData();
    } else if (!authLoading) {
      setInitializing(false);
    }
  }, [authLoading, user, loadInitialData]);

  // Load dynamic spec fields when category changes
  useEffect(() => {
    if (!categoryId) {
      setSpecFields([]);
      return;
    }
    let active = true;
    setSpecLoading(true);
    marketplaceApi
      .getCategorySpecFields(categoryId)
      .then(res => {
        if (active) setSpecFields(res.fields);
      })
      .catch(() => {
        if (active) setSpecFields([]);
      })
      .finally(() => {
        if (active) setSpecLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categoryId]);

  function handleListingTypeChange(nextType: MarketplaceKind) {
    if (isEditing) return;
    setListingType(nextType);
    const firstMatch = categories.find(c => c.kind === nextType);
    setCategoryId(firstMatch?.id || 0);
    setSpecValues(nextType === 'part' ? { quantity: '1' } : {});
    setFieldErrors({});
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setImageError('');

    const totalCount = existingImages.length + queuedImages.length + files.length;
    if (totalCount > MAX_MARKETPLACE_LISTING_IMAGES) {
      setImageError(`A listing can have at most ${MAX_MARKETPLACE_LISTING_IMAGES} photographs.`);
      return;
    }

    const nextQueued: QueuedImage[] = [];
    const hasPrimaryAlready =
      existingImages.some(img => img.is_primary) ||
      queuedImages.some(img => img.isPrimary);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const err = validateClientImageFile(file);
      if (err) {
        setImageError(err);
        nextQueued.forEach(q => URL.revokeObjectURL(q.previewUrl));
        return;
      }
      nextQueued.push({
        id: `${Date.now()}-${i}-${file.name}`,
        file,
        previewUrl: URL.createObjectURL(file),
        isPrimary: !hasPrimaryAlready && i === 0,
      });
    }

    setQueuedImages(prev => [...prev, ...nextQueued]);
  }

  function removeQueuedImage(id: string) {
    setQueuedImages(prev => {
      const target = prev.find(i => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const remaining = prev.filter(i => i.id !== id);
      if (
        target?.isPrimary &&
        !existingImages.some(i => i.is_primary) &&
        remaining.length > 0
      ) {
        remaining[0] = { ...remaining[0], isPrimary: true };
      }
      return remaining;
    });
  }

  async function removeExistingImage(imageId: number) {
    if (!editListingId) return;
    try {
      await marketplaceApi.deleteListingImage(editListingId, imageId);
      setExistingImages(prev => prev.filter(img => img.id !== imageId));
    } catch (err) {
      setImageError(
        err instanceof MarketplaceApiError ? err.message : 'Could not delete photograph.',
      );
    }
  }

  async function markExistingPrimary(imageId: number) {
    if (!editListingId) return;
    try {
      await marketplaceApi.setPrimaryImage(editListingId, imageId);
      setExistingImages(prev =>
        prev.map(img => ({ ...img, is_primary: img.id === imageId })),
      );
      setQueuedImages(prev => prev.map(img => ({ ...img, isPrimary: false })));
    } catch (err) {
      setImageError(
        err instanceof MarketplaceApiError ? err.message : 'Could not update primary image.',
      );
    }
  }

  function buildSpecPayload(): {
    vehicle_spec?: VehicleSpec;
    part_spec?: PartSpec;
  } {
    const columnValues: Record<string, unknown> = {};
    const extraAttributes: Record<string, unknown> = {};

    for (const field of specFields) {
      const raw = (specValues[field.key] ?? '').trim();
      if (!raw) continue;

      let parsed: unknown = raw;
      if (field.type === 'integer') {
        parsed = Number.parseInt(raw, 10);
      } else if (field.type === 'number') {
        parsed = Number.parseFloat(raw);
      } else if (field.type === 'boolean') {
        parsed = raw === 'true';
      }

      if (field.storage === 'column') {
        columnValues[field.key] = parsed;
      } else {
        extraAttributes[field.key] = parsed;
      }
    }

    if (listingType === 'vehicle') {
      return {
        vehicle_spec: {
          ...(columnValues as VehicleSpec),
          extra_attributes: extraAttributes,
        },
      };
    }

    const quantity =
      typeof columnValues.quantity === 'number' && Number.isFinite(columnValues.quantity)
        ? columnValues.quantity
        : 1;

    return {
      part_spec: {
        ...(columnValues as Omit<PartSpec, 'quantity'>),
        quantity,
        extra_attributes: extraAttributes,
      },
    };
  }

  function getFieldErrors(publishNow: boolean): Record<string, string> {
    const errors: Record<string, string> = {};

    if (!profile && sellerDisplayName.trim().length < 2) {
      errors.sellerDisplayName = 'Enter a seller display name (at least 2 characters).';
    }
    if (!categoryId) {
      errors.categoryId = 'Select a category.';
    }
    if (title.trim().length < 5 || title.trim().length > 160) {
      errors.title = 'Title must be between 5 and 160 characters.';
    }
    if (description.trim().length < 20 || description.trim().length > 5000) {
      errors.description = 'Description must be between 20 and 5000 characters.';
    }
    const parsedPrice = Number(price);
    if (price.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      errors.price = 'Enter a valid price in PKR (0 or higher).';
    } else if (parsedPrice > 9_999_999_999.99) {
      errors.price = 'Enter a price of PKR 9,999,999,999.99 or less.';
    }
    if (!city.trim()) {
      errors.city = 'City is required.';
    }
    if (publishNow && listingType === 'part' && !brand.trim()) {
      errors.brand = 'Brand is required before publishing a part listing.';
    }

    for (const field of specFields) {
      const raw = (specValues[field.key] ?? '').trim();
      if (publishNow && field.required && !raw) {
        errors[`spec_${field.key}`] = `${field.label} is required before publishing.`;
        continue;
      }
      if (!raw) continue;
      if (field.type === 'integer') {
        const num = Number(raw);
        if (!Number.isInteger(num)) {
          errors[`spec_${field.key}`] = `${field.label} must be a whole number.`;
          continue;
        }
        if (field.min_value != null && num < field.min_value) {
          errors[`spec_${field.key}`] = `${field.label} must be at least ${field.min_value}.`;
        }
        if (field.max_value != null && num > field.max_value) {
          errors[`spec_${field.key}`] = `${field.label} must be at most ${field.max_value}.`;
        }
      } else if (field.type === 'number') {
        const num = Number(raw);
        if (!Number.isFinite(num)) {
          errors[`spec_${field.key}`] = `${field.label} must be a valid number.`;
          continue;
        }
        if (field.min_value != null && num < field.min_value) {
          errors[`spec_${field.key}`] = `${field.label} must be at least ${field.min_value}.`;
        }
        if (field.max_value != null && num > field.max_value) {
          errors[`spec_${field.key}`] = `${field.label} must be at most ${field.max_value}.`;
        }
      }
    }

    if (publishNow && existingImages.length + queuedImages.length === 0) {
      errors.images = 'Add at least one photograph before publishing.';
    }

    return errors;
  }

  const liveErrors = getFieldErrors(true);
  const fieldErrors = { ...submittedFieldErrors };
  for (const key of Object.keys(touchedFields)) {
    if (liveErrors[key]) fieldErrors[key] = liveErrors[key];
  }

  async function submitListing(publishNow: boolean) {
    setSubmitError('');
    setImageError('');
    setSavedListing(null);

    const errors = getFieldErrors(publishNow);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const first = Object.keys(errors)[0];
      document.querySelector<HTMLElement>(`[data-listing-field="${CSS.escape(first)}"]`)?.focus();
      return;
    }

    setSubmittingMode(publishNow ? 'publish' : 'draft');
    let stage = 'Save seller profile';
    try {
      // Ensure seller profile exists first
      if (!profile) {
        const createdProfile = await marketplaceApi.upsertMyProfile({
          display_name: sellerDisplayName.trim(),
          city: (sellerCity || city).trim() || null,
        });
        setProfile(createdProfile);
      }

      stage = 'Save listing';
      const specPayload = buildSpecPayload();
      let targetListing: MarketplaceListing;
      const listingId = isEditing ? editListingId : draftListingId;

      if (listingId) {
        targetListing = await marketplaceApi.updateListing(listingId, {
          category_id: categoryId,
          title: title.trim(),
          description: description.trim(),
          price: Number(price),
          condition,
          brand: brand.trim() || null,
          model: model.trim() || null,
          city: city.trim(),
          area: area.trim() || null,
          ...specPayload,
        });
      } else {
        targetListing = await marketplaceApi.createListing({
          listing_type: listingType,
          category_id: categoryId,
          title: title.trim(),
          description: description.trim(),
          price: Number(price),
          condition,
          brand: brand.trim() || null,
          model: model.trim() || null,
          city: city.trim(),
          area: area.trim() || null,
          ...specPayload,
        });
        setDraftListingId(targetListing.id);
      }

      // Upload queued photographs
      if (queuedImages.length > 0) {
        const nextSortOrder = targetListing.images.reduce(
          (next, image) => Math.max(next, image.sort_order + 1),
          0,
        );
        for (let i = 0; i < queuedImages.length; i++) {
          const item = queuedImages[i];
          stage = `Upload photo ${i + 1} of ${queuedImages.length}`;
          setUploadProgress(`Uploading photo ${i + 1} of ${queuedImages.length}…`);
          const uploaded = await marketplaceApi.uploadListingImageFile(
            targetListing.id,
            item.file,
            {
              sort_order: nextSortOrder + i,
              is_primary: item.isPrimary,
            },
          );
          URL.revokeObjectURL(item.previewUrl);
          setQueuedImages(prev => prev.filter(image => image.id !== item.id));
          setExistingImages(prev => [
            ...prev.map(image => uploaded.is_primary ? { ...image, is_primary: false } : image),
            uploaded,
          ]);
        }
        setUploadProgress('');
      }

      stage = publishNow ? 'Publish listing' : 'Load saved listing';
      if (publishNow && targetListing.status !== 'ACTIVE') {
        targetListing = await marketplaceApi.activateListing(targetListing.id);
      } else {
        targetListing = await marketplaceApi.getListing(targetListing.id);
      }

      setSavedListing(targetListing);
    } catch (err) {
      setUploadProgress('');
      if (err instanceof MarketplaceApiError) {
        setSubmitError(err.status >= 500 ? `${stage} failed. ${err.message}` : err.message);
        if (Object.keys(err.fieldErrors).length > 0) {
          const errors = { ...err.fieldErrors };
          for (const field of specFields) {
            if (errors[field.key]) errors[`spec_${field.key}`] = errors[field.key];
          }
          setFieldErrors(prev => ({ ...prev, ...errors }));
        }
      } else {
        setSubmitError('Could not save your listing. Please try again.');
      }
    } finally {
      setSubmittingMode(null);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitListing(true);
  }

  if (authLoading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Preparing marketplace listing editor" />
      </section>
    );
  }

  if (!user) {
    return (
      <MarketplaceAuthPrompt
        title="Sign in to sell on EV Grid"
        description="Log in with your EV Grid account to create vehicle or parts listings, upload photos, and manage buyer inquiries."
        nextPath="/marketplace/sell"
      />
    );
  }

  if (initializing) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Preparing marketplace listing editor" />
      </section>
    );
  }

  if (initError) {
    return (
      <section className="mp-wrap mp-page">
        <ErrorNotice message={initError} retry={loadInitialData} />
      </section>
    );
  }

  if (savedListing) {
    return (
      <section className="mp-wrap mp-page">
        <div className="partner-panel confirm-view" style={{ marginBlock: 24 }}>
          <div className="success-ring">
            <CheckCircle2 size={44} aria-hidden="true" />
          </div>
          <h1>
            {savedListing.status === 'ACTIVE'
              ? 'Your listing is live!'
              : 'Draft saved successfully'}
          </h1>
          <p>
            <strong>{savedListing.title}</strong> has been saved with status{' '}
            <strong>{savedListing.status}</strong>.
          </p>
          <div className="inline-actions center" style={{ marginTop: 22 }}>
            <Link href={`/marketplace/${savedListing.id}`} className="btn btn-primary">
              View listing
            </Link>
            <Link href="/marketplace/seller/listings" className="btn btn-outline">
              Manage my listings
            </Link>
            {!isEditing && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setSavedListing(null);
                  setDraftListingId(null);
                  setTouchedFields({});
                  setFieldErrors({});
                  setTitle('');
                  setDescription('');
                  setPrice('');
                  setBrand('');
                  setModel('');
                  setSpecValues({});
                  setExistingImages([]);
                }}
              >
                Create another listing
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mp-wrap mp-page">
      <Link href="/marketplace/seller/listings" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> Back to seller listings
      </Link>

      <PageHeading
        eyebrow={isEditing ? 'Edit listing' : 'Sell on EV Grid'}
        title={isEditing ? 'Update your marketplace listing' : 'Create a new listing'}
        description="Fields adapt automatically to your chosen vehicle or component category. Save as a draft anytime or publish live with at least one photo."
      />

      {submitError && (
        <div style={{ marginBottom: 20 }}>
          <ErrorNotice message={submitError} />
        </div>
      )}

      <form
        onSubmit={handleFormSubmit}
        onBlur={event => {
          const key = event.target.dataset.listingField;
          if (key) setTouchedFields(prev => ({ ...prev, [key]: true }));
        }}
        onChange={event => {
          const key = (event.target as HTMLElement).dataset.listingField;
          if (key) setFieldErrors(prev => ({ ...prev, [key]: '' }));
        }}
        noValidate
        data-custom-field-validation
        className="mp-form-layout"
      >
        <div style={{ display: 'grid', gap: 22 }}>
          {!profile && (
            <section className="partner-panel">
              <h2 style={{ fontSize: '1.15rem', marginBottom: 6 }}>Seller profile setup</h2>
              <p className="small-note" style={{ marginTop: 0 }}>
                First-time sellers create a public display name and city once for all listings.
              </p>
              <div className="mp-form-grid">
                <div className="mp-field">
                  <label htmlFor="sell-seller-name">Seller display name *</label>
                  <input
                    id="sell-seller-name" data-listing-field="sellerDisplayName" aria-describedby={fieldErrors.sellerDisplayName ? "sell-seller-name-error" : undefined}
                    type="text"
                    value={sellerDisplayName}
                    onChange={e => setSellerDisplayName(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.sellerDisplayName)}
                    placeholder="e.g. Lahore EV Motors"
                  />
                  {fieldErrors.sellerDisplayName && (
                    <p id="sell-seller-name-error" className="mp-field-error" aria-live="polite">{fieldErrors.sellerDisplayName}</p>
                  )}
                </div>
                <div className="mp-field">
                  <label htmlFor="sell-seller-city">Seller city</label>
                  <input
                    id="sell-seller-city"
                    type="text"
                    value={sellerCity}
                    onChange={e => setSellerCity(e.target.value)}
                    placeholder="Lahore"
                  />
                </div>
              </div>
            </section>
          )}

          {/* Core listing information */}
          <section className="partner-panel">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>1. Category &amp; basic details</h2>

            <div className="mp-form-grid">
              <div className="mp-field mp-field-full">
                <span style={{ fontSize: 13, fontWeight: 700, color: '#2f4a3d' }}>
                  What are you selling?
                </span>
                <div className="inline-actions">
                  <button
                    type="button"
                    className={`mp-pill`}
                    aria-pressed={listingType === 'vehicle'}
                    disabled={isEditing || draftListingId !== null}
                    onClick={() => handleListingTypeChange('vehicle')}
                  >
                    Electric Vehicle
                  </button>
                  <button
                    type="button"
                    className={`mp-pill`}
                    aria-pressed={listingType === 'part'}
                    disabled={isEditing || draftListingId !== null}
                    onClick={() => handleListingTypeChange('part')}
                  >
                    EV Part / Component
                  </button>
                </div>
              </div>

              <div className="mp-field">
                <label htmlFor="sell-category">Category *</label>
                <select
                  id="sell-category" data-listing-field="categoryId" aria-describedby={fieldErrors.categoryId ? "sell-category-error" : undefined}
                  value={categoryId || ''}
                  onChange={e => setCategoryId(Number(e.target.value))}
                  aria-invalid={Boolean(fieldErrors.categoryId)}
                >
                  <option value="">Select category…</option>
                  {filteredCategories.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.categoryId && <p id="sell-category-error" className="mp-field-error" aria-live="polite">{fieldErrors.categoryId}</p>}
              </div>

              <div className="mp-field">
                <label htmlFor="sell-condition">Condition *</label>
                <select
                  id="sell-condition"
                  value={condition}
                  onChange={e => setCondition(e.target.value as ListingCondition)}
                >
                  {CONDITIONS.map(c => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mp-field mp-field-full">
                <label htmlFor="sell-title">Listing title *</label>
                <input
                  id="sell-title" data-listing-field="title" aria-describedby={fieldErrors.title ? "sell-title-error" : undefined}
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.title)}
                  placeholder={
                    listingType === 'vehicle'
                      ? 'e.g. Nissan Leaf 2021 Tekna with 92% SOH'
                      : 'e.g. 72V 40Ah LFP Battery Pack with Smart BMS'
                  }
                />
                {fieldErrors.title && <p id="sell-title-error" className="mp-field-error" aria-live="polite">{fieldErrors.title}</p>}
              </div>

              <div className="mp-field">
                <label htmlFor="sell-brand">
                  Brand {listingType === 'part' ? '*' : '(optional)'}
                </label>
                <input
                  id="sell-brand" data-listing-field="brand" aria-describedby={fieldErrors.brand ? "sell-brand-error" : undefined}
                  type="text"
                  maxLength={80}
                  value={brand}
                  onChange={e => setBrand(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.brand)}
                  placeholder={listingType === 'vehicle' ? 'Nissan, MG, BYD, Yadea…' : 'CATL, ABB, JK BMS…'}
                />
                {fieldErrors.brand && <p id="sell-brand-error" className="mp-field-error" aria-live="polite">{fieldErrors.brand}</p>}
              </div>

              <div className="mp-field">
                <label htmlFor="sell-model">Model (optional)</label>
                <input
                  id="sell-model"
                  type="text"
                  maxLength={80}
                  value={model}
                  onChange={e => setModel(e.target.value)}
                  placeholder={listingType === 'vehicle' ? 'Leaf, ZS EV, E8S…' : 'Terra AC 7kW…'}
                />
              </div>

              <div className="mp-field">
                <label htmlFor="sell-price">Price (PKR) *</label>
                <input
                  id="sell-price" data-listing-field="price" aria-describedby={fieldErrors.price ? "sell-price-error" : undefined}
                  type="number"
                  min={0}
                  step="any"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.price)}
                  placeholder="4500000"
                />
                {fieldErrors.price && <p id="sell-price-error" className="mp-field-error" aria-live="polite">{fieldErrors.price}</p>}
              </div>

              <div className="mp-field">
                <label htmlFor="sell-city">City *</label>
                <input
                  id="sell-city" data-listing-field="city" aria-describedby={fieldErrors.city ? "sell-city-error" : undefined}
                  type="text"
                  maxLength={100}
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.city)}
                  placeholder="Lahore"
                />
                {fieldErrors.city && <p id="sell-city-error" className="mp-field-error" aria-live="polite">{fieldErrors.city}</p>}
              </div>

              <div className="mp-field mp-field-full">
                <label htmlFor="sell-area">Area / Neighborhood (optional)</label>
                <input
                  id="sell-area"
                  type="text"
                  maxLength={120}
                  value={area}
                  onChange={e => setArea(e.target.value)}
                  placeholder="Gulberg III, DHA Phase 5, F-7…"
                />
              </div>

              <div className="mp-field mp-field-full">
                <label htmlFor="sell-description">Description *</label>
                <textarea
                  id="sell-description" data-listing-field="description" aria-describedby={fieldErrors.description ? "sell-description-error" : undefined}
                  rows={5}
                  maxLength={5000}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.description)}
                  placeholder="Describe condition, service history, included accessories, and pickup/inspection options (at least 20 characters)."
                />
                {fieldErrors.description && (
                  <p id="sell-description-error" className="mp-field-error" aria-live="polite">{fieldErrors.description}</p>
                )}
              </div>
            </div>
          </section>

          {/* Dynamic category specifications */}
          <section className="partner-panel">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 6 }}>
              2. Category-specific specifications
            </h2>
            <p className="small-note" style={{ marginTop: 0 }}>
              Fields marked with * are required to publish in this category. Irrelevant fields are omitted.
            </p>

            {specLoading ? (
              <LoadingState label="Loading category specification fields" />
            ) : specFields.length === 0 ? (
              <p className="small-note">Select a category above to configure specifications.</p>
            ) : (
              <div className="mp-form-grid">
                {specFields.map(field => {
                  const errKey = `spec_${field.key}`;
                  const value = specValues[field.key] ?? '';
                  return (
                    <div
                      key={field.key}
                      className={`mp-field ${field.key === 'compatibility' ? 'mp-field-full' : ''}`}
                    >
                      <label htmlFor={`spec-${field.key}`}>
                        {field.label}
                        {field.unit ? ` (${field.unit})` : ''}
                        {field.required ? ' *' : ''}
                      </label>
                      {field.options.length > 0 ? (
                        <select
                          id={`spec-${field.key}`} data-listing-field={errKey} aria-describedby={fieldErrors[errKey] ? `spec-${field.key}-error` : undefined}
                          value={value}
                          aria-invalid={Boolean(fieldErrors[errKey])}
                          onChange={e =>
                            setSpecValues(prev => ({ ...prev, [field.key]: e.target.value }))
                          }
                        >
                          <option value="">Select {field.label.toLowerCase()}…</option>
                          {field.options.map(opt => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'boolean' ? (
                        <select
                          id={`spec-${field.key}`} data-listing-field={errKey} aria-describedby={fieldErrors[errKey] ? `spec-${field.key}-error` : undefined}
                          value={value}
                          onChange={e =>
                            setSpecValues(prev => ({ ...prev, [field.key]: e.target.value }))
                          }
                        >
                          <option value="">Select…</option>
                          <option value="true">Yes</option>
                          <option value="false">No</option>
                        </select>
                      ) : (
                        <input
                          id={`spec-${field.key}`} data-listing-field={errKey} aria-describedby={fieldErrors[errKey] ? `spec-${field.key}-error` : undefined}
                          type={field.type === 'integer' || field.type === 'number' ? 'number' : 'text'}
                          min={field.min_value ?? undefined}
                          max={field.max_value ?? undefined}
                          step={field.type === 'number' ? 'any' : field.type === 'integer' ? '1' : undefined}
                          value={value}
                          aria-invalid={Boolean(fieldErrors[errKey])}
                          onChange={e =>
                            setSpecValues(prev => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={
                            field.key === 'compatibility'
                              ? 'e.g. Nissan Leaf ZE1, 48V–72V EV scooters, Type 2 chargers'
                              : undefined
                          }
                        />
                      )}
                      {field.key === 'battery_capacity_kwh' && (
                        <p className="small-note">Enter capacity in kWh. For example, 50,000 Wh is 50 kWh.</p>
                      )}
                      {fieldErrors[errKey] && (
                        <p id={`spec-${field.key}-error`} className="mp-field-error" aria-live="polite">{fieldErrors[errKey]}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Photos */}
          <section className="partner-panel">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 6 }}>3. Photographs</h2>
            <p className="small-note" style={{ marginTop: 0 }}>
              Upload up to {MAX_MARKETPLACE_LISTING_IMAGES} photos (JPEG, PNG, or WebP, max 5 MB each).
              At least 1 photo is required to publish live.
            </p>

            <div className="mp-upload-dropzone">
              <ImagePlus size={28} color="var(--green)" aria-hidden="true" />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                Select multiple photos for your listing
              </p>
              <label className="btn btn-outline">
                <Upload size={15} aria-hidden="true" />
                Choose photographs
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleFileSelection}
                />
              </label>
            </div>

            {(imageError || fieldErrors.images) && (
              <p className="mp-field-error" style={{ marginTop: 10 }}>
                {imageError || fieldErrors.images}
              </p>
            )}

            {(existingImages.length > 0 || queuedImages.length > 0) && (
              <div className="mp-preview-grid">
                {existingImages.map(img => {
                  const url = resolveListingImageUrl(img);
                  return (
                    <div key={`existing-${img.id}`} className="mp-preview-card">
                      {url ? (
                        <img src={url} alt={img.alt_text || 'Uploaded listing image'} />
                      ) : (
                        <div style={{ height: 110, display: 'grid', placeItems: 'center', fontSize: 11 }}>
                          Stored photo
                        </div>
                      )}
                      <div className="mp-preview-actions">
                        <button
                          type="button"
                          className="link-button"
                          style={{ padding: 0, minHeight: 28 }}
                          onClick={() => markExistingPrimary(img.id)}
                        >
                          <Star
                            size={12}
                            fill={img.is_primary ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                          {img.is_primary ? 'Primary' : 'Set primary'}
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-label="Delete photograph"
                          onClick={() => removeExistingImage(img.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {queuedImages.map(item => (
                  <div key={item.id} className="mp-preview-card">
                    <img src={item.previewUrl} alt={item.file.name} />
                    <div className="mp-preview-actions">
                      <button
                        type="button"
                        className="link-button"
                        style={{ padding: 0, minHeight: 28 }}
                        onClick={() => {
                          setQueuedImages(prev =>
                            prev.map(q => ({ ...q, isPrimary: q.id === item.id })),
                          );
                        }}
                      >
                        <Star
                          size={12}
                          fill={item.isPrimary ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                        {item.isPrimary ? 'Primary' : 'Make primary'}
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => removeQueuedImage(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Sticky Submission Summary */}
        <aside className="partner-panel" style={{ position: 'sticky', top: 96, display: 'grid', gap: 14 }}>
          <h2 style={{ fontSize: '1.15rem', margin: 0 }}>Publish checklist</h2>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--muted)', lineHeight: 1.9 }}>
            <li>Category &amp; pricing in PKR</li>
            <li>Required category specifications</li>
            <li>At least one photograph (JPEG, PNG, or WebP)</li>
          </ul>

          {uploadProgress && (
            <p role="status" className="small-note" style={{ margin: 0, color: 'var(--green)', fontWeight: 700 }}>
              {uploadProgress}
            </p>
          )}

          <button
            type="submit"
            className="btn btn-primary full"
            disabled={submittingMode !== null}
          >
            <Rocket size={16} aria-hidden="true" />
            {submittingMode === 'publish'
              ? 'Publishing listing…'
              : isEditing
                ? 'Save & keep active'
                : 'Publish listing'}
          </button>

          <button
            type="button"
            className="btn btn-outline full"
            disabled={submittingMode !== null}
            onClick={() => void submitListing(false)}
          >
            <Save size={16} aria-hidden="true" />
            {submittingMode === 'draft' ? 'Saving draft…' : 'Save as draft'}
          </button>
        </aside>
      </form>
    </section>
  );
}
