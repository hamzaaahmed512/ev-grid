import type { MetadataRoute } from 'next';
import { commerceVisible } from '@/lib/commerce-visibility';
import { siteUrl } from '@/lib/public-site';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['/', '/?section=Find+Chargers', '/?section=How+It+Works', '/?section=Pricing', '/about', '/faq', '/support', '/become-a-partner', '/partner-policy', '/features/news'];
  if (commerceVisible) routes.push('/marketplace', '/services');
  return routes.map(path => ({ url: new URL(path, siteUrl).href }));
}
