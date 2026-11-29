export async function partnerRequest(path: string, options?: RequestInit) {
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
