import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/public-site';

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard/', '/admin/', '/business/', '/login', '/profile', '/messages', '/notifications', '/help'] }, sitemap: `${siteUrl}/sitemap.xml` };
}
