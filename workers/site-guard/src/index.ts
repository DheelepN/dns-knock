/**
 * DNS-Knock — Site Guard Worker (Phase 2, Pattern A)
 *
 * Sits in front of any Cloudflare-proxied app as a Worker Route.
 * Intercepts every HTTP request before it reaches the origin.
 *
 * Auth flow:
 *   1. Check dns_auth cookie (HMAC-SHA256 signed, IP-bound, TTL-checked)
 *   2. If no valid cookie: check KV session:{IP}
 *   3. If no session: return 403 block page
 *   4. If session found: issue cookie, pass through to origin
 *
 * Environment bindings (wrangler.toml):
 *   DNS_KV        KVNamespace  (shared with DNS resolver)
 *   COOKIE_SECRET string       (Worker secret)
 */

export interface Env {
  DNS_KV: KVNamespace;
  COOKIE_SECRET: string;
}

const COOKIE_TTL = 86400;        // 24 hours
const COOKIE_NAME = 'dns_auth';

interface CookiePayload {
  ip: string;
  ts: number;
  hmac: string;
}

interface SessionRecord {
  ip: string;
  key_id: string;
  timestamp: number;
  ua: string;
}

// ─── HMAC-SHA256 helpers ─────────────────────────────────────────────────────

async function hmacSign(data: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

async function hmacVerify(data: string, sig: string, secret: string): Promise<boolean> {
  const expected = await hmacSign(data, secret);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}

// ─── Cookie helpers ───────────────────────────────────────────────────────────

async function issueCookie(ip: string, secret: string): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const hmac = await hmacSign(`${ip}:${ts}`, secret);
  const payload = btoa(JSON.stringify({ ip, ts, hmac }));
  return `${COOKIE_NAME}=${payload}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_TTL}`;
}

async function validateCookie(
  cookieHeader: string,
  clientIP: string,
  secret: string,
): Promise<boolean> {
  const match = cookieHeader.match(new RegExp(`${COOKIE_NAME}=([^;\\s]+)`));
  if (!match) return false;

  try {
    const raw = atob(match[1]);
    const payload: CookiePayload = JSON.parse(raw);

    // IP binding check
    if (payload.ip !== clientIP) return false;

    // TTL check
    const now = Math.floor(Date.now() / 1000);
    if (now - payload.ts > COOKIE_TTL) return false;

    // HMAC check
    return hmacVerify(`${payload.ip}:${payload.ts}`, payload.hmac, secret);
  } catch {
    return false;
  }
}

// ─── Block page HTML ──────────────────────────────────────────────────────────

function blockPageHTML(dohEndpoint: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Access Restricted — DNS-Knock</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&display=swap" rel="stylesheet">
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #0a0a14;
      color: #c0c8e0;
      font-family: 'IBM Plex Mono', monospace;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2rem;
    }
    .card {
      max-width: 480px;
      width: 100%;
      border: 1px solid #1e2240;
      border-radius: 8px;
      padding: 2rem;
      background: #0f0f1e;
    }
    .icon {
      font-size: 2.5rem;
      margin-bottom: 1.25rem;
    }
    h1 {
      font-size: 1.1rem;
      font-weight: 600;
      color: #00b4d8;
      margin-bottom: 0.75rem;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    p {
      font-size: 0.85rem;
      line-height: 1.7;
      margin-bottom: 1rem;
      color: #8892b0;
    }
    .resolver-box {
      background: #0a0a14;
      border: 1px solid #1e2240;
      border-radius: 4px;
      padding: 0.75rem 1rem;
      font-size: 0.8rem;
      color: #00b4d8;
      word-break: break-all;
      margin: 1rem 0;
    }
    .label {
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #4a5280;
      margin-bottom: 0.35rem;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🔒</div>
    <h1>Access Restricted</h1>
    <p>
      This resource is protected by DNS-Knock. Access requires your device to
      be configured with the authorized DNS resolver.
    </p>
    <p>
      Contact the operator to obtain your device configuration. Once configured,
      reload this page.
    </p>
    <div class="label">Authorized resolver endpoint</div>
    <div class="resolver-box">${dohEndpoint}</div>
    <p style="font-size:0.75rem; color:#3a4260; margin-top:1.5rem;">
      DNS-Knock · Resolver-native access control
    </p>
  </div>
</body>
</html>`;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const clientIP = request.headers.get('CF-Connecting-IP') ?? '';
    const cookieHeader = request.headers.get('Cookie') ?? '';
    const host = new URL(request.url).host;

    // ── 1. Check existing cookie ────────────────────────────────────────
    if (cookieHeader && await validateCookie(cookieHeader, clientIP, env.COOKIE_SECRET)) {
      return fetch(request); // pass through to origin
    }

    // ── 2. No valid cookie — check KV session ──────────────────────────
    const sessionRaw = await env.DNS_KV.get(`session:${clientIP}`);

    if (!sessionRaw) {
      // No session — device hasn't resolved via DNS-Knock resolver
      const dohEndpoint = `https://${host.replace(/^www\./, '')}/dns-query?k=<YOUR_DEVICE_KEY>`;
      return new Response(blockPageHTML(dohEndpoint), {
        status: 403,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    let session: SessionRecord;
    try {
      session = JSON.parse(sessionRaw);
    } catch {
      return new Response('Forbidden', { status: 403 });
    }

    if (session.ip !== clientIP) {
      return new Response('Forbidden', { status: 403 });
    }

    // ── 3. Valid session — issue cookie, pass through ──────────────────
    const origin = await fetch(request);
    const cookieValue = await issueCookie(clientIP, env.COOKIE_SECRET);

    const response = new Response(origin.body, origin);
    response.headers.append('Set-Cookie', cookieValue);
    return response;
  },
};
