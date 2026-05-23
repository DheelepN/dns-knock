/**
 * GET  /api/sites — list protected sites
 * POST /api/sites — add a protected site
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvList, kvGet, kvPut, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { isValidDomain } from '@/lib/utils';
import type { ProtectedSite } from '@/lib/types';

export const GET = withAuth(async () => {
  if (!isCfConfigured()) return cfConfigError();

  try {
    const { keys } = await kvList('sites:');
    const sites = await Promise.all(
      keys.map(async ({ name }) => {
        const raw = await kvGet(name).catch(() => null);
        if (!raw) return null;
        try {
          return JSON.parse(raw) as ProtectedSite;
        } catch {
          return null;
        }
      }),
    );
    return Response.json(sites.filter(Boolean));
  } catch (err) {
    return Response.json({ error: 'fetch_failed', message: String(err) }, { status: 500 });
  }
});

export const POST = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  let body: { domain?: string; notes?: string; pattern?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (!body.domain || !isValidDomain(body.domain.toLowerCase().trim())) {
    return Response.json({ error: 'validation_error', message: 'Valid domain required' }, { status: 422 });
  }

  const domain = body.domain.toLowerCase().trim();
  const existing = await kvGet(`sites:${domain}`).catch(() => null);
  if (existing) {
    return Response.json({ error: 'domain_exists', message: 'This domain is already registered' }, { status: 409 });
  }

  const site: ProtectedSite = {
    domain,
    guard_enabled: true,
    created_at: new Date().toISOString(),
    notes: (body.notes ?? '').trim(),
    pattern: (body.pattern as 'A' | 'B' | 'AB') ?? 'B',
  };

  try {
    await kvPut(`sites:${domain}`, JSON.stringify(site));
    return Response.json(site, { status: 201 });
  } catch (err) {
    return Response.json({ error: 'create_failed', message: String(err) }, { status: 500 });
  }
});
