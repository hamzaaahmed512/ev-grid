import { ownerQueryClient } from './query-client';

async function request(path: string, options?: RequestInit) {
  const response = await fetch(path, { ...options, cache: 'no-store' });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: text };
  }
  if (!response.ok) throw new Error(data.error || 'Request failed. Please try again.');
  return data;
}

export async function partnerRequest(path: string, options?: RequestInit) {
  const method = options?.method?.toUpperCase() ?? 'GET';
  const workspaceSnapshot = /^\/api\/workspaces\/(host|station)(?:\?|$)/.test(path);
  if (workspaceSnapshot && method === 'GET') {
    const queryKey = ['partner-workspace', path];
    if (options?.cache === 'reload') {
      const result = await request(path, options);
      ownerQueryClient.setQueryData(queryKey, result);
      return result;
    }
    return ownerQueryClient.fetchQuery({
      queryKey,
      queryFn: () => request(path),
      staleTime: 30_000,
    });
  }
  const result = await request(path, options);
  if (method !== 'GET' && path.startsWith('/api/workspaces/')) {
    void ownerQueryClient.invalidateQueries({ queryKey: ['partner-workspace'] });
  }
  return result;
}
