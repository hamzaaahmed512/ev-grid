import type { ReactNode } from 'react';
import { ServicesShell } from '@/components/services/ServicesShell';

export default function ServicesLayout({ children }: { children: ReactNode }) {
  return <ServicesShell>{children}</ServicesShell>;
}
