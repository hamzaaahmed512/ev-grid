import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import styles from './faq.module.css';

export const metadata: Metadata = {
  title: 'FAQs | EV Grid',
  description: 'Answers about finding EV chargers, booking and pricing, and listing a charging location on EV Grid.',
};

export default function FaqPage() {
  return (
    <div className="gs-home gs-content-page">
      <header className="gs-content-hero">
        <div className="gs-wrap">
          <h1>Frequently asked questions</h1>
          <p>Find out how to locate a charger, manage a booking or list a charging point on EV Grid.</p>
        </div>
      </header>
      <div className={`gs-wrap ${styles.questions}`}>
        <section aria-labelledby="driver-faqs">
          <h2 id="driver-faqs">Finding and booking a charger</h2>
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
        <Link className="gs-text-link" href="/?section=Contact">View support options</Link>
      </div>
    </div>
  );
}
