/**
 * GET /api/logs — paginated R2 log reader
 * Query: ?date=YYYY-MM-DD&action=ALLOWED|BLOCKED&domain=&device=&cursor=&limit=
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { r2GetObject, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { parseJSONL } from '@/lib/utils';
import type { LogEntry } from '@/lib/types';

export const GET = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  const url = new URL(request.url);
  const date = url.searchParams.get('date') ?? new Date().toISOString().split('T')[0];
  const actionFilter = url.searchParams.get('action') ?? '';
  const domainFilter = url.searchParams.get('domain') ?? '';
  const deviceFilter = url.searchParams.get('device') ?? '';
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10));
  const pageSize = 100;

  // Validate date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: 'invalid_date', message: 'date must be YYYY-MM-DD' }, { status: 400 });
  }

  try {
    const rawLog = await r2GetObject(`logs/${date}.jsonl`);
    if (!rawLog) {
      return Response.json({ entries: [], total: 0, page, page_size: pageSize, pages: 0 });
    }

    let entries = parseJSONL<LogEntry>(rawLog);

    // Apply filters
    if (actionFilter) entries = entries.filter((e) => e.action === actionFilter);
    if (domainFilter) entries = entries.filter((e) => e.domain.includes(domainFilter));
    if (deviceFilter) entries = entries.filter((e) => e.key_id.startsWith(deviceFilter));

    // Newest first
    entries = entries.reverse();

    const total = entries.length;
    const paged = entries.slice((page - 1) * pageSize, page * pageSize);

    return Response.json({
      entries: paged,
      total,
      page,
      page_size: pageSize,
      pages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    console.error('GET /api/logs error:', err);
    return Response.json({ error: 'fetch_failed', message: String(err) }, { status: 500 });
  }
});
