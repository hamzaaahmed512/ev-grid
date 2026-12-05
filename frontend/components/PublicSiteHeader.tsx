'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  FileCheck2,
  Heart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Newspaper,
  Settings,
  Store,
  UserRound,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { portalRole } from '@/lib/roles';
import { useAuth } from '@/lib/auth-context';
import { useAudience } from '@/lib/use-audience';
import {
  authorizedDashboards,
  avatarSource,
  dashboardDestination,
  type NavigationData,
} from '@/lib/navigation';
import { preferredWorkspace } from '@/lib/workspace-preference';

type Props = {
  active?: string;
  onNavigate?: (page: string) => void;
  onAuth?: (page: string) => void;
  businessAccess?: boolean;
};
type Panel = 'partner' | 'profile' | 'notifications';

const focusable = (root?: HTMLElement | null) =>
  Array.from(
    root?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),summary,[tabindex="0"]') ||
      [],
  ).filter(
    (element) =>
      !element.closest('[inert]') &&
      getComputedStyle(element).visibility !== 'hidden' &&
      element.getClientRects().length > 0,
  );

export default function PublicSiteHeader({ active, onNavigate, onAuth }: Props) {
  const auth = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [audience, setAudience] = useAudience();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [accountState, setAccount] = useState<NavigationData | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [error, setError] = useState('');
  const [preferred, setPreferred] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, shown: false });

  const header = useRef<HTMLElement>(null);
  const links = useRef<HTMLElement>(null);
  const mobilePanel = useRef<HTMLDivElement>(null);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const panels = useRef<Partial<Record<Panel, HTMLDivElement | null>>>({});
  const triggers = useRef<Partial<Record<Panel, HTMLButtonElement | null>>>({});
  const focusEdge = useRef<'first' | 'last'>('first');
  const requestNumber = useRef(0);
  const lastFetchedAt = useRef(0);

  const id = useId();
  const userId = auth.session?.user.id;
  const account = accountState?.userId === userId ? accountState : null;
  const accountRole = portalRole(account?.roles || (auth.rolesError ? [] : auth.roles));
  const roles = accountRole ? [accountRole] : [];
  const dashboards = authorizedDashboards(roles);
  const dashboard = dashboardDestination(roles, preferred);
  const applicant = !!account?.applicationCount;
  const name = typeof auth.user?.name === 'string' ? auth.user.name : 'EV Grid member';
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || 'EV';
  const picture = avatarSource(auth.user?.profile_image_url);

  const selected =
    panel === 'partner' ||
    active === 'Collaborator' ||
    /^\/(?:become-a-partner|collaborator|register|partner-policy)/.test(pathname)
      ? 'Partner'
      : active ||
        (pathname.startsWith('/marketplace')
          ? 'Marketplace'
          : pathname.startsWith('/services')
            ? 'Services'
            : pathname === '/'
              ? 'Home'
              : '');
  const isHome = pathname === '/' && selected === 'Home';

  const closeAll = useCallback(() => {
    setPanel(null);
    setMobileOpen(false);
  }, []);

  const loadAccount = useCallback(async () => {
    if (!userId) return;
    lastFetchedAt.current = Date.now();
    const request = ++requestNumber.current;
    setAccountLoading(true);
    setError('');
    try {
      const response = await fetch('/api/navigation', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Account links could not be loaded.');
      if (request === requestNumber.current && result.userId === userId) {
        setAccount(result);
        setPreferred(preferredWorkspace(userId, result.roles));
      }
    } catch (cause) {
      if (request === requestNumber.current) setError((cause as Error).message);
    } finally {
      if (request === requestNumber.current) setAccountLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setAccount(null);
    setError('');
    setPreferred(null);
    lastFetchedAt.current = 0;
    if (!userId) {
      requestNumber.current++;
      setAccountLoading(false);
      return;
    }
    const onFocus = () => {
      if (Date.now() - lastFetchedAt.current >= 30_000) loadAccount();
    };
    loadAccount();
    window.addEventListener('focus', onFocus);
    window.addEventListener('ev-notifications-changed', loadAccount);
    return () => {
      requestNumber.current++;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('ev-notifications-changed', loadAccount);
    };
  }, [userId, loadAccount]);

  useEffect(() => {
    setImageFailed(false);
  }, [picture]);

  useEffect(() => {
    closeAll();
  }, [pathname, userId, closeAll]);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  useEffect(() => {
    if (!links.current) return;
    const update = () => {
      const item = links.current?.querySelector<HTMLElement>('[data-active="true"]');
      if (!item || !links.current || !links.current.getClientRects().length) {
        setIndicator((previous) => (previous.shown ? { ...previous, shown: false } : previous));
        return;
      }
      const itemRect = item.getBoundingClientRect();
      const navRect = links.current.getBoundingClientRect();
      const next = {
        left: Math.round((itemRect.left - navRect.left) * 10) / 10,
        width: Math.round(itemRect.width * 10) / 10,
        shown: true,
      };
      setIndicator((previous) =>
        previous.left === next.left && previous.width === next.width && previous.shown
          ? previous
          : next,
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(links.current);
    links.current.querySelectorAll<HTMLElement>('.ev-nav-link').forEach((item) => observer.observe(item));
    update();
    return () => observer.disconnect();
  }, [selected, audience]);

  useEffect(() => {
    if (!header.current) return;
    const observer = new ResizeObserver(() => {
      if (!header.current) return;
      const style = getComputedStyle(header.current);
      const width =
        header.current.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (width >= 76 * parseFloat(getComputedStyle(document.documentElement).fontSize)) {
        setMobileOpen(false);
      } else {
        setPanel(null);
      }
    });
    observer.observe(header.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!panel) return;
    const frame = requestAnimationFrame(() => {
      const items = focusable(panels.current[panel]);
      (focusEdge.current === 'last' ? items[items.length - 1] : items[0])?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [panel]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousPadding = document.body.style.paddingRight;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    document.documentElement.classList.add('ev-menu-is-open');
    if (gap > 0) {
      document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + gap}px`;
    }
    const background = [
      document.getElementById('public-content'),
      document.querySelector<HTMLElement>('[data-public-secondary-nav]'),
      document.querySelector<HTMLElement>('.ev-editorial-footer'),
    ].filter((item): item is HTMLElement => !!item);
    const inertValues = background.map((item) => item.inert);
    background.forEach((item) => {
      item.inert = true;
    });
    const frame = requestAnimationFrame(() => focusable(mobilePanel.current)[0]?.focus());
    const resize = new ResizeObserver(() => {
      if (mobileTrigger.current?.getClientRects().length === 0) closeAll();
    });
    if (header.current) resize.observe(header.current);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.documentElement.classList.remove('ev-menu-is-open');
      document.body.style.paddingRight = previousPadding;
      background.forEach((item, index) => {
        item.inert = inertValues[index];
      });
    };
  }, [closeAll, mobileOpen]);

  useEffect(() => {
    if (!panel && !mobileOpen) return;
    const keydown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const trigger = mobileOpen
          ? mobileTrigger.current
          : panel
            ? triggers.current[panel]
            : null;
        closeAll();
        trigger?.focus();
        return;
      }
      const root = mobileOpen ? mobilePanel.current : panel ? panels.current[panel] : null;
      const items = focusable(root);
      const current = items.indexOf(document.activeElement as HTMLElement);
      if (mobileOpen && event.key === 'Tab') {
        const first = items[0];
        const last = items[items.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === mobileTrigger.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      } else if (panel && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && current >= 0) {
        event.preventDefault();
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (!header.current?.contains(event.target as Node)) closeAll();
    };
    const focusOutside = (event: FocusEvent) => {
      if (!mobileOpen && !header.current?.contains(event.target as Node)) setPanel(null);
    };
    document.addEventListener('keydown', keydown);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', focusOutside);
    return () => {
      document.removeEventListener('keydown', keydown);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', focusOutside);
    };
  }, [panel, mobileOpen, closeAll]);

  function togglePanel(value: Panel) {
    focusEdge.current = 'first';
    setMobileOpen(false);
    setPanel((current) => (current === value ? null : value));
  }

  function panelKeys(event: KeyboardEvent<HTMLButtonElement>, value: Panel) {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    focusEdge.current = event.key === 'ArrowUp' ? 'last' : 'first';
    setMobileOpen(false);
    if (panel === value) {
      const items = focusable(panels.current[value]);
      (focusEdge.current === 'last' ? items[items.length - 1] : items[0])?.focus();
    } else {
      setPanel(value);
    }
  }

  function navigate(page: string) {
    closeAll();
    onNavigate?.(page);
  }

  function authenticate(page: string) {
    closeAll();
    onAuth?.(page);
  }

  async function logout() {
    setLoggingOut(true);
    setError('');
    try {
      await auth.logout();
      closeAll();
      router.push('/');
    } catch {
      setError('We could not sign you out. Please try again.');
      setLoggingOut(false);
    }
  }

  const chargingLinks = [
    ['EV Grid App', '/features/mobile-app'],
    ['Membership', '/features/membership'],
    ['Charging locations', '/?section=Find+Chargers'],
    ['Pricing', '/?section=Pricing'],
    ['Charging receipts', '/features/receipts'],
  ];
  const businessLinks = [
    ['Register a Station', '/collaborator/register?kind=station'],
    ['Become a Host', '/collaborator/register?kind=host'],
    ['Fleet charging', '/features/fleet-charging'],
    ['Landowners', '/features/landowners'],
    ['Charging partners', '/become-a-partner'],
    ['Commercial products', '/features/products'],
  ];
  const panelLinks = audience === 'drivers' ? chargingLinks : businessLinks;

  const audienceSwitch = () => (
    <div className="gs-audience ev-audience-toggle" role="group" aria-label="Audience" data-audience={audience}>
      <span className="ev-audience-slider" aria-hidden="true" />
      <button
        type="button"
        aria-pressed={audience === 'drivers'}
        onClick={() => {
          setPanel(null);
          setAudience('drivers');
        }}
      >
        Drivers
      </button>
      <button
        type="button"
        aria-pressed={audience === 'businesses'}
        onClick={() => {
          setPanel(null);
          setAudience('businesses');
        }}
      >
        Businesses
      </button>
    </div>
  );

  const accountLinks = (
    <>
      <Link className="ev-account-link" href="/notifications" onClick={closeAll}>
        <Bell size={18} /> Notifications {account?.unread ? `(${account.unread})` : ''}
      </Link>
      <Link className="ev-account-link" href="/profile" onClick={closeAll}>
        <UserRound size={18} /> My profile
      </Link>
      <Link className="ev-account-link" href="/marketplace/seller" onClick={closeAll}>
        <Store size={18} /> Marketplace seller hub
      </Link>
      <Link className="ev-account-link" href="/marketplace/favorites" onClick={closeAll}>
        <Heart size={18} /> Saved EV listings
      </Link>
      <Link className="ev-account-link" href="/services/appointments" onClick={closeAll}>
        <CalendarDays size={18} /> EV service appointments
      </Link>
      <Link className="ev-account-link" href="/services/dashboard" onClick={closeAll}>
        <Wrench size={18} /> EV services dashboard
      </Link>
      {roles.includes('driver') && (
        <Link className="ev-account-link" href="/dashboard/bookings" onClick={closeAll}>
          <CalendarDays size={18} /> My bookings
        </Link>
      )}
      {applicant && (
        <Link className="ev-account-link" href="/application-status" onClick={closeAll}>
          <FileCheck2 size={18} /> My applications
        </Link>
      )}
      <div className="ev-popover-divider" />
      {dashboards.map((item) => (
        <Link key={item.role} className="ev-account-link" href={item.href} onClick={closeAll}>
          <LayoutDashboard size={18} />
          {item.label}
          {item.href === dashboard && <Check size={15} className="ev-current-check" />}
        </Link>
      ))}
      <Link className="ev-account-link" href="/profile#account-settings" onClick={closeAll}>
        <Settings size={18} /> Account settings
      </Link>
      <button type="button" className="ev-account-link ev-logout" disabled={loggingOut} onClick={logout}>
        <LogOut size={18} />
        {loggingOut ? 'Logging out…' : 'Log out'}
      </button>
    </>
  );

  const guestActions = (
    <>
      {onAuth ? (
        <button className="ev-login" onClick={() => authenticate('Login')}>
          Log in
        </button>
      ) : (
        <Link className="ev-login" href="/login" onClick={closeAll}>
          Log in
        </Link>
      )}
      {onAuth ? (
        <button className="ev-get-started" onClick={() => authenticate('Sign Up')}>
          Get Started{' '}
          <span>
            <ArrowUpRight size={17} />
          </span>
        </button>
      ) : (
        <Link className="ev-get-started" href="/login?signup=1" onClick={closeAll}>
          Get Started{' '}
          <span>
            <ArrowUpRight size={17} />
          </span>
        </Link>
      )}
    </>
  );

  const navItems = () =>
    [
      { label: 'Marketplace', href: '/marketplace' },
      { label: 'Services', href: '/services' },
      { label: 'About', href: '/?section=About' },
      { label: 'News', href: '/features/news' },
      { label: 'Support', href: '/?section=Contact' },
    ].map(({ label, href }) => (
      <Link
        key={href}
        className="ev-nav-link"
        href={href}
        onClick={closeAll}
        data-active={selected === label ? 'true' : undefined}
        aria-current={
          selected === label || (selected === 'Contact' && label === 'Support')
            ? 'page'
            : undefined
        }
      >
        {label}
      </Link>
    ));

  const primaryCta =
    audience === 'businesses' ? (
      <Link
        className="gs-button gs-header-cta ev-primary-pill"
        href="/collaborator/register?kind=station"
        onClick={closeAll}
      >
        <Building2 size={15} aria-hidden="true" />
        <span>Register Station</span>
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    ) : (
      <Link
        className="gs-button gs-header-cta ev-primary-pill"
        href="/?section=Find+Chargers"
        onClick={closeAll}
      >
        <Zap size={15} aria-hidden="true" />
        <span>Find a Charger</span>
        <ArrowRight size={15} aria-hidden="true" />
      </Link>
    );

  return (
    <>
      <a className="skip-link" href="#public-content">
        Skip to content
      </a>
      <header
        ref={header}
        className={`public-header ev-header gs-header ev-floating-saas-header ${scrolled ? 'is-scrolled' : ''} ${isHome ? 'is-home' : ''}`}
        data-mobile-open={mobileOpen}
      >
        <button
          type="button"
          className="ev-backdrop"
          data-open={mobileOpen}
          aria-hidden={!mobileOpen}
          inert={!mobileOpen}
          tabIndex={-1}
          aria-label="Close navigation overlay"
          onClick={() => {
            closeAll();
            mobileTrigger.current?.focus();
          }}
        />
        <div className="ev-nav">
          <div className="gs-brand-group">
            <Link
              href="/"
              className="ev-brand"
              aria-label="EV Grid home"
              onClick={
                onNavigate
                  ? (event) => {
                      event.preventDefault();
                      navigate('Home');
                    }
                  : closeAll
              }
            >
              <span className="ev-brand-mark">
                <Image src="/ev-grid-logo-teal.webp?v=2" alt="EV Grid logo" width={36} height={36} sizes="36px" priority />
              </span>
              <strong>EV GRID</strong>
            </Link>
            <div className="gs-desktop-audience">{audienceSwitch()}</div>
          </div>

          <nav
            ref={links}
            className="ev-desktop-links"
            aria-label="Main navigation"
            data-indicator-ready={indicator.shown}
          >
            <span
              className="ev-active-indicator"
              aria-hidden="true"
              style={{
                width: indicator.width,
                transform: `translateX(${indicator.left}px)`,
                opacity: indicator.shown ? 1 : 0,
              }}
            />
            <div className="ev-partner-anchor">
              <button
                className="ev-nav-link"
                ref={(element) => {
                  triggers.current.partner = element;
                }}
                data-active={selected === 'Partner'}
                aria-expanded={panel === 'partner'}
                aria-controls={`${id}-partner`}
                onClick={() => togglePanel('partner')}
                onKeyDown={(event) => panelKeys(event, 'partner')}
              >
                {audience === 'drivers' ? 'EV Charging' : 'Charging Partners'}{' '}
                <ChevronDown
                  size={14}
                  className={panel === 'partner' ? 'ev-chevron is-open' : 'ev-chevron'}
                />
              </button>
              <div
                id={`${id}-partner`}
                ref={(element) => {
                  panels.current.partner = element;
                }}
                className="ev-popover ev-partner-popover"
                data-open={panel === 'partner'}
                inert={panel !== 'partner'}
                aria-hidden={panel !== 'partner'}
              >
                <div className="gs-mega-art">
                  <Image src="/ev-grid-charging.webp" fill alt="" sizes="250px" />
                  <strong>
                    {audience === 'drivers'
                      ? 'EV charging made easy'
                      : 'Scale your EV charging network'}
                  </strong>
                </div>
                <nav aria-label={audience === 'drivers' ? 'EV charging' : 'Business options'}>
                  {panelLinks.map(([label, href]) => (
                    <Link className="ev-account-link" key={href} href={href} onClick={closeAll}>
                      {label}
                      <ArrowUpRight size={15} />
                    </Link>
                  ))}
                </nav>
              </div>
            </div>
            {navItems()}
          </nav>

          <div className="ev-actions">
            {primaryCta}
            <div className="ev-desktop-account">
              {auth.loading ? (
                <span className="ev-account-skeleton" role="status" aria-label="Loading account" />
              ) : !auth.user ? (
                <>
                  <span className="ev-header-divider" aria-hidden="true" />
                  {guestActions}
                </>
              ) : (
                <>
                  <span className="ev-header-divider" aria-hidden="true" />
                  <button
                    className="ev-icon-button"
                    aria-label="Notifications"
                    title="Notifications"
                    ref={(element) => {
                      triggers.current.notifications = element;
                    }}
                    aria-expanded={panel === 'notifications'}
                    aria-controls={`${id}-notifications`}
                    onClick={() => togglePanel('notifications')}
                    onKeyDown={(event) => panelKeys(event, 'notifications')}
                  >
                    <Bell size={18} />
                    {!!account?.unread && (
                      <span className="platform-unread-count">
                        {account.unread > 99 ? '99+' : account.unread}
                      </span>
                    )}
                  </button>
                  {dashboard && (
                    <>
                      <span className="ev-header-divider" aria-hidden="true" />
                      <Link className="ev-dashboard-link" href={dashboard} onClick={closeAll}>
                        Dashboard
                      </Link>
                    </>
                  )}
                  <span className="ev-header-divider" aria-hidden="true" />
                  <button
                    className="ev-profile-trigger"
                    ref={(element) => {
                      triggers.current.profile = element;
                    }}
                    aria-label="Open profile menu"
                    aria-expanded={panel === 'profile'}
                    aria-controls={`${id}-profile`}
                    onClick={() => togglePanel('profile')}
                    onKeyDown={(event) => panelKeys(event, 'profile')}
                  >
                    {picture && !imageFailed ? (
                      <img
                        src={picture}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setImageFailed(true)}
                      />
                    ) : (
                      <span>{initials}</span>
                    )}
                    <ChevronDown
                      size={13}
                      className={panel === 'profile' ? 'ev-chevron is-open' : 'ev-chevron'}
                    />
                  </button>
                </>
              )}
            </div>
            <button
              ref={mobileTrigger}
              className="ev-mobile-toggle"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={mobileOpen}
              aria-controls={`${id}-mobile`}
              onClick={() => {
                setPanel(null);
                setMobileOpen((value) => !value);
              }}
            >
              {mobileOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
            </button>
          </div>

          {auth.user && (
            <>
              <div
                id={`${id}-profile`}
                ref={(element) => {
                  panels.current.profile = element;
                }}
                className="ev-popover ev-profile-popover"
                data-open={panel === 'profile'}
                inert={panel !== 'profile'}
                aria-hidden={panel !== 'profile'}
                role="region"
                aria-label="Profile options"
              >
                <div className="ev-member">
                  <span className="ev-menu-label">YOUR EV GRID</span>
                  <strong>{name}</strong>
                  <small>Your dedicated EV Grid portal.</small>
                </div>
                {accountLinks}
                {error && (
                  <p className="ev-nav-error" role="alert">
                    {error}
                    <button onClick={loadAccount}>Try again</button>
                  </p>
                )}
              </div>

              <div
                id={`${id}-notifications`}
                ref={(element) => {
                  panels.current.notifications = element;
                }}
                className="ev-popover ev-notifications"
                data-open={panel === 'notifications'}
                inert={panel !== 'notifications'}
                aria-hidden={panel !== 'notifications'}
                role="region"
                aria-label="Notifications"
              >
                <div className="ev-notification-heading">
                  <span>
                    <strong>Notifications</strong>
                    <small>{account?.unread || 0} unread updates</small>
                  </span>
                  <button
                    className="ev-icon-button"
                    aria-label="Refresh notifications"
                    disabled={accountLoading}
                    onClick={loadAccount}
                  >
                    <Bell size={17} />
                  </button>
                </div>
                {accountLoading && !account ? (
                  <p className="ev-empty-updates" role="status">
                    Loading your updates…
                  </p>
                ) : error || account?.updatesUnavailable ? (
                  <div className="ev-empty-updates" role="alert">
                    <p>Your updates couldn’t be loaded.</p>
                    <button className="ev-text-button" onClick={loadAccount}>
                      Try again
                    </button>
                  </div>
                ) : account?.updates.length ? (
                  account.updates.map((update) => (
                    <Link
                      className="ev-update"
                      key={update.id}
                      href={update.href || '/application-status'}
                      onClick={closeAll}
                    >
                      {!update.read_at && <span className="ev-update-dot" />}
                      <span>
                        <strong>{update.message}</strong>
                        <time dateTime={update.created_at}>
                          {new Date(update.created_at).toLocaleDateString()}
                        </time>
                      </span>
                      <ArrowUpRight size={15} />
                    </Link>
                  ))
                ) : (
                  <div className="ev-empty-updates">
                    <Bell size={24} />
                    <p>No updates yet.</p>
                    <small>Your application, reservation and review activity will appear here.</small>
                  </div>
                )}
                <Link href="/notifications" className="ev-popover-footer" onClick={closeAll}>
                  Open notification center <ArrowUpRight size={15} />
                </Link>
              </div>
            </>
          )}

          <div
            ref={mobilePanel}
            id={`${id}-mobile`}
            className="ev-mobile-panel"
            data-open={mobileOpen}
            inert={!mobileOpen}
            aria-hidden={!mobileOpen}
            role="dialog"
            aria-modal={mobileOpen ? true : undefined}
            aria-label="Navigation"
          >
            <div className="ev-mobile-heading">
              <strong>Menu</strong>
              <button
                type="button"
                className="ev-icon-button"
                aria-label="Close mobile navigation"
                onClick={() => {
                  closeAll();
                  mobileTrigger.current?.focus();
                }}
              >
                <X size={21} aria-hidden="true" />
              </button>
            </div>
            <div className="ev-mobile-audience">{audienceSwitch()}</div>
            <nav className="ev-mobile-links" aria-label="Mobile main navigation">
              <Link className="ev-mobile-find" href="/?section=Find+Chargers" onClick={closeAll}>
                <MapPin size={19} aria-hidden="true" /> Find a charger{' '}
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
              <Link className="ev-nav-link" href="/marketplace" onClick={closeAll} aria-current={pathname === '/marketplace' ? 'page' : undefined} data-active={pathname.startsWith('/marketplace')}>
                <Store size={17} aria-hidden="true" /> EV Marketplace
              </Link>
              <Link className="ev-nav-link" href="/services" onClick={closeAll} aria-current={pathname === '/services' ? 'page' : undefined} data-active={pathname.startsWith('/services')}>
                <Wrench size={17} aria-hidden="true" /> EV Services
              </Link>
              <Link className="ev-nav-link" href="/features/news" onClick={closeAll}>
                <Newspaper size={17} aria-hidden="true" /> News
              </Link>
              <Link className="ev-nav-link" href="/?section=Pricing" onClick={closeAll}>
                Pricing
              </Link>
              <Link className="ev-nav-link" href="/?section=Contact" onClick={closeAll}>
                Support
              </Link>
              <Link className="ev-nav-link" href="/?section=About" onClick={closeAll}>
                About EV Grid
              </Link>
              <details className="ev-mobile-group">
                <summary>
                  More for drivers <ChevronDown size={17} aria-hidden="true" />
                </summary>
                {chargingLinks
                  .filter(([, href]) => href.startsWith('/features/'))
                  .map(([label, href]) => (
                    <Link className="ev-nav-link" key={href} href={href} onClick={closeAll}>
                      {label}
                    </Link>
                  ))}
              </details>
              <details className="ev-mobile-group">
                <summary>
                  For businesses <ChevronDown size={17} aria-hidden="true" />
                </summary>
                {businessLinks.map(([label, href]) => (
                  <Link className="ev-nav-link" key={href} href={href} onClick={closeAll}>
                    {label}
                  </Link>
                ))}
              </details>
            </nav>
            <div
              className={`ev-mobile-account${!auth.user && !auth.loading ? ' ev-mobile-guest-actions' : ''}`}
            >
              {auth.loading ? (
                <p role="status">Loading account…</p>
              ) : auth.user ? (
                <details className="ev-mobile-group ev-mobile-account-group">
                  <summary>Your account <ChevronDown size={17} aria-hidden="true" /></summary>
                  {accountLinks}
                </details>
              ) : (
                guestActions
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
