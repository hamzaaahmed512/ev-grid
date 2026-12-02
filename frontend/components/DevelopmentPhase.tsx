import type { ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import PublicSiteHeader from './PublicSiteHeader';
import MarketplaceFooter from './MarketplaceFooter';

type Props = {
  title: string;
  description: string;
  heading: string;
  signup: ReactNode;
  image?: { src: string; alt: string };
  returnTo?: { href: string; label: string };
};

const defaultImage = {
  src: '/ev-grid-charging.webp',
  alt: 'An electric car plugged into a charging pedestal in a brick courtyard',
};

export default function DevelopmentPhase({
  title,
  description,
  heading,
  signup,
  image = defaultImage,
  returnTo = { href: '/', label: 'Back to homepage' },
}: Props) {
  return <>
    <PublicSiteHeader/>
    <main id="public-content" tabIndex={-1}>
      <section className="ev-editorial-hero ev-development" aria-label={title}>
        <div className="ev-editorial-intro">
          <h1>{heading}</h1>
          <p>{description}</p>
          {signup}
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
