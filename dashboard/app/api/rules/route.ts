/**
 * GET    /api/rules — paginated blocklist
 * POST   /api/rules — add single rule
 * DELETE /api/rules — bulk delete rules (body: { domains: string[] })
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvList, kvGet, kvPut, kvBulkDelete, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { isValidDomain } from '@/lib/utils';

export const GET = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  const url = new URL(request.url);
  const search = url.searchParams.get('search') ?? '';
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10));
  const pageSize = 100;

  try {
    const { keys } = await kvList('blocklist:');
    let domains = keys.map(({ name }) => name.slice('blocklist:'.length));

    if (search) {
      domains = domains.filter((d) => d.includes(search.toLowerCase()));
    }

    const total = domains.length;
    const paged = domains.slice((page - 1) * pageSize, page * pageSize);

    return Response.json({
      rules: paged.map((domain) => ({ domain })),
      total,
      page,
      page_size: pageSize,
      pages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    return Response.json({ error: 'fetch_failed', message: String(err) }, { status: 500 });
  }
});

export const POST = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  let body: { domain?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const domain = body.domain?.toLowerCase().trim();
  if (!domain || !isValidDomain(domain)) {
    return Response.json({ error: 'validation_error', message: 'Valid domain required' }, { status: 422 });
  }

  const existing = await kvGet(`blocklist:${domain}`).catch(() => null);
  if (existing) {
    return Response.json({ error: 'already_blocked', message: 'Domain already in blocklist' }, { status: 409 });
  }

  try {
    await kvPut(`blocklist:${domain}`, '1');
    return Response.json({ domain, added: true }, { status: 201 });
  } catch (err) {
    return Response.json({ error: 'create_failed', message: String(err) }, { status: 500 });
  }
});

export const DELETE = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  let body: { domains?: string[] };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (!Array.isArray(body.domains) || !body.domains.length) {
    return Response.json({ error: 'validation_error', message: 'domains array required' }, { status: 422 });
  }

  const keys = body.domains.map((d) => `blocklist:${d.toLowerCase().trim()}`);

  try {
    await kvBulkDelete(keys);
    return Response.json({ deleted: body.domains.length });
  } catch (err) {
    return Response.json({ error: 'delete_failed', message: String(err) }, { status: 500 });
  }
});
