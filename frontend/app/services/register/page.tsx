import type { Metadata } from 'next';
import { ProviderRegisterView } from '@/components/services/ProviderRegisterView';

export const metadata: Metadata = {
  title: 'Apply as EV Service Provider — EV Grid',
  description:
    'Register your EV workshop or mobile EV diagnostic technician practice for verification on EV Grid.',
};

export default function ServicesRegisterPage() {
  return <ProviderRegisterView />;
}
