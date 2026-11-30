'use client';

import { QueryClientProvider } from '@tanstack/react-query';
import { ownerQueryClient } from './query-client';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={ownerQueryClient}>
      {children}
    </QueryClientProvider>
  );
}
