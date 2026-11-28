import AdminApplicationReview from '@/components/AdminApplicationReview';
export const metadata = { title: 'Partner verification | EV Grid' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminApplicationReview id={(await params).id} />;
}
