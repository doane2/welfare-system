const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4100/api';
// A custom header the browser will not send cross-site without CORS approval: the server uses it as the CSRF check.
const SAME_APP = { 'X-Requested-With': 'crater' };

function sessionEnded(path: string, status: number) {
  if (status === 401 && typeof window !== 'undefined' && !path.startsWith('/auth/') && window.location.pathname !== '/login') {
    window.location.assign('/login?expired=1');
  }
}

export async function call(path: string, body?: unknown, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...SAME_APP },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { sessionEnded(path, res.status); throw new Error(data.error ?? 'Request failed'); }
  return data;
}

export async function download(path: string, name: string) {
  const res = await fetch(base + path, { credentials: 'include', headers: SAME_APP });
  if (!res.ok) { sessionEnded(path, res.status); throw new Error('Download failed'); }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await res.blob());
  link.download = name;
  link.click();
}

export const apiBase = base;