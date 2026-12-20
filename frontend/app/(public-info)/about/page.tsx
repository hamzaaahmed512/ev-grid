import { marketingMetadata } from '@/lib/marketing-metadata';
import Link from 'next/link';
import { ArrowRight, Building2, House, Zap } from 'lucide-react';
import ChargingFilm from '@/components/ChargingFilm';
import { contactEmail, contactMailto } from '@/lib/public-site';
import styles from '../public-info.module.css';

export const metadata = marketingMetadata('About EV Grid', 'Learn how EV Grid connects drivers, private charging hosts and commercial station operators in Pakistan.', '/about');

export default function AboutPage() {
  const audiences = [
    { title: 'Drivers', description: 'Find compatible chargers, compare rates and reserve a time that works for your trip.', href: '/?section=Find+Chargers', action: 'Find a charger', Icon: Zap },
    { title: 'Private hosts', description: 'Share a home or private charging point and decide when drivers can book it.', href: '/collaborator/register?kind=host', action: 'Become a host', Icon: House },
    { title: 'Station operators', description: 'List commercial charging stations and manage connectors, availability and bookings.', href: '/collaborator/register?kind=station', action: 'Register a station', Icon: Building2 },
  ];

  return (
    <div className="gs-home gs-content-page">
      <header className={`gs-content-hero ${styles.hero}`}>
        <div className="gs-wrap">
          <h1>About EV Grid</h1>
          <p>EV Grid connects drivers in Pakistan with private charging hosts and commercial station operators.</p>
          <div className={styles.actions}>
            <Link className="gs-button" href="/?section=Find+Chargers">Explore charging locations <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
      </header>
      <div className="gs-wrap">
        <section className="gs-media gs-about-media">
          <ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp" />
          <h2>One place to find and share EV charging</h2>
        </section>
      </div>
      <section className={`gs-wrap ${styles.section}`} aria-labelledby="about-network">
        <h2 id="about-network">Who EV Grid is for</h2>
        <div className={styles.cards}>
          {audiences.map(({ title, description, href, action, Icon }) => (
            <article className={styles.card} key={title}>
              <Icon size={23} aria-hidden="true" />
              <h3>{title}</h3>
              <p>{description}</p>
              <Link className="gs-text-link" href={href}>{action} <ArrowRight size={17} aria-hidden="true" /></Link>
            </article>
          ))}
        </div>
      </section>
      <section className={`gs-wrap ${styles.section}`}>
        <div className={styles.callout}>
          <h2>Built as a university project</h2>
          <p>EV Grid began as an independent semester project exploring how drivers could find, compare and book charging from local hosts and station operators in one place. Reach us anytime at <a href={contactMailto()}>{contactEmail}</a>.</p>
          <div className={styles.actions}>
            <Link className="gs-button gs-button-light" href="/faq">Read the FAQs</Link>
            <Link className="gs-text-link" href="/support">Contact support <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
        </div>
      </section>
    </div>
  );
}
