'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileUp,
  ImagePlus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { LoadingState } from '@/components/Interface';
import { useAuth } from '@/lib/auth-context';
import {
  resolveServiceMediaUrl,
  ServiceCategory,
  ServiceProviderProfile,
  ServiceProviderVerification,
  servicesApi,
  ServicesApiError,
  validateServiceMediaFile,
} from '@/lib/api/services';
import { ServicesAuthPrompt } from './ServicesShell';
import { phoneDigits, phoneInputProps } from '@/lib/phone';

const DISALLOWED_HOUSEHOLD_TERMS = [
  'plumbing',
  'plumber',
  'pipe leak',
  'sink repair',
  'drain cleaning',
  'household electrician',
  'home wiring',
  'house painting',
  'carpentry',
  'carpenter',
  'masonry',
  'general home repair',
  'hvac home',
  'roofing',
];

function hasHouseholdTerm(text: string): string | null {
  const lower = text.toLowerCase();
  return DISALLOWED_HOUSEHOLD_TERMS.find((term) => lower.includes(term)) || null;
}

export function ProviderRegisterView() {
  const { user, loading: authLoading } = useAuth();

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [existingProfile, setExistingProfile] = useState<ServiceProviderProfile | null>(null);
  const [verification, setVerification] = useState<ServiceProviderVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Application fields
  const [displayName, setDisplayName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [bio, setBio] = useState('');
  const [profileImageUrl, setProfileImageUrl] = useState('');
  const [yearsExperience, setYearsExperience] = useState('2');
  const [selectedCatIds, setSelectedCatIds] = useState<number[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [skills, setSkills] = useState<string[]>(['EV High-Voltage Safety', 'BMS Diagnostics']);
  const [certInput, setCertInput] = useState('');
  const [certifications, setCertifications] = useState<string[]>([]);
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [workshopAddress, setWorkshopAddress] = useState('');
  const [workshopHours, setWorkshopHours] = useState('Mon-Sat 09:00 - 18:00 PKT');
  const [offersWorkshop, setOffersWorkshop] = useState(true);
  const [offersOnsite, setOffersOnsite] = useState(false);
  const [portfolioImages, setPortfolioImages] = useState<string[]>([]);

  // Verification submission fields
  const [legalName, setLegalName] = useState('');
  const [businessRegNo, setBusinessRegNo] = useState('');
  const [identityDocPath, setIdentityDocPath] = useState('');
  const [businessDocPath, setBusinessDocPath] = useState('');
  const [certDocPath, setCertDocPath] = useState('');
  const [verifNotes, setVerifNotes] = useState('');
  const [submitVerifNow, setSubmitVerifNow] = useState(true);

  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadInitialState = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const cats = await servicesApi.listCategories();
      setCategories(cats);
      if (cats.length > 0 && selectedCatIds.length === 0) {
        setSelectedCatIds([cats[0].id]);
      }

      try {
        const myProfile = await servicesApi.getMyProfile();
        setExistingProfile(myProfile);
        try {
          const myVerif = await servicesApi.getMyVerification();
          setVerification(myVerif);
          setLegalName(myVerif.legal_name || '');
          setBusinessRegNo(myVerif.business_registration_number || '');
          setIdentityDocPath(myVerif.identity_document_path || '');
          setBusinessDocPath(myVerif.business_document_path || '');
          setCertDocPath(myVerif.certification_document_path || '');
          setVerifNotes(myVerif.notes || '');
        } catch {
          setVerification(null);
        }
      } catch (err) {
        if (err instanceof ServicesApiError && err.status === 404) {
          setExistingProfile(null);
          setContactEmail(user.email || '');
        } else {
          throw err;
        }
      }
    } catch (err) {
      setLoadError(
        err instanceof ServicesApiError
          ? err.message
          : 'Could not load EV service registration options.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedCatIds.length, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadInitialState();
    }
  }, [authLoading, loadInitialState, user]);

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fileErr = validateServiceMediaFile(file, false);
    if (fileErr) {
      setFormError(fileErr);
      return;
    }
    setUploadingField('avatar');
    setFormError(null);
    try {
      const path = await servicesApi.uploadServiceMediaImage(file, 'provider-avatars');
      setProfileImageUrl(path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload profile image.');
    } finally {
      setUploadingField(null);
    }
  }

  async function handlePortfolioUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingField('portfolio');
    setFormError(null);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, 8 - portfolioImages.length)) {
        const path = await servicesApi.uploadServiceMediaImage(file, 'provider-portfolio');
        uploaded.push(path);
      }
      setPortfolioImages((prev) => [...prev, ...uploaded].slice(0, 8));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload portfolio images.');
    } finally {
      setUploadingField(null);
    }
  }

  async function handleDocUpload(
    target: 'identity' | 'business' | 'cert',
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingField(target);
    setFormError(null);
    try {
      const path = await servicesApi.uploadVerificationDocument(file);
      if (target === 'identity') setIdentityDocPath(path);
      if (target === 'business') setBusinessDocPath(path);
      if (target === 'cert') setCertDocPath(path);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to upload document.');
    } finally {
      setUploadingField(null);
    }
  }

  function toggleCategory(catId: number) {
    setSelectedCatIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId],
    );
  }

  function addSkill() {
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    const bad = hasHouseholdTerm(trimmed);
    if (bad) {
      setFormError(`"${bad}" is outside EV Grid's EV-only services scope.`);
      return;
    }
    if (!skills.includes(trimmed)) setSkills((prev) => [...prev, trimmed]);
    setSkillInput('');
  }

  function addCertification() {
    const trimmed = certInput.trim();
    if (!trimmed) return;
    if (!certifications.includes(trimmed)) setCertifications((prev) => [...prev, trimmed]);
    setCertInput('');
  }

  async function handleSubmitApplication(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (!displayName.trim() || !city.trim()) {
      setFormError('Display name and city are required.');
      return;
    }
    if (selectedCatIds.length === 0) {
      setFormError('Select at least one EV technical specialization.');
      return;
    }
    if (!offersWorkshop && !offersOnsite) {
      setFormError('Enable workshop-based EV service, on-site EV service, or both.');
      return;
    }
    if (offersWorkshop && !workshopAddress.trim()) {
      setFormError('Workshop address is required when workshop-based service is enabled.');
      return;
    }
    const combinedText = `${displayName} ${businessName} ${bio} ${skills.join(' ')}`;
    const blockedTerm = hasHouseholdTerm(combinedText);
    if (blockedTerm) {
      setFormError(
        `EV Grid only accepts electric vehicle specialists. "${blockedTerm}" and household trades are not supported.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await servicesApi.applyAsProvider({
        display_name: displayName.trim(),
        business_name: businessName.trim() || null,
        bio: bio.trim() || null,
        profile_image_url: profileImageUrl.trim() || null,
        city: city.trim(),
        area: area.trim() || null,
        contact_phone: contactPhone.trim() || null,
        contact_email: contactEmail.trim() || null,
        years_experience: yearsExperience ? Number(yearsExperience) : null,
        skills,
        certifications,
        workshop_address: workshopAddress.trim() || null,
        workshop_hours: workshopHours.trim() || null,
        offers_workshop: offersWorkshop,
        offers_onsite: offersOnsite,
        portfolio_images: portfolioImages,
        specialization_ids: selectedCatIds,
        areas: [
          {
            city: city.trim(),
            area: area.trim() || null,
            radius_km: offersOnsite ? 25 : 10,
            is_primary: true,
          },
        ],
      });

      if (
        submitVerifNow &&
        (identityDocPath || businessDocPath || certDocPath || legalName.trim())
      ) {
        await servicesApi.upsertMyVerification({
          legal_name: legalName.trim() || displayName.trim(),
          business_registration_number: businessRegNo.trim() || null,
          identity_document_path: identityDocPath || null,
          business_document_path: businessDocPath || null,
          certification_document_path: certDocPath || null,
          notes: verifNotes.trim() || null,
        });
        if (identityDocPath || businessDocPath || certDocPath) {
          const submitted = await servicesApi.submitMyVerification();
          setVerification(submitted);
        }
      }

      setExistingProfile(created);
      setSuccessMsg('EV specialist application saved!');
      await loadInitialState();
    } catch (err) {
      setFormError(
        err instanceof ServicesApiError ? err.message : 'Unable to submit provider application.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateAndSubmitVerification(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);
    if (!identityDocPath && !businessDocPath && !certDocPath) {
      setFormError('Upload at least one verification document before submitting for review.');
      return;
    }
    setSubmitting(true);
    try {
      await servicesApi.upsertMyVerification({
        legal_name: legalName.trim() || existingProfile?.display_name || null,
        business_registration_number: businessRegNo.trim() || null,
        identity_document_path: identityDocPath || null,
        business_document_path: businessDocPath || null,
        certification_document_path: certDocPath || null,
        notes: verifNotes.trim() || null,
      });
      const submitted = await servicesApi.submitMyVerification();
      setVerification(submitted);
      setSuccessMsg('Verification documents submitted for admin review.');
      await loadInitialState();
    } catch (err) {
      setFormError(
        err instanceof ServicesApiError
          ? err.message
          : 'Could not submit verification documents.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <div className="mp-wrap" style={{ paddingTop: 32 }}>
        <LoadingState label="Checking your EV Grid session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <ServicesAuthPrompt
        title="Sign in to register as an EV Specialist"
        description="Only EV mechanics, battery technicians, motor specialists, charging engineers, and EV diagnostic workshops can apply."
        redirectPath="/services/register"
      />
    );
  }

  if (loading) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-skeleton-box" style={{ height: 140, marginBottom: 18 }} />
          <div className="mp-skeleton-box" style={{ height: 360 }} />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-state-card" role="alert">
            <h3>Registration unavailable</h3>
            <p>{loadError}</p>
            <button type="button" className="mp-btn-primary" onClick={() => void loadInitialState()}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Existing applicant view: shows exact verification status + document submission / dashboard link
  if (existingProfile) {
    const status = existingProfile.verification_status;
    return (
      <div className="mp-page">
        <div className="mp-wrap" style={{ maxWidth: 920 }}>
          <div className="mp-section-head" style={{ marginBottom: 16 }}>
            <div>
              <h1>EV Provider Verification Status</h1>
              <p>Track your application review and submit supporting EV credentials.</p>
            </div>
            <Link href="/services/dashboard" className="mp-btn-primary">
              Open Provider Dashboard
            </Link>
          </div>

          {successMsg ? (
            <div className="svc-status-alert is-verified" role="status">
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <CheckCircle2 size={18} />
                <span>{successMsg}</span>
              </div>
            </div>
          ) : null}

          {status === 'VERIFIED' ? (
            <div className="svc-status-alert is-verified">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <ShieldCheck size={22} />
                <div>
                  <strong>Approved &amp; Verified EV Specialist</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    {existingProfile.display_name} is verified and eligible to publish active EV
                    service packages in the public directory.
                  </p>
                </div>
              </div>
              <Link href={`/services/${existingProfile.id}`} className="mp-btn-outline">
                View public profile
              </Link>
            </div>
          ) : status === 'PENDING' ? (
            <div className="svc-status-alert is-pending">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <Clock size={22} />
                <div>
                  <strong>Verification Pending Review</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    Your application was submitted and is awaiting admin approval. You will not
                    appear as verified or publish public listings until approved.
                  </p>
                </div>
              </div>
            </div>
          ) : status === 'REJECTED' ? (
            <div className="svc-status-alert is-rejected">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <AlertTriangle size={22} />
                <div>
                  <strong>Application Rejected</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    {verification?.rejection_reason ||
                      'Your submission requires updated EV workshop or identity documentation.'}
                  </p>
                </div>
              </div>
            </div>
          ) : status === 'SUSPENDED' ? (
            <div className="svc-status-alert is-suspended">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <ShieldAlert size={22} />
                <div>
                  <strong>Provider Account Suspended</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    {verification?.rejection_reason ||
                      'Your EV specialist profile is currently suspended from public listings.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="svc-status-alert is-unverified">
              <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                <AlertTriangle size={22} />
                <div>
                  <strong>Draft Application — Verification Not Submitted</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    Upload your documents below and submit for review to unlock verified directory
                    placement.
                  </p>
                </div>
              </div>
            </div>
          )}

          {formError ? (
            <div className="svc-status-alert is-rejected" role="alert">
              <span>{formError}</span>
            </div>
          ) : null}

          <form className="svc-panel" onSubmit={handleUpdateAndSubmitVerification}>
            <h2>Verification Documents &amp; Credentials</h2>
            <p style={{ color: '#475569', fontSize: '0.9rem', marginBottom: 16 }}>
              Upload clear JPEG, PNG, WebP, or PDF documents (max 4 MB each). Verification stays
              separate from public listing data.
            </p>

            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="verif-legal-name">Legal or Workshop Owner Name</label>
                <input
                  id="verif-legal-name"
                  className="mp-input"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Full legal name"
                />
              </div>
              <div className="mp-field">
                <label htmlFor="verif-reg-no">Workshop / NTN / Registration No. (Optional)</label>
                <input
                  id="verif-reg-no"
                  className="mp-input"
                  value={businessRegNo}
                  onChange={(e) => setBusinessRegNo(e.target.value)}
                  placeholder="Optional business registration"
                />
              </div>
            </div>

            <div className="mp-form-grid" style={{ marginTop: 14 }}>
              <div className="mp-field">
                <label>CNIC / Identity Document</label>
                <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                  <FileUp size={15} />
                  <span>{uploadingField === 'identity' ? 'Uploading...' : 'Upload CNIC / ID'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    hidden
                    onChange={(e) => void handleDocUpload('identity', e)}
                  />
                </label>
                {identityDocPath ? (
                  <span style={{ fontSize: '0.78rem', color: '#047857' }}>Uploaded: {identityDocPath}</span>
                ) : null}
              </div>

              <div className="mp-field">
                <label>EV Training / High-Voltage Certification</label>
                <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                  <FileUp size={15} />
                  <span>{uploadingField === 'cert' ? 'Uploading...' : 'Upload EV Certificate'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    hidden
                    onChange={(e) => void handleDocUpload('cert', e)}
                  />
                </label>
                {certDocPath ? (
                  <span style={{ fontSize: '0.78rem', color: '#047857' }}>Uploaded: {certDocPath}</span>
                ) : null}
              </div>

              <div className="mp-field">
                <label>Workshop License / Proof (Optional)</label>
                <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                  <FileUp size={15} />
                  <span>{uploadingField === 'business' ? 'Uploading...' : 'Upload Workshop Doc'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    hidden
                    onChange={(e) => void handleDocUpload('business', e)}
                  />
                </label>
                {businessDocPath ? (
                  <span style={{ fontSize: '0.78rem', color: '#047857' }}>Uploaded: {businessDocPath}</span>
                ) : null}
              </div>
            </div>

            <div className="mp-field" style={{ marginTop: 14 }}>
              <label htmlFor="verif-notes">Notes for Verification Reviewer</label>
              <textarea
                id="verif-notes"
                className="mp-textarea"
                rows={3}
                value={verifNotes}
                onChange={(e) => setVerifNotes(e.target.value)}
                placeholder="Mention your EV diagnostic tools, OEM experience, or battery bench setup."
              />
            </div>

            {status !== 'VERIFIED' && status !== 'SUSPENDED' ? (
              <div style={{ display: 'flex', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
                <button type="submit" className="mp-btn-primary" disabled={submitting}>
                  {submitting ? 'Submitting...' : 'Submit for Verification Review'}
                </button>
                <Link href="/services/dashboard/profile" className="mp-btn-outline">
                  Edit Provider Profile
                </Link>
              </div>
            ) : null}
          </form>
        </div>
      </div>
    );
  }

  const avatarPreview = resolveServiceMediaUrl(profileImageUrl);

  return (
    <div className="mp-page">
      <div className="mp-wrap" style={{ maxWidth: 960 }}>
        <div className="mp-section-head" style={{ marginBottom: 16 }}>
          <div>
            <h1>Apply as an EV Service Provider</h1>
            <p>
              Register your EV garage or mobile EV technician practice. Household trades (plumbing,
              home wiring, general repairs) are strictly disallowed.
            </p>
          </div>
        </div>

        {formError ? (
          <div className="svc-status-alert is-rejected" role="alert">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <AlertTriangle size={18} />
              <span>{formError}</span>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmitApplication}>
          {/* 1. Personal & Workshop Identity */}
          <section className="svc-panel">
            <h2>1. Specialist &amp; Workshop Details</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16, flexWrap: 'wrap' }}>
              <div className="svc-avatar svc-avatar-lg">
                {avatarPreview ? (
                  <img src={avatarPreview} alt="Profile preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <span>EV</span>
                )}
              </div>
              <div>
                <label className="mp-btn-outline" style={{ cursor: 'pointer' }}>
                  <ImagePlus size={15} />
                  <span>{uploadingField === 'avatar' ? 'Uploading...' : 'Upload Profile / Logo Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => void handleAvatarUpload(e)}
                  />
                </label>
                <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                  JPEG, PNG, or WebP up to 5 MB.
                </p>
              </div>
            </div>

            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="apply-display-name">Technician or Workshop Name *</label>
                <input
                  id="apply-display-name" minLength={2} maxLength={120}
                  className="mp-input"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. PakEV Battery & Diagnostic Lab"
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-business-name">Legal / Workshop Brand Name</label>
                <input
                  id="apply-business-name" maxLength={160}
                  className="mp-input"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Optional workshop name"
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-experience">Years of EV Experience</label>
                <input
                  id="apply-experience"
                  className="mp-input"
                  type="number"
                  min={0}
                  max={60}
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(e.target.value)}
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-phone">Contact Phone</label>
                <input
                  id="apply-phone"
                  className="mp-input"
                  {...phoneInputProps}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(phoneDigits(e.target.value).slice(0, 11))}
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-email">Contact Email</label>
                <input
                  id="apply-email"
                  className="mp-input"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="mp-field" style={{ marginTop: 14 }}>
              <label htmlFor="apply-bio">Professional EV Biography</label>
              <textarea
                id="apply-bio" maxLength={2000}
                className="mp-textarea"
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Describe your EV models supported (BYD, MG, Tesla, electric bikes/scooters), diagnostic equipment, and high-voltage experience."
              />
            </div>
          </section>

          {/* 2. EV Specializations, Skills & Certifications */}
          <section className="svc-panel">
            <h2>2. EV Specializations, Skills &amp; Certifications</h2>
            <div className="mp-field" style={{ marginBottom: 16 }}>
              <label>Select EV Specializations * (Select all that apply)</label>
              <div className="svc-checkbox-grid">
                {categories.map((cat) => {
                  const selected = selectedCatIds.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`svc-checkbox-card${selected ? ' is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleCategory(cat.id)}
                      />
                      <div>
                        <strong>{cat.name}</strong>
                        {cat.description ? (
                          <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 2 }}>
                            {cat.description}
                          </div>
                        ) : null}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="apply-skill-input">EV Technical Skills</label>
                <div className="svc-tag-input-row">
                  <input
                    id="apply-skill-input"
                    className="mp-input"
                    value={skillInput}
                    onChange={(e) => setSkillInput(e.target.value)}
                    placeholder="e.g. LFP Cell Balancing, Inverter IGBT"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addSkill();
                      }
                    }}
                  />
                  <button type="button" className="mp-btn-outline" onClick={addSkill}>
                    <Plus size={15} />
                  </button>
                </div>
                <div className="svc-tag-list">
                  {skills.map((skill) => (
                    <span key={skill} className="svc-tag-pill">
                      <span>{skill}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${skill}`}
                        onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              <div className="mp-field">
                <label htmlFor="apply-cert-input">Certifications</label>
                <div className="svc-tag-input-row">
                  <input
                    id="apply-cert-input"
                    className="mp-input"
                    value={certInput}
                    onChange={(e) => setCertInput(e.target.value)}
                    placeholder="e.g. IMI Level 3 EV High Voltage"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCertification();
                      }
                    }}
                  />
                  <button type="button" className="mp-btn-outline" onClick={addCertification}>
                    <Plus size={15} />
                  </button>
                </div>
                <div className="svc-tag-list">
                  {certifications.map((cert) => (
                    <span key={cert} className="svc-tag-pill">
                      <span>{cert}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${cert}`}
                        onClick={() => setCertifications((prev) => prev.filter((c) => c !== cert))}
                      >
                        <X size={13} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 3. Workshop Location & Delivery Options */}
          <section className="svc-panel">
            <h2>3. Workshop Location &amp; Service Delivery</h2>
            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="apply-city">Primary City *</label>
                <input
                  id="apply-city" maxLength={100}
                  className="mp-input"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Lahore, Karachi, Islamabad..."
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-area">Neighborhood / Industrial Area</label>
                <input
                  id="apply-area" maxLength={120}
                  className="mp-input"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="DHA Phase 5, Gulberg, Korangi..."
                />
              </div>
            </div>

            <div className="svc-checkbox-grid" style={{ marginTop: 14 }}>
              <label className={`svc-checkbox-card${offersWorkshop ? ' is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={offersWorkshop}
                  onChange={(e) => setOffersWorkshop(e.target.checked)}
                />
                <div>
                  <strong>Workshop-Based EV Service</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Drivers visit your equipped EV bay.
                  </div>
                </div>
              </label>

              <label className={`svc-checkbox-card${offersOnsite ? ' is-selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={offersOnsite}
                  onChange={(e) => setOffersOnsite(e.target.checked)}
                />
                <div>
                  <strong>On-Site Mobile EV Repair</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Mobile diagnostics, 12V/HV assistance, or EV charger installation.
                  </div>
                </div>
              </label>
            </div>

            <div className="mp-form-grid" style={{ marginTop: 14 }}>
              <div className="mp-field">
                <label htmlFor="apply-address">
                  Workshop Address {offersWorkshop ? '*' : '(Optional)'}
                </label>
                <input
                  id="apply-address" required={offersWorkshop} maxLength={500}
                  className="mp-input"
                  value={workshopAddress}
                  onChange={(e) => setWorkshopAddress(e.target.value)}
                  placeholder="Plot / Street / Sector"
                />
              </div>
              <div className="mp-field">
                <label htmlFor="apply-hours">Workshop Hours</label>
                <input
                  id="apply-hours" maxLength={200}
                  className="mp-input"
                  value={workshopHours}
                  onChange={(e) => setWorkshopHours(e.target.value)}
                />
              </div>
            </div>
          </section>

          {/* 4. Portfolio & Verification Documents */}
          <section className="svc-panel">
            <h2>4. Portfolio &amp; Verification Submission</h2>
            <div className="mp-field" style={{ marginBottom: 16 }}>
              <label>Workshop / Diagnostic Bay Portfolio (Up to 8 photos)</label>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="mp-btn-outline" style={{ cursor: 'pointer' }}>
                  <ImagePlus size={15} />
                  <span>{uploadingField === 'portfolio' ? 'Uploading...' : 'Add Portfolio Photos'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(e) => void handlePortfolioUpload(e)}
                  />
                </label>
              </div>
              {portfolioImages.length > 0 ? (
                <div className="svc-portfolio-grid" style={{ marginTop: 12 }}>
                  {portfolioImages.map((img, idx) => {
                    const url = resolveServiceMediaUrl(img);
                    return (
                      <div key={img} className="svc-portfolio-tile" style={{ position: 'relative' }}>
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
                            borderRadius: 999,
                            border: 'none',
                            background: 'rgba(15,23,42,0.75)',
                            color: '#ffffff',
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

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 600,
                fontSize: '0.9rem',
                marginBottom: 12,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={submitVerifNow}
                onChange={(e) => setSubmitVerifNow(e.target.checked)}
              />
              <span>Submit identity / EV certification documents for verification review immediately</span>
            </label>

            {submitVerifNow ? (
              <div className="mp-form-grid">
                <div className="mp-field">
                  <label htmlFor="apply-legal-name">Legal Full Name</label>
                  <input
                    id="apply-legal-name"
                    className="mp-input"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                  />
                </div>
                <div className="mp-field">
                  <label>Identity Document (CNIC / Passport)</label>
                  <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                    <FileUp size={15} />
                    <span>{uploadingField === 'identity' ? 'Uploading...' : 'Upload CNIC'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      hidden
                      onChange={(e) => void handleDocUpload('identity', e)}
                    />
                  </label>
                  {identityDocPath ? (
                    <span style={{ fontSize: '0.78rem', color: '#047857' }}>Uploaded: {identityDocPath}</span>
                  ) : null}
                </div>
                <div className="mp-field">
                  <label>EV Certification Document</label>
                  <label className="mp-btn-outline" style={{ cursor: 'pointer', width: 'fit-content' }}>
                    <FileUp size={15} />
                    <span>{uploadingField === 'cert' ? 'Uploading...' : 'Upload Certificate'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      hidden
                      onChange={(e) => void handleDocUpload('cert', e)}
                    />
                  </label>
                  {certDocPath ? (
                    <span style={{ fontSize: '0.78rem', color: '#047857' }}>Uploaded: {certDocPath}</span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Link href="/services" className="mp-btn-outline">
              Cancel
            </Link>
            <button type="submit" className="mp-btn-primary" disabled={submitting}>
              {submitting ? 'Submitting Application...' : 'Submit EV Provider Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
