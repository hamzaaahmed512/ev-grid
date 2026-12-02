'use client';

import { useQuery } from '@tanstack/react-query';
import { partnerRequest } from './partner-request';

export const messageUnreadKey = ['message-unread'] as const;

export function useMessageUnread(userId: string | number | undefined, enabled = true) {
  return useQuery<{ unread: number }>({
    queryKey: [...messageUnreadKey, userId],
    queryFn: ({ signal }) => partnerRequest('/api/message-unread', { signal }),
    enabled: !!userId && enabled,
    staleTime: 5000,
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  }).data?.unread;
}
