export class HttpError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
  }
}

export async function http<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new HttpError(body.message ?? body.error ?? res.statusText, res.status, body);
  }
  return res.status === 204 || res.status === 202 ? (undefined as T) : res.json();
}
