"use client";

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly pending = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    pending?: boolean;
  };
  if (response.status === 401 && !url.startsWith("/api/auth/login")) {
    onUnauthorized?.();
    throw new ApiError(data.error || "Требуется вход", 401);
  }
  if (response.status === 202 && data.pending) {
    throw new ApiError(data.error || "Операция ещё выполняется", 202, true);
  }
  if (!response.ok) {
    throw new ApiError(data.error || "Запрос не выполнен", response.status);
  }
  return data as T;
}
