/**
 * DNS-Knock Dashboard — Admin Auth Middleware
 *
 * All /api/* routes call requireAuth(request) first.
 * Returns a 401 Response if unauthorized, or null if OK.
 */

import { NextRequest } from 'next/server';

export function requireAuth(request: NextRequest): Response | null {
  const adminToken = process.env.ADMIN_TOKEN;

  if (!adminToken) {
    // If ADMIN_TOKEN is not configured, allow in dev only
    if (process.env.NODE_ENV === 'production') {
      return new Response(
        JSON.stringify({ error: 'server_misconfigured', message: 'ADMIN_TOKEN not set' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return null; // dev mode: skip auth
  }

  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return unauthorized('Missing Authorization header');
  }

  const token = authHeader.slice(7);
  // Constant-time comparison to prevent timing attacks
  if (!constantTimeEqual(token, adminToken)) {
    return unauthorized('Invalid token');
  }

  return null; // authorized
}

function unauthorized(message: string): Response {
  return new Response(
    JSON.stringify({ error: 'unauthorized', message }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  );
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Wrap an API handler with auth check */
export function withAuth(
  handler: (req: NextRequest, ctx?: unknown) => Promise<Response>,
) {
  return async (req: NextRequest, ctx?: unknown): Promise<Response> => {
    const authError = requireAuth(req);
    if (authError) return authError;
    try {
      return await handler(req, ctx);
    } catch (err) {
      console.error('API handler error:', err);
      return new Response(
        JSON.stringify({ error: 'internal_error', message: 'An unexpected error occurred' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }
  };
}
