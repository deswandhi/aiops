import { useEffect, useState } from 'react';

export const API = '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function detailText(detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map(d => (d && typeof d === 'object' && 'msg' in d ? String(d.msg) : String(d))).join('; ');
  return 'Request failed';
}

/** JSON request against the portal API; throws ApiError with the server's message. */
export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init || {};
  const res = await fetch(`${API}${path}`, {
    ...rest,
    headers: json !== undefined ? { 'Content-Type': 'application/json', ...(rest.headers || {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(detailText(data?.detail) || res.statusText, res.status);
  return data as T;
}

/** Fetch on mount and whenever deps change; `reload` refetches. Keeps the last data while reloading. */
export function useApi<T = any>(path: string | null, deps: unknown[] = [], refreshMs = 0) {
  const [tick, setTick] = useState(0);
  const key = path === null ? null : `${path}#${tick}#${JSON.stringify(deps)}`;
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null);
  useEffect(() => {
    if (path === null || key === null) return;
    let active = true;
    api<T>(path)
      .then(d => { if (active) setResult({ key, data: d, error: null }); })
      .catch(e => { if (active) setResult(prev => ({ key, data: prev?.data ?? null, error: e.message })); });
    return () => { active = false; };
  }, [path, key]);
  useEffect(() => {
    if (!refreshMs) return;
    const id = setInterval(() => setTick(t => t + 1), refreshMs);
    return () => clearInterval(id);
  }, [refreshMs]);
  return {
    data: result?.data ?? null,
    error: result?.error ?? null,
    loading: key !== null && result?.key !== key,
    reload: () => setTick(t => t + 1),
  };
}

let roleCache: Promise<string> | null = null;
/** 'admin' or 'viewer'; viewers get read-only controls. */
export function useRole(): string {
  const [role, setRole] = useState('viewer');
  useEffect(() => {
    roleCache ??= api<{ role?: string }>('/auth/session').then(s => s.role || 'admin').catch(() => 'viewer');
    roleCache.then(setRole);
  }, []);
  return role;
}

// ── Formatting ─────────────────────────────────────────────
/** Backend ClickHouse timestamps are UTC without a zone suffix. */
export function toDate(ts: string | number): Date {
  if (typeof ts === 'number') return new Date(ts * 1000);
  return new Date(ts.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1') + (/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? '' : 'Z'));
}

export const fmt = {
  num: (v: number | null | undefined, digits = 0) =>
    v === null || v === undefined || Number.isNaN(v) ? '—' : v.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }),
  compact: (v: number | null | undefined) =>
    v === null || v === undefined ? '—' : Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(v),
  pct: (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? '—' : `${v.toFixed(digits)}%`),
  ms: (v: number | null | undefined) =>
    v === null || v === undefined ? '—' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${v.toFixed(v < 10 ? 2 : 0)} ms`,
  bytes: (v: number | null | undefined) => {
    if (v === null || v === undefined) return '—';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(i ? 1 : 0)} ${units[i]}`;
  },
  time: (ts: string | number | null | undefined) => (ts === null || ts === undefined ? '—' : toDate(ts).toLocaleString()),
  clock: (ts: string | number) => toDate(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  ago: (ts: string | number | null | undefined) => {
    if (ts === null || ts === undefined) return 'never';
    const s = Math.round((Date.now() - toDate(ts).getTime()) / 1000);
    if (s < 60) return `${Math.max(s, 0)}s ago`;
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
  },
};

export type Navigate = (page: string, params?: Record<string, string>) => void;
