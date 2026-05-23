/**
 * GET /api/logs/export — download filtered logs as CSV
 * Query params same as /api/logs
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { r2GetObject, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { parseJSONL, toCSV } from '@/lib/utils';
import type { LogEntry } from '@/lib/types';

export const GET = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  const url = new URL(request.url);
  const date = url.searchParams.get('date') ?? new Date().toISOString().split('T')[0];
  const actionFilter = url.searchParams.get('action') ?? '';
  const domainFilter = url.searchParams.get('domain') ?? '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: 'invalid_date' }, { status: 400 });
  }

  try {
    const rawLog = await r2GetObject(`logs/${date}.jsonl`);
    let entries = rawLog ? parseJSONL<LogEntry>(rawLog) : [];

    if (actionFilter) entries = entries.filter((e) => e.action === actionFilter);
    if (domainFilter) entries = entries.filter((e) => e.domain.includes(domainFilter));

    const csv = toCSV(
      entries.map((e) => ({
        timestamp: e.ts,
        key_id: e.key_id,
        domain: e.domain,
        qtype: e.qtype,
        action: e.action,
        latency_ms: e.latency_ms,
        upstream: e.upstream,
      })),
    );

    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv',
        'Content-Disposition': `attachment; filename="dns-knock-logs-${date}.csv"`,
      },
    });
  } catch (err) {
    return Response.json({ error: 'export_failed', message: String(err) }, { status: 500 });
  }
});
