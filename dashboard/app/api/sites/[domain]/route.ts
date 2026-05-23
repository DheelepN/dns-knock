/**
 * DELETE /api/sites/[domain] — remove a protected site
 * PATCH  /api/sites/[domain] — toggle guard or update notes
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvGet, kvPut, kvDelete, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import type { ProtectedSite } from '@/lib/types';

export const PATCH = withAuth(async (request: NextRequest, ctx: unknown) => {
  if (!isCfConfigured()) return cfConfigError();

  const { params } = ctx as { params: { domain: string } };
  const domain = decodeURIComponent(params?.domain ?? '');

  const raw = await kvGet(`sites:${domain}`).catch(() => null);
  if (!raw) return Response.json({ error: 'site_not_found' }, { status: 404 });

  let site: ProtectedSite;
  try {
    site = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'record_corrupt' }, { status: 500 });
  }

  let body: { guard_enabled?: boolean; notes?: string; pattern?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (body.guard_enabled !== undefined) site.guard_enabled = Boolean(body.guard_enabled);
  if (body.notes !== undefined) site.notes = String(body.notes).trim();
  if (body.pattern !== undefined && ['A', 'B', 'AB'].includes(body.pattern)) {
    site.pattern = body.pattern as 'A' | 'B' | 'AB';
  }

  try {
    await kvPut(`sites:${domain}`, JSON.stringify(site));
    return Response.json(site);
  } catch (err) {
    return Response.json({ error: 'update_failed', message: String(err) }, { status: 500 });
  }
});

export const DELETE = withAuth(async (_req: NextRequest, ctx: unknown) => {
  if (!isCfConfigured()) return cfConfigError();

  const { params } = ctx as { params: { domain: string } };
  const domain = decodeURIComponent(params?.domain ?? '');

  const existing = await kvGet(`sites:${domain}`).catch(() => null);
  if (!existing) return Response.json({ error: 'site_not_found' }, { status: 404 });

  try {
    await kvDelete(`sites:${domain}`);
    return Response.json({ deleted: true, domain });
  } catch (err) {
    return Response.json({ error: 'delete_failed', message: String(err) }, { status: 500 });
  }
});
