import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/public-site';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['/', '/?section=Find+Chargers', '/?section=How+It+Works', '/?section=Pricing', '/about', '/faq', '/support', '/become-a-partner', '/partner-policy', '/features/news'];
  return routes.map(path => ({ url: new URL(path, siteUrl).href }));
}
