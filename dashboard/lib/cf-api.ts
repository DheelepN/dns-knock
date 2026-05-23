/**
 * DNS-Knock Dashboard — Cloudflare REST API Client
 *
 * Wraps Cloudflare KV and R2 REST API calls.
 * Uses env vars:
 *   CF_API_TOKEN    — Cloudflare API token
 *   CF_ACCOUNT_ID   — Cloudflare account ID
 *   KV_NAMESPACE_ID — KV namespace ID (shared with workers)
 *   R2_BUCKET_NAME  — R2 bucket name (default: dns-knock-logs)
 */

import type { KVListKey } from './types';

function cfBase(): string {
  return `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}`;
}

function headers(): HeadersInit {
  return {
    Authorization: `Bearer ${process.env.CF_API_TOKEN}`,
    'Content-Type': 'application/json',
  };
}

function kvBase(): string {
  return `${cfBase()}/storage/kv/namespaces/${process.env.KV_NAMESPACE_ID}`;
}

function r2Base(): string {
  const bucket = process.env.R2_BUCKET_NAME ?? 'dns-knock-logs';
  return `${cfBase()}/r2/buckets/${bucket}`;
}

// ─── KV Operations ────────────────────────────────────────────────────────────

/** Get a KV value by key. Returns null if not found. */
export async function kvGet(key: string): Promise<string | null> {
  const url = `${kvBase()}/values/${encodeURIComponent(key)}`;
  const res = await fetch(url, { headers: headers() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`KV GET failed: ${res.status} ${await res.text()}`);
  return res.text();
}

/** Put a KV value. Optional expirationTtl in seconds. */
export async function kvPut(
  key: string,
  value: string,
  expirationTtl?: number,
): Promise<void> {
  const url = expirationTtl
    ? `${kvBase()}/values/${encodeURIComponent(key)}?expiration_ttl=${expirationTtl}`
    : `${kvBase()}/values/${encodeURIComponent(key)}`;

  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}` },
    body: value,
  });
  if (!res.ok) throw new Error(`KV PUT failed: ${res.status} ${await res.text()}`);
}

/** Delete a KV key. */
export async function kvDelete(key: string): Promise<void> {
  const url = `${kvBase()}/values/${encodeURIComponent(key)}`;
  const res = await fetch(url, { method: 'DELETE', headers: headers() });
  if (!res.ok && res.status !== 404) {
    throw new Error(`KV DELETE failed: ${res.status} ${await res.text()}`);
  }
}

/** List KV keys by prefix. Returns up to 1000 keys. */
export async function kvList(prefix: string, cursor?: string): Promise<{
  keys: KVListKey[];
  cursor: string | null;
  list_complete: boolean;
}> {
  const params = new URLSearchParams({ prefix, limit: '1000' });
  if (cursor) params.set('cursor', cursor);

  const url = `${kvBase()}/keys?${params}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`KV LIST failed: ${res.status} ${await res.text()}`);

  const body = await res.json() as {
    result: KVListKey[];
    result_info: { cursor: string; count: number };
    success: boolean;
  };

  return {
    keys: body.result,
    cursor: body.result_info?.cursor ?? null,
    list_complete: !body.result_info?.cursor,
  };
}

/** Bulk delete KV keys (max 10,000 per call). */
export async function kvBulkDelete(keys: string[]): Promise<void> {
  if (!keys.length) return;
  // Batch into groups of 10,000
  for (let i = 0; i < keys.length; i += 10000) {
    const batch = keys.slice(i, i + 10000);
    const res = await fetch(`${kvBase()}/bulk/delete`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(batch),
    });
    if (!res.ok) throw new Error(`KV bulk delete failed: ${res.status}`);
  }
}

// ─── R2 Operations ────────────────────────────────────────────────────────────

/** List R2 objects with an optional prefix. */
export async function r2List(prefix?: string): Promise<{
  objects: Array<{ key: string; size: number; uploaded: string }>;
}> {
  const params = new URLSearchParams({ per_page: '1000' });
  if (prefix) params.set('prefix', prefix);

  const url = `${r2Base()}/objects?${params}`;
  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`R2 LIST failed: ${res.status} ${await res.text()}`);

  const body = await res.json() as {
    result: { objects: Array<{ key: string; size: number; uploaded: string }> };
    success: boolean;
  };
  return { objects: body.result?.objects ?? [] };
}

/** Get an R2 object's content as text. */
export async function r2GetObject(key: string): Promise<string | null> {
  const url = `${r2Base()}/objects/${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`R2 GET failed: ${res.status} ${await res.text()}`);
  return res.text();
}

// ─── Config Helpers ───────────────────────────────────────────────────────────

const CONFIG_DEFAULTS: Record<string, string> = {
  session_ttl: '60',
  cookie_ttl: '86400',
  jwt_ttl: '3600',
  upstream_dns: 'https://9.9.9.9/dns-query',
  log_retention: '30',
};

export async function getConfig(): Promise<Record<string, string>> {
  const config: Record<string, string> = { ...CONFIG_DEFAULTS };
  const keys = Object.keys(CONFIG_DEFAULTS);

  await Promise.all(
    keys.map(async (k) => {
      const val = await kvGet(`config:${k}`).catch(() => null);
      if (val !== null) config[k] = val;
    }),
  );

  return config;
}

export async function setConfig(key: string, value: string): Promise<void> {
  await kvPut(`config:${key}`, value);
}

// ─── Validation Helpers ───────────────────────────────────────────────────────

/** Check if required env vars are configured */
export function isCfConfigured(): boolean {
  return Boolean(
    process.env.CF_API_TOKEN &&
    process.env.CF_ACCOUNT_ID &&
    process.env.KV_NAMESPACE_ID,
  );
}

export function cfConfigError(): Response {
  return new Response(
    JSON.stringify({
      error: 'cf_not_configured',
      message: 'CF_API_TOKEN, CF_ACCOUNT_ID, and KV_NAMESPACE_ID must be set',
    }),
    { status: 503, headers: { 'Content-Type': 'application/json' } },
  );
}
