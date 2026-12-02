import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { newsPosts } from '@/lib/news-posts';

export const metadata: Metadata = {
  title: 'EV News & Guides for Pakistan | EV Grid',
  description: 'Read about Pakistan’s EV policy, public charging, electric motorcycles, and road-trip planning.',
};

export default function NewsPage() {
  const [featured, ...posts] = newsPosts;

  return <div className="gs-wrap news-content">
    <header className="news-heading">
      <h1>EV news and guides</h1>
      <p>Electric vehicle policy, ownership and charging in Pakistan.</p>
    </header>
    <article className="news-feature">
      <div className="news-feature-image">
        <Image src="/ev-grid-charging.webp" alt="Electric car connected to a charging station" fill
          sizes="(max-width: 700px) 100vw, 50vw"/>
      </div>
      <div className="news-feature-copy">
        <p className="news-category">{featured.category}
          {featured.trending && <span className="news-trending">Trending now</span>}
        </p>
        <h2><Link href={`/features/news/${featured.slug}`}>{featured.title}</Link></h2>
        <p>{featured.summary}</p>
        <Link className="gs-text-link" href={`/features/news/${featured.slug}`} aria-label={`Read ${featured.title}`}>
          Read article <ArrowRight size={18} aria-hidden="true"/>
        </Link>
      </div>
    </article>
    <div className="news-grid">
      {posts.map(post => <article className="news-card" key={post.slug}>
        <p className="news-category">{post.category}
          {post.trending && <span className="news-trending">Trending now</span>}
        </p>
        <h2><Link href={`/features/news/${post.slug}`}>{post.title}</Link></h2>
        <p>{post.summary}</p>
        <Link className="gs-text-link" href={`/features/news/${post.slug}`} aria-label={`Read ${post.title}`}>
          Read article <ArrowRight size={18} aria-hidden="true"/>
        </Link>
      </article>)}
    </div>
  </div>;
}
