import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { newsPosts } from '@/lib/news-posts';
import ShareArticleButton from '../ShareArticleButton';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return newsPosts.map(({ slug }) => ({ slug }));
}

async function getPost(params: Props['params']) {
  const { slug } = await params;
  const post = newsPosts.find(item => item.slug === slug);
  if (!post) notFound();
  return post;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPost(params);
  return { title: `${post.title} | EV Grid`, description: post.summary };
}

export default async function NewsArticle({ params }: Props) {
  const post = await getPost(params);

  return <article className="gs-wrap news-article">
    <Link className="gs-text-link" href="/features/news"><ArrowLeft size={18} aria-hidden="true"/> All articles</Link>
    <header>
      <p className="news-category">{post.category}
        {post.trending && <span className="news-trending">Trending now</span>}
      </p>
      <h1>{post.title}</h1>
      <p className="news-article-summary">{post.summary}</p>
      <ShareArticleButton title={post.title}/>
    </header>
    {post.sections.map(section => <section key={section.heading}>
      <h2>{section.heading}</h2>
      <p>{section.body}</p>
    </section>)}
    {!!post.sources?.length && <footer className="news-article-sources">
      {post.sources.map(source => <a key={source.href} className="gs-text-link" href={source.href}>
        {source.label} <ArrowUpRight size={16} aria-hidden="true"/>
      </a>)}
    </footer>}
  </article>;
}
