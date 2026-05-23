/**
 * Dashboard — Settings API Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mock CF API ───────────────────────────────────────────────────────────────
vi.mock('@/lib/cf-api', () => ({
  isCfConfigured: () => true,
  cfConfigError: () => new Response(JSON.stringify({ error: 'cf_not_configured' }), { status: 503 }),
  getConfig: vi.fn(),
  setConfig: vi.fn(),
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

describe('GET /api/settings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads current configurations', async () => {
    const mockConfig = {
      session_ttl: '900',
      cookie_ttl: '86400',
      jwt_ttl: '3600',
      upstream_dns: 'https://cloudflare-dns.com/dns-query',
      log_retention: '30',
    };
    vi.mocked(cfApi.getConfig).mockResolvedValue(mockConfig);

    const { GET } = await import('@/app/api/settings/route');
    const req = makeNextRequest('http://localhost/api/settings');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual(mockConfig);
    expect(cfApi.getConfig).toHaveBeenCalled();
  });
});

describe('PATCH /api/settings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates configuration values successfully', async () => {
    const updatedConfig = {
      session_ttl: '600',
      jwt_ttl: '1800',
    };
    vi.mocked(cfApi.setConfig).mockResolvedValue(undefined);
    vi.mocked(cfApi.getConfig).mockResolvedValue({
      session_ttl: '600',
      cookie_ttl: '86400',
      jwt_ttl: '1800',
      upstream_dns: 'https://cloudflare-dns.com/dns-query',
      log_retention: '30',
    });

    const { PATCH } = await import('@/app/api/settings/route');
    const req = makeNextRequest('http://localhost/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(updatedConfig),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.session_ttl).toBe('600');
    expect(body.jwt_ttl).toBe('1800');
    expect(cfApi.setConfig).toHaveBeenCalledTimes(2);
  });

  it('rejects update with validation errors (session_ttl out of range)', async () => {
    const { PATCH } = await import('@/app/api/settings/route');
    const req = makeNextRequest('http://localhost/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ session_ttl: '5' }), // min is 10
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any);

    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('validation_error');
    expect(body.fields.session_ttl).toContain('session_ttl must be 10–3600 seconds');
  });

  it('rejects update with validation errors (invalid upstream_dns URL)', async () => {
    const { PATCH } = await import('@/app/api/settings/route');
    const req = makeNextRequest('http://localhost/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ upstream_dns: 'invalid-url-string' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any);

    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.fields.upstream_dns).toContain('upstream_dns must be a valid URL');
  });

  it('rejects when no valid keys are provided', async () => {
    const { PATCH } = await import('@/app/api/settings/route');
    const req = makeNextRequest('http://localhost/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ random_key: 'value' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any);

    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toBe('no_valid_keys');
  });
});
