"use client";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {Bell,CheckCircle2,ExternalLink,LockKeyhole,Mail,Save,ShieldCheck,UserRound} from 'lucide-react';
import {useAuth} from '@/lib/auth-context';
import {avatarSource} from '@/lib/navigation';
import {portalLabels} from '@/lib/portal-navigation';
import {createClient} from '@/lib/supabase/client';
import PortalFrame from '@/components/PortalFrame';
import {ErrorNotice,LoadingState,PageHeading} from '@/components/Interface';
import AvatarPicker from '@/components/AvatarPicker';
import {isPresetAvatar} from '@/lib/avatars';

const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxPhotoBytes = 5 * 1024 * 1024;

export default function ProfilePage(){
 const auth=useAuth();const [name,setName]=useState(''),[phone,setPhone]=useState(''),[city,setCity]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
 const [failedImage, setFailedImage] = useState<string>();
 const [removePhoto, setRemovePhoto] = useState(false);
 const [preset, setPreset] = useState('');
 const photoField = useRef<HTMLInputElement>(null);
 const picture = avatarSource(auth.user?.profile_image_url);
 useEffect(()=>{if(auth.user){setName(auth.user.name||'');setPhone(auth.user.phone||'');setCity(auth.user.city||'');setRemovePhoto(false);setPreset(isPresetAvatar(auth.user.profile_image_url)?auth.user.profile_image_url!:'');}},[auth.user?.id]);
 const role=auth.roles[0],label=role?portalLabels[role]:'Account under review',initials=(auth.user?.name||'EV').trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase();
 async function save(event: FormEvent<HTMLFormElement>) {
   event.preventDefault();
   setError('');
   setSuccess('');
   const userId = auth.user?.id;
   if (!userId || busy) return;

   const photoInput = event.currentTarget.elements.namedItem('profilePhoto') as HTMLInputElement;
   const photo = removePhoto ? undefined : photoInput.files?.[0];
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
       const {error: uploadError} = await photos.upload(path, photo, {contentType: photo.type});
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

     photoInput.value = '';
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
 return <PortalFrame title="Account settings"><PageHeading eyebrow="YOUR EV GRID ACCOUNT" title="Profile & settings" description="Keep your details current and manage your account in one place."/>{auth.loading?<LoadingState label="Loading your account…"/>:<div className="ui-profile-layout"><aside className="ui-profile-summary"><div className="ui-profile-avatar">{picture && picture !== failedImage ? <img src={picture} alt="Your profile" onError={() => setFailedImage(picture)}/>:initials}</div><h2>{auth.user?.name||'EV Grid member'}</h2><p>{auth.user?.email}</p><span className="ui-profile-role"><ShieldCheck size={15}/>{label}</span><div className="ui-profile-metadata"><span>Member since<strong>{auth.user?.created_at?new Date(auth.user.created_at).toLocaleDateString('en-PK',{month:'long',year:'numeric'}):'—'}</strong></span><span>Sign-in method<strong>{auth.session?.user.app_metadata?.provider==='google'?'Google':'Email & password'}</strong></span></div><p className="ui-muted">Your account opens only its assigned portal.</p></aside><div className="ui-profile-main">{error&&<ErrorNotice message={error}/>} {success&&<div className="ui-notice success" role="status"><CheckCircle2 size={18}/>{success}</div>}<form id="personal-information" className="ui-form-panel" onSubmit={save}><div className="ui-panel-heading"><span className="ui-panel-icon"><UserRound size={21}/></span><div><h2>Personal information</h2><p>The details you use across EV Grid.</p></div></div><fieldset disabled={busy}><div className="ui-form-grid"><label>Full name<input autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={e=>{setName(e.target.value);setSuccess('');}}/></label><label>Email address<div className="ui-readonly-field"><Mail size={16}/><input type="email" autoComplete="email" readOnly value={auth.user?.email||''}/><LockKeyhole size={14}/></div><small>Your email is managed by your sign-in provider.</small></label><label>Phone number<input type="tel" autoComplete="tel" placeholder="e.g. +92 300 1234567" maxLength={30} value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>City<input autoComplete="address-level2" placeholder="e.g. Lahore" maxLength={100} value={city} onChange={e=>setCity(e.target.value)}/></label><label className="ui-field-wide">
  Profile photo
  <input ref={photoField} name="profilePhoto" type="file" accept={photoTypes.join(',')} aria-describedby="profile-photo-help" onChange={event => { setRemovePhoto(false); if (event.target.files?.length) setPreset(''); setError(''); setSuccess(''); }}/>
  <small id="profile-photo-help">JPEG, PNG or WebP, up to 5 MB. Anyone with the photo link can view it.</small>
</label>
<div className="ui-field-wide">
  <AvatarPicker value={preset} onChange={src => { setPreset(src); setRemovePhoto(false); if (photoField.current) photoField.current.value = ''; setSuccess(''); }}/>
</div>
{picture && <label className="ui-field-wide ui-photo-remove">
  <input type="checkbox" checked={removePhoto} onChange={e => { setRemovePhoto(e.target.checked); if (e.target.checked) setPreset(''); setSuccess(''); }}/>
  Remove current photo
</label>}</div><div className="ui-form-footer"><span>Only your account details will change.</span><button className="btn btn-primary" disabled={busy}><Save size={16}/>{busy?'Saving…':'Save changes'}</button></div></fieldset></form><section className="ui-form-panel" id="account-settings"><div className="ui-panel-heading"><span className="ui-panel-icon"><ShieldCheck size={21}/></span><div><h2>Security & preferences</h2><p>Simple controls for your account.</p></div></div><div className="ui-setting-row"><div><strong><LockKeyhole size={17}/>Account security</strong><p>{auth.session?.user.app_metadata?.provider==='google'?'Your password and sign-in security are managed by Google.':'Request a secure email link to update your password.'}</p></div>{auth.session?.user.app_metadata?.provider==='google'?<a className="btn btn-outline" href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Google security <ExternalLink size={14}/></a>:<Link className="btn btn-outline" href="/login?recovery=1">Reset password</Link>}</div><div className="ui-setting-row"><div><strong><Bell size={17}/>Your notifications</strong><p>Application decisions, booking changes and account activity.</p></div><Link className="btn btn-outline" href="/notifications">Open notifications</Link></div></section></div></div>}</PortalFrame>;
}
