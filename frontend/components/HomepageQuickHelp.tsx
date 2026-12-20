'use client';

import Link from 'next/link';
import { ArrowRight, CircleHelp, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { contactEmail, contactMailto } from '@/lib/public-site';
import styles from './MarketplaceHome.module.css';

const driverLinks = [
  { label: 'Find a charger', href: '/?section=Find+Chargers' },
  { label: 'Manage a booking', href: '/dashboard/bookings' },
  { label: 'See how pricing works', href: '/?section=Pricing' },
];

const businessLinks = [
  { label: 'Register a station', href: '/collaborator/register?kind=station' },
  { label: 'Become a host', href: '/collaborator/register?kind=host' },
  { label: 'Track an application', href: '/application-status' },
];

export default function HomepageQuickHelp({ isBusiness }: { isBusiness: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return (
    <>
      <button
        className={styles.helpTrigger}
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <CircleHelp size={17} aria-hidden="true" /> Quick help
      </button>
      <dialog
        ref={dialog}
        className={styles.helpDialog}
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.helpPanel}>
          <div className={styles.helpHeader}>
            <h2 id={titleId}>{isBusiness ? 'Partner quick help' : 'Charging quick help'}</h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close quick help">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <ul className={styles.helpLinks}>
            {[
              ...(isBusiness ? businessLinks : driverLinks),
              { label: 'Browse all FAQs', href: '/faq' },
              { label: 'Contact support', href: '/support' },
            ].map(({ label, href }) => (
              <li key={href}>
                <Link href={href} onClick={() => dialog.current?.close()}>
                  {label} <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </li>
            ))}
            <li>
              <a href={contactMailto()} onClick={() => dialog.current?.close()}>
                Email {contactEmail} <ArrowRight size={17} aria-hidden="true" />
              </a>
            </li>
          </ul>
        </div>
      </dialog>
    </>
  );
}
