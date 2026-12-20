import { marketingMetadata } from '@/lib/marketing-metadata';
import Link from 'next/link';
import { ChevronDown, CirclePlay } from 'lucide-react';
import { driverGuideVideoUrl } from '@/lib/driver-guide';
import { contactEmail, contactMailto } from '@/lib/public-site';
import styles from './faq.module.css';
import info from '../public-info.module.css';

export const metadata = marketingMetadata('FAQs | EV Grid', 'Answers about finding EV chargers, booking and pricing, and listing a charging location on EV Grid.', '/faq');

export default function FaqPage() {
  return (
    <div className="gs-home gs-content-page">
      <header className={`gs-content-hero ${info.hero}`}>
        <div className="gs-wrap">
          <h1>Frequently asked questions</h1>
          <p>Find out how to locate a charger, manage a booking or list a charging point on EV Grid.</p>
        </div>
      </header>
      <div className={`gs-wrap ${info.columns} ${info.section}`}>
        <div className={styles.questions}>
        <section aria-labelledby="driver-faqs">
          <h2 id="driver-faqs">Finding and booking a charger</h2>
          <details>
            <summary>Is there a video that shows how to use EV Grid? <ChevronDown aria-hidden="true" /></summary>
            <p>Yes. <a href={driverGuideVideoUrl} target="_blank" rel="noopener noreferrer">Watch the driver video guide</a> on YouTube to see how to find a charger, book a time and follow your reservation.</p>
          </details>
          <details>
            <summary>How do I find a charger that fits my EV? <ChevronDown aria-hidden="true" /></summary>
            <p>Open <Link href="/?section=Find+Chargers">Find Chargers</Link> and search by city or area. Compare connector types and power ratings with your vehicle’s requirements before reserving.</p>
          </details>
          <details>
            <summary>How do I reserve a charger? <ChevronDown aria-hidden="true" /></summary>
            <p>Choose a location and connector, then pick an available time. Sign in with a driver account to confirm the reservation and view it in <Link href="/dashboard/bookings">My bookings</Link>.</p>
          </details>
          <details>
            <summary>How much will charging cost? <ChevronDown aria-hidden="true" /></summary>
            <p>Rates vary by location and connector. Check the listed rate and review the estimate before confirming. The <Link href="/?section=Pricing">pricing page</Link> explains how estimates work.</p>
          </details>
          <details>
            <summary>Where can I check or cancel a reservation? <ChevronDown aria-hidden="true" /></summary>
            <p>Open the reservation in <Link href="/dashboard/bookings">My bookings</Link> to see its status, access instructions and any available cancellation options.</p>
          </details>
        </section>
        <section aria-labelledby="partner-faqs">
          <h2 id="partner-faqs">Hosting and station listings</h2>
          <details>
            <summary>How do I list a charging location? <ChevronDown aria-hidden="true" /></summary>
            <p>Apply to <Link href="/collaborator/register?kind=host">become a host</Link> for a private charging point or <Link href="/collaborator/register?kind=station">register a station</Link> for a commercial location. You can track your submission on the <Link href="/application-status">application status page</Link>.</p>
          </details>
          <details>
            <summary>Where can I read the rules for charging partners? <ChevronDown aria-hidden="true" /></summary>
            <p>The <Link href="/partner-policy">EV Grid Partner Policy</Link> covers the responsibilities of private hosts and commercial station operators.</p>
          </details>
        </section>
        <section aria-labelledby="account-faqs">
          <h2 id="account-faqs">Account help</h2>
          <details>
            <summary>How do I reset my password? <ChevronDown aria-hidden="true" /></summary>
            <p>Choose <strong>Forgot password?</strong> on the <Link href="/login">log-in page</Link>. Enter the email linked to your account and follow the instructions in the reset email.</p>
          </details>
        </section>
        </div>
        <aside className={info.card}>
          <h2>Browse questions</h2>
          <nav className={info.shortcuts} aria-label="FAQ topics">
            <a href="#driver-faqs">Finding and booking a charger</a>
            <a href="#partner-faqs">Hosting and station listings</a>
            <a href="#account-faqs">Account help</a>
          </nav>
          <h3>New to EV Grid?</h3>
          <a className={styles.video} href={driverGuideVideoUrl} target="_blank" rel="noopener noreferrer"><CirclePlay size={18} aria-hidden="true" />Watch the driver video guide</a>
          <h3>Still need help?</h3>
          <p>Email us at <a href={contactMailto()}>{contactEmail}</a> or send a support request.</p>
          <Link className="gs-button" href="/support">Contact support</Link>
        </aside>
      </div>
    </div>
  );
}
