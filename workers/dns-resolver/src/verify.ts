/**
 * /verify endpoint — the SDK bridge
 * Reads session:{IP} from KV and issues a signed JWT
 * Always returns HTTP 200; authorized:false on any failure
 */

import { signJWT } from './jwt';

export interface VerifyEnv {
  DNS_KV: KVNamespace;
  TOKEN_SECRET: string;
}

interface SessionRecord {
  ip: string;
  key_id: string;
  timestamp: number;
  ua: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-DNS-Knock-Version',
  'Cache-Control': 'no-store, no-cache',
  'Content-Type': 'application/json',
};

export async function handleVerify(request: Request, env: VerifyEnv): Promise<Response> {
  // Handle CORS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const clientIP = request.headers.get('CF-Connecting-IP') ?? '';

  if (!clientIP) {
    return json({ authorized: false, reason: 'no_ip' }, CORS_HEADERS);
  }

  try {
    const sessionRaw = await env.DNS_KV.get(`session:${clientIP}`);

    if (!sessionRaw) {
      return json({ authorized: false, reason: 'no_session' }, CORS_HEADERS);
    }

    let session: SessionRecord;
    try {
      session = JSON.parse(sessionRaw);
    } catch {
      return json({ authorized: false, reason: 'session_corrupt' }, CORS_HEADERS);
    }

    // Validate session IP matches request IP (extra safety)
    if (session.ip !== clientIP) {
      return json({ authorized: false, reason: 'session_ip_mismatch' }, CORS_HEADERS);
    }

    const now = Math.floor(Date.now() / 1000);
    const jwtTTL = 3600; // 1 hour default

    const token = await signJWT(
      {
        ip: clientIP,
        key_id: session.key_id,
        iat: now,
        exp: now + jwtTTL,
        iss: 'dns-knock',
      },
      env.TOKEN_SECRET,
    );

    return json(
      { authorized: true, token, expires_in: jwtTTL },
      CORS_HEADERS,
    );
  } catch (err) {
    console.error('/verify error:', err);
    return json({ authorized: false, reason: 'internal_error' }, CORS_HEADERS);
  }
}

function json(body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status: 200, headers });
}
