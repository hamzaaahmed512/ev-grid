'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { readRoles, type AccountRole } from '@/lib/roles';
import { createClient } from '@/lib/supabase/client';
import { rememberWorkspace, workspaceDestinations } from '@/lib/workspace-preference';
const labels = { driver: 'Driver mode', host: 'Host mode', station_operator: 'Station operator mode', admin: 'Admin panel' };
export default function WorkspaceSwitcher({ current }: { current: AccountRole }) {
  const auth = useAuth(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [roles,setRoles]=useState<AccountRole[]>([]); const [loading,setLoading]=useState(true); const userId=auth.session?.user.id;
  useEffect(()=>{
    if(!userId){setRoles([]);setLoading(false);return;}
    let active=true;
    const refresh=async()=>{setLoading(true);try{const grants=await readRoles(createClient(),userId);if(active){setRoles(grants);setError('');}}catch(e){if(active){setRoles([]);setError((e as Error).message);}}finally{if(active)setLoading(false);}};
    refresh();window.addEventListener('focus',refresh);return()=>{active=false;window.removeEventListener('focus',refresh);};
  },[userId,current]);
  useEffect(() => { if (auth.user && roles.includes(current)) rememberWorkspace(auth.user.id, current); }, [auth.user, roles, current]);
  async function switchTo(role: AccountRole) {
    if (!auth.user) return;
    setBusy(true); setError('');
    try {
      const roles = await readRoles(createClient(), String(auth.user.id));
      if (!roles.includes(role)) throw new Error('This workspace is no longer available. Refresh your account.');
      rememberWorkspace(auth.user.id, role); window.location.assign(workspaceDestinations[role]);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <div className="workspace-switcher"><label><span className="sr-only">Switch workspace</span><select className="role-select" aria-label="Switch workspace" value={current} disabled={busy || loading || !!error} onChange={e => switchTo(e.target.value as AccountRole)}>{!roles.includes(current)&&<option value={current}>{labels[current]}</option>}{roles.filter(role => role in workspaceDestinations).map(role => <option value={role} key={role}>{labels[role]}</option>)}</select></label>{!loading && !error && !roles.includes('host') && !roles.includes('station_operator') && <Link href="/become-a-partner">Become a collaborator</Link>}{error && <small role="alert">{error}</small>}</div>;
}
