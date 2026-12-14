import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import PublicSiteHeader from '@/components/PublicSiteHeader';
import MarketplaceFooter from '@/components/MarketplaceFooter';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import type { AccountRole } from '@/lib/roles';

// Public /journey gets the main site nav. Signed-in drivers use the same planner inside
// their portal (/dashboard/journey), so there is only one place they need to know about.
export default async function JourneyLayout({ children }: { children: ReactNode }) {
  const user = await getServerUser().catch(() => null);
  if (user && (await getServerRoles(user.id).catch((): AccountRole[] => [])).includes('driver')) redirect('/dashboard/journey');
  return (
    <>
      <PublicSiteHeader />
      <main id="public-content" tabIndex={-1}>{children}</main>
      <MarketplaceFooter showSearch={false} />
    </>
  );
}
