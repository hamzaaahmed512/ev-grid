"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Camera, CheckCircle2, ChevronRight, LockKeyhole, Mail, MapPin, Phone, Settings, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { avatarSource } from '@/lib/navigation';
import { portalLabels } from '@/lib/portal-navigation';
import { createClient } from '@/lib/supabase/client';
import PortalFrame from '@/components/PortalFrame';
import { ErrorNotice, LoadingState } from '@/components/Interface';
import AvatarPicker from '@/components/AvatarPicker';
import { isPresetAvatar } from '@/lib/avatars';
import styles from './profile.module.css';

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 5 * 1024 * 1024;

export default function ProfilePage() {
  const auth = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [failedImage, setFailedImage] = useState<string>();
  const [removePhoto, setRemovePhoto] = useState(false);
  const [preset, setPreset] = useState('');
  const [upload, setUpload] = useState<File | null>(null);
  const photoField = useRef<HTMLInputElement>(null);
  const picture = avatarSource(auth.user?.profile_image_url);

  const reset = () => {
    if (!auth.user) return;
    setName(auth.user.name || '');
    setPhone(auth.user.phone || '');
    setCity(auth.user.city || '');
    setRemovePhoto(false);
    setUpload(null);
    if (photoField.current) photoField.current.value = '';
    setPreset(isPresetAvatar(auth.user.profile_image_url) ? auth.user.profile_image_url! : '');
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when the signed-in account changes
  useEffect(reset, [auth.user?.id]);

  // Preview a newly chosen photo before it is uploaded.
  const uploadPreview = useMemo(() => upload ? URL.createObjectURL(upload) : '', [upload]);
  useEffect(() => () => { if (uploadPreview) URL.revokeObjectURL(uploadPreview); }, [uploadPreview]);
  const preview = removePhoto ? '' : uploadPreview || preset || picture || '';

  const role = auth.roles[0];
  const label = role ? portalLabels[role] : 'Account under review';
  const initials = (name || auth.user?.name || 'EV').trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase();
  const provider = auth.session?.user.app_metadata?.provider === 'google' ? 'Google' : 'Email & password';
  const savedPreset = isPresetAvatar(auth.user?.profile_image_url) ? auth.user?.profile_image_url : '';
  const dirty = !!auth.user && (name !== (auth.user.name || '') || phone !== (auth.user.phone || '') || city !== (auth.user.city || '')
    || removePhoto || !!upload || preset !== (savedPreset || ''));

  const checklist = [
    { label: 'Full name', done: !!auth.user?.name?.trim() },
    { label: 'Mobile number', done: !!auth.user?.phone?.trim() },
    { label: 'City', done: !!auth.user?.city?.trim() },
    { label: 'Profile photo', done: !!picture },
  ];
  const complete = checklist.filter(item => item.done).length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    const userId = auth.user?.id;
    if (!userId || busy) return;

    const photo = removePhoto ? undefined : upload ?? undefined;
    if (photo && (!photoTypes.includes(photo.type) || !photo.size || photo.size > maxPhotoBytes)) {
      setError('Choose a JPEG, PNG or WebP image up to 5 MB.');
      return;
    }

    setBusy(true);
    try {
      const photos = createClient().storage.from('profile-photos');
      let photoUrl: string | null | undefined = removePhoto ? null : preset && preset !== picture ? preset : undefined;
      if (photo) {
        const path = `${userId}/${crypto.randomUUID()}`;
        const { error: uploadError } = await photos.upload(path, photo, { contentType: photo.type });
        if (uploadError) throw Error(`Your photo could not be uploaded. ${uploadError.message}`);
        photoUrl = photos.getPublicUrl(path).data.publicUrl;
      }

      const failure = await auth.updateProfile({
        name: name.trim(),
        phone: phone.trim() || null,
        city: city.trim() || null,
        profile_image_url: photoUrl,
      });
      if (failure) throw Error(failure);

      if (photoField.current) photoField.current.value = '';
      setUpload(null);
      setRemovePhoto(false);
      setSuccess('Your profile has been updated.');

      // Delete the previous upload only after the new profile is saved.
      const prefix = photos.getPublicUrl(`${userId}/`).data.publicUrl;
      const previousFile = picture?.startsWith(prefix) ? picture.slice(prefix.length) : '';
      if (photoUrl !== undefined && /^[0-9a-f-]{36}$/.test(previousFile)) {
        void photos.remove([`${userId}/${previousFile}`]).catch(() => {});
      }
    } catch (e) {
      setError((e as Error).message || 'Your changes could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const changed = () => setSuccess('');

  return <PortalFrame title="Profile">
    <div className={styles.page}>
      {auth.loading ? <LoadingState label="Loading your account…" variant="page" /> : <>
        <section className={styles.identity} aria-label="Your account">
          <div className={styles.avatar}>
            {preview && preview !== failedImage
              // eslint-disable-next-line @next/next/no-img-element -- user photo or preset avatar
              ? <img src={preview} alt="" onError={() => setFailedImage(preview)} />
              : <span>{initials}</span>}
          </div>
          <div className={styles.identityText}>
            <h1>{name.trim() || auth.user?.name || 'EV Grid member'}</h1>
            <p>{auth.user?.email}</p>
            <ul className={styles.chips}>
              <li><ShieldCheck size={14} aria-hidden="true" />{label}</li>
              <li>Member since {auth.user?.created_at ? new Date(auth.user.created_at).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' }) : '—'}</li>
              <li>Signs in with {provider}</li>
            </ul>
          </div>
          <div className={styles.progress}>
            <div className={styles.ring} style={{ ['--value' as string]: complete / checklist.length }} role="img" aria-label={`Profile ${complete} of ${checklist.length} complete`}>
              <strong>{Math.round(complete / checklist.length * 100)}%</strong>
            </div>
            <div>
              <strong>{complete === checklist.length ? 'Profile complete' : 'Complete your profile'}</strong>
              <ul className={styles.checklist}>
                {checklist.map(item => <li key={item.label} data-done={item.done || undefined}>
                  <CheckCircle2 size={14} aria-hidden="true" />{item.label}<span className="sr-only">{item.done ? ' added' : ' missing'}</span>
                </li>)}
              </ul>
            </div>
          </div>
        </section>

        {error && <ErrorNotice message={error} />}
        {success && <p className={styles.success} role="status"><CheckCircle2 size={18} aria-hidden="true" />{success}</p>}

        <form className={styles.layout} onSubmit={save} onReset={event => { event.preventDefault(); reset(); setError(''); }}>
          <fieldset disabled={busy} className={styles.column}>
            <section className={styles.card} aria-labelledby="details-title">
              <header className={styles.cardHeader}>
                <span className={styles.cardIcon}><UserRound size={19} aria-hidden="true" /></span>
                <div><h2 id="details-title">Personal details</h2><p>Hosts and station staff see these when you book.</p></div>
              </header>
              <div className={styles.fields}>
                <label className={styles.wide}><span>Full name</span>
                  <input autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={e => { setName(e.target.value); changed(); }} />
                </label>
                <label className={styles.wide}><span>Email address</span>
                  <span className={styles.locked}>
                    <Mail size={16} aria-hidden="true" />
                    <input type="email" autoComplete="email" readOnly value={auth.user?.email || ''} />
                    <LockKeyhole size={14} aria-hidden="true" />
                  </span>
                  <small>Managed by your sign-in provider and can&apos;t be changed here.</small>
                </label>
                <label><span>Mobile number</span>
                  <span className={styles.withIcon}><Phone size={16} aria-hidden="true" />
                    <input type="tel" autoComplete="tel" placeholder="+92 300 1234567" maxLength={30} value={phone} onChange={e => { setPhone(e.target.value); changed(); }} />
                  </span>
                </label>
                <label><span>City</span>
                  <span className={styles.withIcon}><MapPin size={16} aria-hidden="true" />
                    <input autoComplete="address-level2" placeholder="e.g. Lahore" maxLength={100} value={city} onChange={e => { setCity(e.target.value); changed(); }} />
                  </span>
                </label>
              </div>
            </section>

            <Link href="/settings" className={styles.settingsLink}>
              <span className={styles.cardIcon}><Settings size={19} aria-hidden="true" /></span>
              <span><strong>Password, notifications and account</strong><small>Manage these in Settings</small></span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </fieldset>

          <fieldset disabled={busy} className={styles.column}>
            <section className={styles.card} aria-labelledby="photo-title">
              <header className={styles.cardHeader}>
                <span className={styles.cardIcon}><Camera size={19} aria-hidden="true" /></span>
                <div><h2 id="photo-title">Profile photo</h2><p>Upload your own or pick an avatar.</p></div>
              </header>
              <div className={styles.photoActions}>
                <label className={styles.upload}>
                  <input ref={photoField} name="profilePhoto" type="file" accept={photoTypes.join(',')} aria-describedby="profile-photo-help"
                    onChange={event => { const file = event.target.files?.[0] ?? null; setUpload(file); setRemovePhoto(false); if (file) setPreset(''); setError(''); changed(); }} />
                  <Camera size={16} aria-hidden="true" />{upload ? 'Choose another photo' : 'Upload a photo'}
                </label>
                {(picture || upload || preset) && !removePhoto && <button type="button" className={styles.removePhoto}
                  onClick={() => { setRemovePhoto(true); setPreset(''); setUpload(null); if (photoField.current) photoField.current.value = ''; changed(); }}>
                  <Trash2 size={15} aria-hidden="true" />Remove photo
                </button>}
              </div>
              <small id="profile-photo-help" className={styles.help}>
                {upload ? `${upload.name} · ready to save` : 'JPEG, PNG or WebP, up to 5 MB. Anyone with the photo link can view it.'}
              </small>
              <AvatarPicker value={preset} onChange={src => { setPreset(src); setRemovePhoto(false); setUpload(null); if (photoField.current) photoField.current.value = ''; changed(); }} />
            </section>
          </fieldset>

          {dirty && <div className={styles.saveBar} role="region" aria-label="Unsaved changes">
            <span>You have unsaved changes</span>
            <div>
              <button type="reset" className={styles.secondary} disabled={busy}>Discard</button>
              <button type="submit" className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </div>}
        </form>
      </>}
    </div>
  </PortalFrame>;
}
