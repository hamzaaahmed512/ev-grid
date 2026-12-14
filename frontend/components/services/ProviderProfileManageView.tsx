'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  resolveServiceMediaUrl,
  ServiceCategory,
  ServiceProviderProfile,
  servicesApi,
  ServicesApiError,
  validateServiceMediaFile,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';
import { phoneDigits, phoneInputProps, toLocalPhone } from '@/lib/phone';

function ProfileEditorForm({
  profile,
  onSaved,
}: {
  profile: ServiceProviderProfile;
  onSaved: () => Promise<void>;
}) {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [businessName, setBusinessName] = useState(profile.business_name || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [profileImageUrl, setProfileImageUrl] = useState(profile.profile_image_url || '');
  const [yearsExperience, setYearsExperience] = useState(
    profile.years_experience != null ? String(profile.years_experience) : '',
  );
  const [city, setCity] = useState(profile.city);
  const [area, setArea] = useState(profile.area || '');
  const [contactPhone, setContactPhone] = useState(toLocalPhone(profile.contact_phone));
  const [contactEmail, setContactEmail] = useState(profile.contact_email || '');
  const [website, setWebsite] = useState(profile.website || '');
  const [workshopAddress, setWorkshopAddress] = useState(profile.workshop_address || '');
  const [workshopHours, setWorkshopHours] = useState(profile.workshop_hours || '');
  const [offersWorkshop, setOffersWorkshop] = useState(profile.offers_workshop);
  const [offersOnsite, setOffersOnsite] = useState(profile.offers_onsite);
  const [selectedCatIds, setSelectedCatIds] = useState<number[]>(
    profile.specializations.map((c) => c.id),
  );
  const [skills, setSkills] = useState<string[]>(profile.skills || []);
  const [skillInput, setSkillInput] = useState('');
  const [certifications, setCertifications] = useState<string[]>(profile.certifications || []);
  const [certInput, setCertInput] = useState('');
  const [portfolioImages, setPortfolioImages] = useState<string[]>(profile.portfolio_images || []);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    servicesApi.listCategories().then(setCategories).catch(() => {});
  }, []);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateServiceMediaFile(file, false);
    if (err) {
      setError(err);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const path = await servicesApi.uploadServiceMediaImage(file, 'provider-avatars');
      setProfileImageUrl(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploading(false);
    }
  }

  async function handlePortfolioUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    setError(null);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, 8 - portfolioImages.length)) {
        const path = await servicesApi.uploadServiceMediaImage(file, 'provider-portfolio');
        uploaded.push(path);
      }
      setPortfolioImages((prev) => [...prev, ...uploaded].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload portfolio images.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);
    if (!offersWorkshop && !offersOnsite) {
      setError('Select workshop-based service, on-site EV service, or both.');
      return;
    }
    if (selectedCatIds.length === 0) {
      setError('Select at least one EV specialization.');
      return;
    }

    setSaving(true);
    try {
      await servicesApi.updateMyProfile({
        display_name: displayName.trim(),
        business_name: businessName.trim() || null,
        bio: bio.trim() || null,
        profile_image_url: profileImageUrl.trim() || null,
        years_experience: yearsExperience ? Number(yearsExperience) : null,
        city: city.trim(),
        area: area.trim() || null,
        contact_phone: contactPhone.trim() || null,
        contact_email: contactEmail.trim() || null,
        website: website.trim() || null,
        workshop_address: workshopAddress.trim() || null,
        workshop_hours: workshopHours.trim() || null,
        offers_workshop: offersWorkshop,
        offers_onsite: offersOnsite,
        specialization_ids: selectedCatIds,
        skills,
        certifications,
        portfolio_images: portfolioImages,
      });
      await onSaved();
      setSavedMsg('EV provider profile updated successfully.');
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  }

  const avatarUrl = resolveServiceMediaUrl(profileImageUrl);

  return (
    <form onSubmit={handleSave} className="svc-panel">
      <h2>Edit EV Specialist Profile</h2>
      {error ? (
        <div className="svc-status-alert is-rejected" role="alert">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        </div>
      ) : null}
      {savedMsg ? (
        <div className="svc-status-alert is-verified" role="status">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <CheckCircle2 size={18} />
            <span>{savedMsg}</span>
          </div>
        </div>
      ) : null}

      <div style={{ display: 'flex', gap: 16, alignItems: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
        <div className="svc-avatar svc-avatar-lg">
          {avatarUrl ? (
            <img src={avatarUrl} alt={displayName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <span>{displayName.slice(0, 2).toUpperCase() || 'EV'}</span>
          )}
        </div>
        <label className="mp-btn-outline" style={{ cursor: 'pointer' }}>
          <ImagePlus size={15} />
          <span>{uploading ? 'Uploading...' : 'Change profile photo'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => void handleAvatarUpload(e)}
          />
        </label>
      </div>

      <div className="mp-form-grid">
        <div className="mp-field">
          <label htmlFor="prof-display-name">Display Name *</label>
          <input
            id="prof-display-name"
            className="mp-input"
            required
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-business-name">Workshop / Brand Name</label>
          <input
            id="prof-business-name"
            className="mp-input"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-exp">Years of EV Experience</label>
          <input
            id="prof-exp"
            className="mp-input"
            type="number"
            min={0}
            max={60}
            value={yearsExperience}
            onChange={(e) => setYearsExperience(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-city">City *</label>
          <input
            id="prof-city"
            className="mp-input"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-area">Area / Sector</label>
          <input
            id="prof-area"
            className="mp-input"
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-phone">Contact Phone</label>
          <input
            id="prof-phone"
            className="mp-input"
            {...phoneInputProps}
            value={contactPhone}
            onChange={(e) => setContactPhone(phoneDigits(e.target.value).slice(0, 11))}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-email">Contact Email</label>
          <input
            id="prof-email"
            className="mp-input"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-website">Website</label>
          <input
            id="prof-website"
            className="mp-input"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-address">Workshop Address</label>
          <input
            id="prof-address"
            className="mp-input"
            value={workshopAddress}
            onChange={(e) => setWorkshopAddress(e.target.value)}
          />
        </div>
        <div className="mp-field">
          <label htmlFor="prof-hours">Workshop Hours</label>
          <input
            id="prof-hours"
            className="mp-input"
            value={workshopHours}
            onChange={(e) => setWorkshopHours(e.target.value)}
          />
        </div>
      </div>

      <div className="mp-field" style={{ marginTop: 14 }}>
        <label htmlFor="prof-bio">Biography</label>
        <textarea
          id="prof-bio"
          className="mp-textarea"
          rows={4}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
        />
      </div>

      <div className="svc-checkbox-grid" style={{ marginTop: 14 }}>
        <label className={`svc-checkbox-card${offersWorkshop ? ' is-selected' : ''}`}>
          <input
            type="checkbox"
            checked={offersWorkshop}
            onChange={(e) => setOffersWorkshop(e.target.checked)}
          />
          <span>Workshop-based EV service</span>
        </label>
        <label className={`svc-checkbox-card${offersOnsite ? ' is-selected' : ''}`}>
          <input
            type="checkbox"
            checked={offersOnsite}
            onChange={(e) => setOffersOnsite(e.target.checked)}
          />
          <span>On-site mobile EV service</span>
        </label>
      </div>

      {categories.length > 0 ? (
        <div className="mp-field" style={{ marginTop: 16 }}>
          <label>EV Specializations *</label>
          <div className="svc-checkbox-grid">
            {categories.map((cat) => {
              const selected = selectedCatIds.includes(cat.id);
              return (
                <label key={cat.id} className={`svc-checkbox-card${selected ? ' is-selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() =>
                      setSelectedCatIds((prev) =>
                        prev.includes(cat.id)
                          ? prev.filter((id) => id !== cat.id)
                          : [...prev, cat.id],
                      )
                    }
                  />
                  <span>{cat.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mp-form-grid" style={{ marginTop: 16 }}>
        <div className="mp-field">
          <label>EV Skills</label>
          <div className="svc-tag-input-row">
            <input
              className="mp-input"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              placeholder="Add EV skill"
            />
            <button
              type="button"
              className="mp-btn-outline"
              onClick={() => {
                const v = skillInput.trim();
                if (v && !skills.includes(v)) setSkills((prev) => [...prev, v]);
                setSkillInput('');
              }}
            >
              <Plus size={15} />
            </button>
          </div>
          <div className="svc-tag-list">
            {skills.map((s) => (
              <span key={s} className="svc-tag-pill">
                <span>{s}</span>
                <button
                  type="button"
                  onClick={() => setSkills((prev) => prev.filter((x) => x !== s))}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="mp-field">
          <label>Certifications</label>
          <div className="svc-tag-input-row">
            <input
              className="mp-input"
              value={certInput}
              onChange={(e) => setCertInput(e.target.value)}
              placeholder="Add EV certification"
            />
            <button
              type="button"
              className="mp-btn-outline"
              onClick={() => {
                const v = certInput.trim();
                if (v && !certifications.includes(v)) setCertifications((prev) => [...prev, v]);
                setCertInput('');
              }}
            >
              <Plus size={15} />
            </button>
          </div>
          <div className="svc-tag-list">
            {certifications.map((c) => (
              <span key={c} className="svc-tag-pill">
                <span>{c}</span>
                <button
                  type="button"
                  onClick={() => setCertifications((prev) => prev.filter((x) => x !== c))}
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mp-field" style={{ marginTop: 16 }}>
        <label>Portfolio Gallery</label>
        <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
          <ImagePlus size={15} />
          <span>{uploading ? 'Uploading...' : 'Add portfolio images'}</span>
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => void handlePortfolioUpload(e)}
          />
        </label>
        {portfolioImages.length > 0 ? (
          <div className="svc-portfolio-grid" style={{ marginTop: 10 }}>
            {portfolioImages.map((img, idx) => {
              const url = resolveServiceMediaUrl(img);
              return (
                <div key={`${img}-${idx}`} className="svc-portfolio-tile" style={{ position: 'relative' }}>
                  {url ? <img src={url} alt={`Portfolio ${idx + 1}`} /> : null}
                  <button
                    type="button"
                    aria-label="Remove portfolio photo"
                    onClick={() =>
                      setPortfolioImages((prev) => prev.filter((_, i) => i !== idx))
                    }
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

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <button type="submit" className="mp-btn-primary" disabled={saving}>
          {saving ? 'Saving changes...' : 'Save EV Profile'}
        </button>
      </div>
    </form>
  );
}

export function ProviderProfileManageView() {
  return (
    <ProviderDashboardLayout
      title="Provider Profile & Credentials"
      subtitle="Keep your EV specializations, workshop details, and certifications accurate."
    >
      {({ profile, refresh }) => <ProfileEditorForm profile={profile} onSaved={refresh} />}
    </ProviderDashboardLayout>
  );
}
