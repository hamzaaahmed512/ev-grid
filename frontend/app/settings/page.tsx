"use client";
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {Bell,ExternalLink,LockKeyhole,ShieldCheck,Trash2} from 'lucide-react';
import {useRouter} from 'next/navigation';
import {useAuth} from '@/lib/auth-context';
import PortalFrame from '@/components/PortalFrame';
import {ErrorNotice,LoadingState,PageHeading} from '@/components/Interface';

export default function SettingsPage(){
 const router=useRouter();
 const auth=useAuth();
 const [error,setError]=useState('');
 const [deleteOpen,setDeleteOpen]=useState(false),[deleteConfirmation,setDeleteConfirmation]=useState(''),[deleting,setDeleting]=useState(false);
 const deleteDialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(!deleteOpen)return;const previous=document.activeElement as HTMLElement|null;deleteDialog.current?.showModal();return()=>{deleteDialog.current?.close();previous?.focus()};},[deleteOpen]);
 const role=auth.roles[0];
 async function deleteAccount(event: FormEvent<HTMLFormElement>) {
   event.preventDefault();
   if (deleteConfirmation !== 'DELETE' || deleting) return;
   setDeleting(true);
   setError('');
   try {
     const response = await fetch('/api/account/delete', { method: 'POST' });
     const result = await response.json();
     if (!response.ok) throw new Error(result.error || 'Your account could not be deleted.');
     await auth.logout().catch(() => {});
     router.replace('/?account=deleted');
   } catch (cause) {
     setError((cause as Error).message);
     setDeleteOpen(false);
     setDeleting(false);
   }
 }
 return <PortalFrame title="Settings"><PageHeading eyebrow="YOUR EV GRID ACCOUNT" title="Settings" description="Manage security and account preferences."/>{auth.loading?<LoadingState label="Loading settings…"/>:<div className="ui-profile-main">{error&&<ErrorNotice message={error}/>}<section className="ui-form-panel" id="account-settings"><div className="ui-panel-heading"><span className="ui-panel-icon"><ShieldCheck size={21}/></span><div><h2>Security & preferences</h2><p>Simple controls for your account.</p></div></div><div className="ui-setting-row"><div><strong><LockKeyhole size={17}/>Account security</strong><p>{auth.session?.user.app_metadata?.provider==='google'?'Your password and sign-in security are managed by Google.':'Request a secure email link to update your password.'}</p></div>{auth.session?.user.app_metadata?.provider==='google'?<a className="btn btn-outline" href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Google security <ExternalLink size={14}/></a>:<Link className="btn btn-outline" href="/login?recovery=1">Reset password</Link>}</div><div className="ui-setting-row"><div><strong><Bell size={17}/>Your notifications</strong><p>Application decisions, booking changes and account activity.</p></div><Link className="btn btn-outline" href="/notifications">Open notifications</Link></div>{role==='driver'&&<div className="ui-setting-row"><div><strong><Trash2 size={17}/>Delete my account</strong><p>Remove your sign-in access. Historical bookings and charging records will be preserved.</p></div><button type="button" className="btn btn-danger" onClick={()=>{setDeleteConfirmation('');setDeleteOpen(true)}}><Trash2 size={16} aria-hidden="true"/>Delete account</button></div>}</section>{deleteOpen&&<dialog ref={deleteDialog} className="account-delete-backdrop" aria-labelledby="delete-account-title" onCancel={event=>{event.preventDefault();if(!deleting)setDeleteOpen(false)}}><div className="account-delete-dialog"><h2 id="delete-account-title">Delete your account?</h2><p>Your sign-in will be removed. Historical bookings and charging records will remain in EV Grid. This action cannot be undone.</p><form onSubmit={deleteAccount}><p id="delete-account-help">Please confirm that you want to remove your sign-in access.</p><label>Type DELETE to confirm<input autoFocus required aria-describedby="delete-account-help" autoComplete="off" value={deleteConfirmation} onChange={event=>setDeleteConfirmation(event.target.value)}/></label><div className="account-delete-actions"><button type="button" className="btn btn-outline" disabled={deleting} onClick={()=>setDeleteOpen(false)}>Keep account</button><button type="submit" className="btn btn-danger" disabled={deleting||deleteConfirmation!=='DELETE'}>{deleting?'Deleting…':'Delete my account'}</button></div></form></div></dialog>}</div>}</PortalFrame>;
}