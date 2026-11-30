import Image from 'next/image';
import Link from 'next/link';
import PublicSiteHeader from './PublicSiteHeader';
import MarketplaceFooter from './MarketplaceFooter';

type Props = {
  title: string;
  feature: string;
  description?: string;
  image?: { src: string; alt: string };
  returnTo?: { href: string; label: string };
};

const defaultImage = {
  src: '/ev-grid-charging.webp',
  alt: 'An electric car plugged into a charging pedestal in a brick courtyard',
};

export default function DevelopmentPhase({
  title,
  feature,
  description = "We're working on this feature to bring you a better EV charging experience. Please check back soon.",
  image = defaultImage,
  returnTo = { href: '/', label: 'Back to homepage' },
}: Props) {
  return <>
    <PublicSiteHeader/>
    <main id="public-content" tabIndex={-1}>
      <section className="ev-editorial-hero ev-development" aria-label={title}>
        <div className="ev-editorial-intro">
          <p className="ev-editorial-kicker">EV Grid — Coming Soon</p>
          <p className="ev-development-feature">{feature}</p>
          <h1>This page is currently in the development phase.</h1>
          <p>{description}</p>
          <div className="ev-development-actions">
            <Link className="btn btn-primary" href={returnTo.href}>{returnTo.label}</Link>
            <Link className="btn btn-outline" href="/?section=Find+Chargers">Find a charger</Link>
          </div>
        </div>
        <div className="ev-editorial-photo">
          <Image src={image.src} alt={image.alt} fill priority sizes="(max-width: 760px) 100vw, 53vw"/>
        </div>
      </section>
    </main>
    <MarketplaceFooter/>
  </>;
}
