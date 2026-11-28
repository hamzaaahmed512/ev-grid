'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Building2, Menu, X } from 'lucide-react';

type Props = {
  active?: string;
  onNavigate?: (page: string) => void;
  onAuth?: (page: string) => void;
  businessAccess?: boolean;
};

export default function PublicSiteHeader({ active, onNavigate, onAuth, businessAccess = false }: Props) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigate = (page: string) => { setOpen(false); onNavigate?.(page); };
  const authenticate = (page: string) => { setOpen(false); onAuth?.(page); };

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('button,a')?.focus();
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    const outside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  const authActions = (mobile: boolean) => <>
    {businessAccess && <Link href="/business" className="btn btn-outline"><Building2 size={15}/> Business</Link>}
    {onAuth ? <>
      <button className={mobile ? 'btn btn-outline' : 'btn btn-ghost hide-mobile'} onClick={() => authenticate('Login')}>Log in</button>
      <button className="btn btn-primary" onClick={() => authenticate('Sign Up')}>Get started <ArrowRight size={16}/></button>
    </> : <>
      <Link className={mobile ? 'btn btn-outline' : 'btn btn-ghost hide-mobile'} href="/login">Log in</Link>
      <Link className="btn btn-primary" href="/login?signup=1">Get started <ArrowRight size={16}/></Link>
    </>}
  </>;

  return <>
    <a className="skip-link" href="#public-content">Skip to content</a>
    <header ref={header} className="public-header">
      <div className="container header-inner">
        <Link href="/" className="logo-button" onClick={onNavigate ? event => { event.preventDefault(); navigate('Home'); } : undefined}>
          <div className="brand"><Image src="/ev-grid-logo.webp" alt="EV Grid logo" width={47} height={33} sizes="47px" priority className="brand-symbol"/><div className="brand-words"><strong>EV Grid</strong></div></div>
        </Link>
        <nav ref={menu} id="public-navigation" aria-label="Main navigation" className={`public-links ${open ? 'open' : ''}`}>
          {['Home', 'Find Chargers', 'How It Works', 'About', 'Contact'].map(page => onNavigate
            ? <button key={page} className={active === page ? 'active' : ''} aria-current={active === page ? 'page' : undefined} onClick={() => navigate(page)}>{page}</button>
            : <Link key={page} className="public-nav-link" href={page === 'Home' ? '/' : `/?section=${encodeURIComponent(page)}`}>{page}</Link>)}
          <Link href="/become-a-partner" className={`public-nav-link collaborator-link ${active === 'Collaborator' ? 'active' : ''}`} aria-current={active === 'Collaborator' ? 'page' : undefined} onClick={() => setOpen(false)}>Become a Collaborator</Link>
          <div className="mobile-nav-actions">{authActions(true)}</div>
        </nav>
        <div className="header-actions">
          {authActions(false)}
          <button ref={trigger} className="icon-button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-controls="public-navigation" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? <X size={20}/> : <Menu size={20}/>}</button>
        </div>
      </div>
    </header>
  </>;
}
