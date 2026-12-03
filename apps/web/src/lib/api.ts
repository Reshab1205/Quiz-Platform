'use client';

import { useQuery } from '@tanstack/react-query';
import { PaginatedResponse, PaginationMeta, TeacherProfile } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const API_BASE = '/api/v1';

async function parseJsonSafe(res: Response) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const isFormData = init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
  };
  if (!isFormData && init.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const payload = await parseJsonSafe(res);
  if (!res.ok) {
    const err = payload?.error;
    throw new ApiError(
      res.status,
      err?.code || 'REQUEST_FAILED',
      err?.message || `Request failed with status ${res.status}`,
      err?.details,
    );
  }

  return payload?.data as T;
}

export async function apiFetchPaginated<T>(
  path: string,
  init: RequestInit = {},
): Promise<PaginatedResponse<T>> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
  });
  const payload = await parseJsonSafe(res);
  if (!res.ok) {
    const err = payload?.error;
    throw new ApiError(
      res.status,
      err?.code || 'REQUEST_FAILED',
      err?.message || `Request failed with status ${res.status}`,
      err?.details,
    );
  }
  return {
    items: (payload?.data || []) as T[],
    meta: payload?.meta as PaginationMeta,
  };
}

export async function downloadBlob(path: string, fallbackFilename: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const payload = await parseJsonSafe(res);
    throw new ApiError(
      res.status,
      payload?.error?.code || 'DOWNLOAD_FAILED',
      payload?.error?.message || 'Failed to download file',
    );
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(disp);
  const filename = decodeURIComponent(match?.[1] || match?.[2] || fallbackFilename);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function useMe() {
  return useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<TeacherProfile>('/auth/me'),
    retry: false,
  });
}
