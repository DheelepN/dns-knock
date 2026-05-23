/**
 * DNS-Knock SDK — Server-side verify
 *
 * For Next.js middleware and other server-rendered environments.
 * Cannot be bypassed by client-side JS tampering.
 *
 * import { verifyDNSKnock } from '@dnsknock/sdk/server'
 */

import type { ServerVerifyConfig, DNSKnockResult, VerifyResponse } from './types';

export type { ServerVerifyConfig };

export async function verifyDNSKnock(config: ServerVerifyConfig): Promise<DNSKnockResult> {
  const { verifyUrl, ip, timeout = 5000 } = config;

  if (!ip) {
    return { authorized: false, token: null, reason: 'no_client_ip' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(verifyUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'X-DNS-Knock-Version': '2.0.0',
        // Pass IP to Worker for environments behind a proxy
        'X-Forwarded-For': ip,
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      return { authorized: false, token: null, reason: `verify_status_${response.status}` };
    }

    const data = (await response.json()) as VerifyResponse;

    if (data.authorized && data.token) {
      return { authorized: true, token: data.token };
    }

    return { authorized: false, token: null, reason: data.reason ?? 'unauthorized' };
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === 'AbortError') {
      return { authorized: false, token: null, reason: 'verify_timeout' };
    }
    return { authorized: false, token: null, reason: 'network_error' };
  }
}

/**
 * Next.js middleware helper — returns a Response or null
 *
 * Usage in middleware.ts:
 *   const block = await dnsKnockMiddleware(request, { verifyUrl });
 *   if (block) return block;
 */
export async function dnsKnockMiddleware(
  request: { headers: { get: (k: string) => string | null } },
  config: Omit<ServerVerifyConfig, 'ip'>,
): Promise<Response | null> {
  const ip =
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ??
    '';

  const result = await verifyDNSKnock({ ...config, ip });

  if (!result.authorized) {
    // Return null to let the caller decide what to do (redirect, rewrite, etc.)
    return new Response(
      JSON.stringify({ authorized: false, reason: result.reason }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
  }

  return null;
}
