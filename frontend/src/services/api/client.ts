import type { ApiErrorPayload } from '@/types/api';

const DEFAULT_API_BASE_URL = '/api/v1';

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (!configured) {
    return DEFAULT_API_BASE_URL;
  }
  return configured.replace(/\/+$/, '');
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: NonNullable<ApiErrorPayload['error']['details']>;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      details?: NonNullable<ApiErrorPayload['error']['details']>;
    },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code ?? 'HTTP_ERROR';
    this.details = options.details ?? [];
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = null;
    }

    throw new ApiClientError(
      payload?.error?.message ?? `Request failed with status ${response.status}`,
      {
        status: response.status,
        code: payload?.error?.code ?? 'HTTP_ERROR',
        details: payload?.error?.details ?? [],
      },
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
