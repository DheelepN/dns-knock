/**
 * Dashboard — Logs & CSV Export API Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mock CF API ───────────────────────────────────────────────────────────────
vi.mock('@/lib/cf-api', () => ({
  isCfConfigured: () => true,
  cfConfigError: () => new Response(JSON.stringify({ error: 'cf_not_configured' }), { status: 503 }),
  r2GetObject: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  withAuth: (handler: Function) => handler, // bypass auth
}));

import * as cfApi from '@/lib/cf-api';

function makeNextRequest(url: string, options: RequestInit = {}) {
  return new Request(url, {
    method: options.method ?? 'GET',
    body: options.body,
    headers: new Headers(options.headers as Record<string, string>),
  });
}

const mockLogsJSONL = `{"ts":"2026-05-01T12:00:00.000Z","key_id":"device-abc","domain":"blocked-site.com","qtype":"A","action":"BLOCKED","latency_ms":12,"upstream":"1.1.1.1"}
{"ts":"2026-05-01T12:05:00.000Z","key_id":"device-xyz","domain":"google.com","qtype":"AAAA","action":"ALLOWED","latency_ms":5,"upstream":"8.8.8.8"}`;

describe('GET /api/logs', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects invalid date format', async () => {
    const { GET } = await import('@/app/api/logs/route');
    const req = makeNextRequest('http://localhost/api/logs?date=bad-date');
    const res = await GET(req as any);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('invalid_date');
  });

  it('returns empty list if no log file exists for the date', async () => {
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(null);

    const { GET } = await import('@/app/api/logs/route');
    const req = makeNextRequest('http://localhost/api/logs?date=2026-05-01');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entries).toEqual([]);
    expect(body.total).toBe(0);
  });

  it('filters and paginates logs successfully (newest first)', async () => {
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(mockLogsJSONL);

    const { GET } = await import('@/app/api/logs/route');
    const req = makeNextRequest('http://localhost/api/logs?date=2026-05-01');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entries).toHaveLength(2);
    // Newest first should reverse the chronological jsonl entries
    expect(body.entries[0].domain).toBe('google.com');
    expect(body.entries[1].domain).toBe('blocked-site.com');
  });

  it('filters logs by action', async () => {
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(mockLogsJSONL);

    const { GET } = await import('@/app/api/logs/route');
    const req = makeNextRequest('http://localhost/api/logs?date=2026-05-01&action=BLOCKED');
    const res = await GET(req as any);

    const body = await res.json();
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].action).toBe('BLOCKED');
    expect(body.entries[0].domain).toBe('blocked-site.com');
  });
});

describe('GET /api/logs/export', () => {
  beforeEach(() => vi.clearAllMocks());

  it('exports filtered logs as CSV file attachment', async () => {
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(mockLogsJSONL);

    const { GET } = await import('@/app/api/logs/export/route');
    const req = makeNextRequest('http://localhost/api/logs/export?date=2026-05-01&action=BLOCKED');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/csv');
    expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="dns-knock-logs-2026-05-01.csv"');

    const csvText = await res.text();
    const rows = csvText.split('\n');
    expect(rows[0]).toContain('timestamp,key_id,domain,qtype,action,latency_ms,upstream');
    expect(rows[1]).toContain('blocked-site.com');
    expect(rows[1]).toContain('BLOCKED');
    expect(rows.length).toBe(2); // Headers row and data row
  });
});
