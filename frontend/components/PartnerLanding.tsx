import Link from 'next/link';
import PublicSiteHeader from './PublicSiteHeader';
import { ArrowRight, BadgeCheck, Building2, CalendarClock, Check, ClipboardList, FileCheck2, Home, PlugZap, ShieldCheck, Wallet } from 'lucide-react';
import { contactEmail, contactMailto } from '@/lib/public-site';
import styles from './PartnerApply.module.css';

const options = [
  {
    kind: 'host', Icon: Home, title: 'Charging host', tag: 'Your charger, your schedule',
    desc: 'For homeowners and private charger owners who want to share their charger with EV drivers.',
    benefits: ['Earn from a charger you already have', 'Set your own price per kWh', 'Choose when drivers can book', 'Accept and manage bookings', 'Payouts once payments are verified'],
    cta: 'Apply as a host',
  },
  {
    kind: 'station', Icon: Building2, title: 'Station owner', tag: 'Your network, more drivers',
    desc: 'For commercial charging stations, charging businesses and network operators.',
    benefits: ['Reach more EV drivers', 'Manage several stations in one place', 'Keep charger availability up to date', 'See bookings and usage analytics', 'Grow your charging revenue'],
    cta: 'Apply as a station owner',
  },
] as const;

const steps = [
  { Icon: BadgeCheck, title: 'Verify your email', text: 'Sign in with Google to confirm your email address.' },
  { Icon: ClipboardList, title: 'Fill in the application', text: 'Add your details, location and charger information. Your draft saves as you go.' },
  { Icon: FileCheck2, title: 'Upload documents', text: 'Add photos and documents. They stay private and are only seen by reviewers.' },
  { Icon: ShieldCheck, title: 'Get approved', text: 'Once approved, your partner portal opens and you can publish your location.' },
];

export default function PartnerLanding() {
  return <>
    <PublicSiteHeader active="Collaborator" />
    <main id="public-content" tabIndex={-1} className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.wrap}>
          <span className={styles.kicker}><PlugZap size={15} aria-hidden="true" />EV Grid partner network</span>
          <h1>Share your charger. <span>Earn with EV Grid.</span></h1>
          <p>Join Pakistan’s growing EV charging network. Hosts and stations set their own prices and hours, and we bring the drivers.</p>
          <div className={styles.heroActions}>
            <Link className={styles.heroPrimary} href="#partner-options">Choose how to join <ArrowRight size={17} aria-hidden="true" /></Link>
            <Link className={styles.heroGhost} href="/application-status">Track my application</Link>
          </div>
          <ul className={styles.heroPoints}>
            <li><Wallet size={16} aria-hidden="true" />You set the price</li>
            <li><CalendarClock size={16} aria-hidden="true" />You choose the hours</li>
            <li><ShieldCheck size={16} aria-hidden="true" />Verified partners only</li>
          </ul>
        </div>
      </section>

      <section className={styles.section} id="partner-options" aria-labelledby="options-title">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <span className={styles.eyebrow}>Two ways to join</span>
            <h2 id="options-title">Which one fits you?</h2>
          </div>
          <div className={styles.options}>
            {options.map(({ kind, Icon, title, tag, desc, benefits, cta }) => <article className={styles.option} key={kind}>
              <span className={styles.optionIcon} aria-hidden="true"><Icon size={26} /></span>
              <small>{tag}</small>
              <h3>{title}</h3>
              <p>{desc}</p>
              <ul>{benefits.map(text => <li key={text}><Check size={16} aria-hidden="true" />{text}</li>)}</ul>
              <Link className={styles.primary} href={`/collaborator/register?kind=${kind}`}>{cta}<ArrowRight size={17} aria-hidden="true" /></Link>
            </article>)}
          </div>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="steps-title">
        <div className={styles.wrap}>
          <div className={styles.sectionHead}>
            <span className={styles.eyebrow}>How applying works</span>
            <h2 id="steps-title">From application to your first booking.</h2>
          </div>
          <ol className={styles.steps}>
            {steps.map(({ Icon, title, text }, index) => <li key={title}>
              <span className={styles.stepNumber}>{index + 1}</span>
              <Icon size={24} aria-hidden="true" className={styles.stepIcon} />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>)}
          </ol>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.band}>
            <ShieldCheck size={26} aria-hidden="true" />
            <div>
              <h2>A portal built for your business</h2>
              <p>Host and station accounts each get their own portal after approval. Earnings depend on demand, availability and fees. Questions? Email <a href={contactMailto('Partner enquiry')}>{contactEmail}</a>.</p>
            </div>
            <Link className={styles.secondary} href="/partner-policy">Read the partner policy <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </section>
    </main>
  </>;
}
