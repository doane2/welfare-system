const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100/api';

export async function call(path: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const token = sessionStorage.getItem('token');
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Request failed');
  return data;
}
