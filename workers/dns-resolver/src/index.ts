/**
 * DNS-Knock — DNS Worker Core (Phase 1)
 *
 * Routes:
 *   GET/POST /dns-query?k=KEY&dns=BASE64   DoH resolver + session writer
 *   GET      /verify                        SDK auth bridge — issues JWT
 *   GET      /health                        Uptime check
 *
 * Environment bindings (wrangler.toml):
 *   DNS_KV        KVNamespace
 *   LOG_BUCKET    R2Bucket
 *   TOKEN_SECRET  string  (Worker secret)
 *   UPSTREAM_DOH  string  (default: https://1.1.1.1/dns-query)
 */

import { handleVerify } from './verify';
import { isBlocked, buildNXDOMAIN, extractQNAME } from './blocklist';
import { appendLog } from './logger';
import { handleAPI } from './api';

export interface Env {
  DNS_KV: KVNamespace;
  LOG_BUCKET: R2Bucket;
  TOKEN_SECRET: string;
  UPSTREAM_DOH?: string;
}

interface DeviceKeyRecord {
  label: string;
  notes: string;
  created_at: string;
  active: boolean;
  last_used: string | null;
  query_count: number;
}

interface SessionRecord {
  ip: string;
  key_id: string;
  timestamp: number;
  ua: string;
}

const UPSTREAM_DEFAULT = 'https://1.1.1.1/dns-query';
const SESSION_TTL = 60; // seconds

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // ── /health ──────────────────────────────────────────────────────────
    if (path === '/health') {
      return Response.json({ status: 'ok', version: '2.0', ts: new Date().toISOString() });
    }

    // ── /verify ──────────────────────────────────────────────────────────
    if (path === '/verify') {
      return handleVerify(request, { DNS_KV: env.DNS_KV, TOKEN_SECRET: env.TOKEN_SECRET });
    }

    // ── /dns-query ───────────────────────────────────────────────────────
    if (path === '/dns-query') {
      return handleDNSQuery(request, env, ctx, url);
    }

    // ── /api/* ───────────────────────────────────────────────────────────
    if (path.startsWith('/api/')) {
      return handleAPI(request, env, ctx, url);
    }

    return new Response('Not Found', { status: 404 });
  },
};

async function handleDNSQuery(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  const start = Date.now();
  const clientIP = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ua = request.headers.get('User-Agent') ?? '';
  const upstream = env.UPSTREAM_DOH ?? UPSTREAM_DEFAULT;

  // ── 1. Key validation ─────────────────────────────────────────────────
  const key = url.searchParams.get('k');

  if (!key) {
    return Response.json({ error: 'missing_key' }, { status: 403 });
  }

  const keyRaw = await env.DNS_KV.get(`keys:${key}`);

  if (!keyRaw) {
    return Response.json({ error: 'invalid_key' }, { status: 403 });
  }

  let keyRecord: DeviceKeyRecord;
  try {
    keyRecord = JSON.parse(keyRaw);
  } catch {
    return Response.json({ error: 'key_corrupt' }, { status: 403 });
  }

  if (!keyRecord.active) {
    return Response.json({ error: 'key_revoked' }, { status: 403 });
  }

  const keyId = key.slice(0, 8); // first 8 chars — never log full key

  // ── 2. Extract DNS query bytes ─────────────────────────────────────────
  let dnsBytes: Uint8Array;

  if (request.method === 'GET') {
    // DoH GET: ?dns=BASE64URL
    const dnsParam = url.searchParams.get('dns');
    if (!dnsParam) {
      return Response.json({ error: 'missing_dns_param' }, { status: 400 });
    }
    try {
      dnsBytes = base64urlDecode(dnsParam);
    } catch {
      return Response.json({ error: 'invalid_dns_encoding' }, { status: 400 });
    }
  } else if (request.method === 'POST') {
    // DoH POST: binary body
    dnsBytes = new Uint8Array(await request.arrayBuffer());
  } else {
    return Response.json({ error: 'method_not_allowed' }, { status: 405 });
  }

  // ── 3. Parse QNAME for blocklist check ─────────────────────────────────
  const parsed = extractQNAME(dnsBytes);
  const domain = parsed?.domain ?? 'unknown';
  const qtype = parsed?.qtype ?? 'UNKNOWN';

  // ── 4. Write session to KV (non-blocking) ─────────────────────────────
  const session: SessionRecord = {
    ip: clientIP,
    key_id: keyId,
    timestamp: Date.now(),
    ua: ua.slice(0, 256), // truncate UA to avoid KV bloat
  };

  ctx.waitUntil(
    env.DNS_KV.put(`session:${clientIP}`, JSON.stringify(session), {
      expirationTtl: SESSION_TTL,
    }).then(() =>
      // Also update last_used on key record (async, best-effort)
      env.DNS_KV.put(
        `keys:${key}`,
        JSON.stringify({
          ...keyRecord,
          last_used: new Date().toISOString(),
          query_count: (keyRecord.query_count ?? 0) + 1,
        }),
      ),
    ).catch(err => console.error('Session/key update error:', err)),
  );

  // ── 5. Blocklist check ─────────────────────────────────────────────────
  if (domain !== 'unknown') {
    const blocked = await isBlocked(env.DNS_KV, domain);

    if (blocked) {
      const nxBytes = buildNXDOMAIN(dnsBytes);
      const latency = Date.now() - start;

      ctx.waitUntil(
        appendLog(env.LOG_BUCKET, {
          ts: new Date().toISOString(),
          raw_ip: clientIP,
          key_id: keyId,
          domain,
          qtype,
          action: 'BLOCKED',
          latency_ms: latency,
          upstream: 'BLOCKED',
        }),
      );

      return new Response(nxBytes, {
        status: 200,
        headers: { 'Content-Type': 'application/dns-message' },
      });
    }
  }

  // ── 6. Forward to upstream DoH ─────────────────────────────────────────
  const upstreamRequest = new Request(upstream, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/dns-message',
      'Accept': 'application/dns-message',
    },
    body: dnsBytes,
  });

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(upstreamRequest);
  } catch {
    // Fallback to 8.8.8.8 if primary upstream fails
    try {
      upstreamResponse = await fetch(
        new Request('https://8.8.8.8/dns-query', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/dns-message',
            'Accept': 'application/dns-message',
          },
          body: dnsBytes,
        }),
      );
    } catch {
      return new Response(null, { status: 503 });
    }
  }

  const latency = Date.now() - start;

  // ── 7. Log to R2 (non-blocking) ────────────────────────────────────────
  ctx.waitUntil(
    appendLog(env.LOG_BUCKET, {
      ts: new Date().toISOString(),
      raw_ip: clientIP,
      key_id: keyId,
      domain,
      qtype,
      action: 'ALLOWED',
      latency_ms: latency,
      upstream,
    }),
  );

  // Return upstream response verbatim
  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: {
      'Content-Type': 'application/dns-message',
    },
  });
}

function base64urlDecode(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
