import { marketingMetadata } from '@/lib/marketing-metadata';
import Link from 'next/link';
import { CircleHelp } from 'lucide-react';
import { contactEmail, contactMailto } from '@/lib/public-site';
import SupportForm from './SupportForm';
import styles from '../public-info.module.css';

export const metadata = marketingMetadata('Contact support | EV Grid', `Contact EV Grid at ${contactEmail} for help with charging, bookings, accounts and station listings.`, '/support');

export default function SupportPage() {
  return (
    <div className="gs-home gs-content-page">
      <header className={`gs-content-hero ${styles.hero}`}>
        <div className="gs-wrap">
          <h1>Contact EV Grid</h1>
          <p>Need help with a charge, a booking or your account? Send us a message below or email <a href={contactMailto()}>{contactEmail}</a>.</p>
        </div>
      </header>
      <div className={`gs-wrap ${styles.columns} ${styles.section}`}>
        <SupportForm />
        <aside className={styles.card}>
          <CircleHelp size={24} aria-hidden="true" />
          <h2>Find an answer</h2>
          <p>Open the FAQs for help with charging, pricing and station listings, or email us directly at <a href={contactMailto()}>{contactEmail}</a>.</p>
          <nav className={styles.shortcuts} aria-label="Support shortcuts">
            <a href={contactMailto()}>Email {contactEmail}</a>
            <Link href="/faq">Browse FAQs</Link>
            <Link href="/dashboard/bookings">View my bookings</Link>
            <Link href="/application-status">Track a partner application</Link>
          </nav>
        </aside>
      </div>
    </div>
  );
}
