import { LoadingState } from '@/components/Interface';

export default function Loading() {
  return (
    <div className="container standalone-page">
      <LoadingState label="Loading notifications" />
    </div>
  );
}
