import { getSheetsAccessToken } from './googleWorkspace';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'STAR-Client');
  const sheetsToken = getSheetsAccessToken();
  if (sheetsToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${sheetsToken}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'Data belum berhasil dimuat atau disimpan. Silakan periksa koneksi internet dan coba kembali.',
      0
    );
  }

  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    // non-json response
  }

  if (!res.ok) {
    const msg =
      typeof json.error === 'string'
        ? json.error
        : `Permintaan gagal diproses (kode ${res.status}).`;
    throw new ApiError(msg, res.status);
  }

  return json as T;
}
