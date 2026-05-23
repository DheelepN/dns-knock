import { Env } from './index';

export async function handleAPI(
  request: Request,
  env: Env,
  _ctx: ExecutionContext,
  url: URL,
): Promise<Response> {
  // CORS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  // Auth check
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return corsResponse(Response.json({ error: 'unauthorized', message: 'Missing Authorization header' }, { status: 401 }));
  }
  const token = authHeader.slice(7);
  if (token !== env.TOKEN_SECRET) {
    return corsResponse(Response.json({ error: 'unauthorized', message: 'Invalid token' }, { status: 401 }));
  }

  const path = url.pathname;
  const method = request.method;

  try {
    // ── 1. GET /api/stats ──────────────────────────────────────────────────
    if (path === '/api/stats' && method === 'GET') {
      return corsResponse(await handleGetStats(env));
    }

    // ── 2. GET/POST /api/keys ──────────────────────────────────────────────
    if (path === '/api/keys') {
      if (method === 'GET') {
        return corsResponse(await handleGetKeys(env));
      }
      if (method === 'POST') {
        return corsResponse(await handlePostKeys(request, env));
      }
    }

    // ── 3. PATCH/DELETE /api/keys/[id] ─────────────────────────────────────
    if (path.startsWith('/api/keys/')) {
      const id = path.slice('/api/keys/'.length);
      if (method === 'PATCH') {
        return corsResponse(await handlePatchKey(id, request, env));
      }
      if (method === 'DELETE') {
        return corsResponse(await handleDeleteKey(id, env));
      }
    }

    // ── 4. GET/POST/DELETE /api/rules ──────────────────────────────────────
    if (path === '/api/rules') {
      if (method === 'GET') {
        return corsResponse(await handleGetRules(url, env));
      }
      if (method === 'POST') {
        return corsResponse(await handlePostRule(request, env));
      }
      if (method === 'DELETE') {
        return corsResponse(await handleDeleteRulesBulk(request, env));
      }
    }

    // ── 5. POST /api/rules/import ──────────────────────────────────────────
    if (path === '/api/rules/import' && method === 'POST') {
      return corsResponse(await handleImportRules(request, env));
    }

    // ── 6. GET/PATCH /api/settings ─────────────────────────────────────────
    if (path === '/api/settings') {
      if (method === 'GET') {
        return corsResponse(await handleGetSettings(env));
      }
      if (method === 'PATCH') {
        return corsResponse(await handlePatchSettings(request, env));
      }
    }

    // ── 7. GET/POST /api/sites ─────────────────────────────────────────────
    if (path === '/api/sites') {
      if (method === 'GET') {
        return corsResponse(await handleGetSites(env));
      }
      if (method === 'POST') {
        return corsResponse(await handlePostSite(request, env));
      }
    }

    // ── 8. PATCH/DELETE /api/sites/[domain] ─────────────────────────────────
    if (path.startsWith('/api/sites/')) {
      const domain = decodeURIComponent(path.slice('/api/sites/'.length));
      if (method === 'PATCH') {
        return corsResponse(await handlePatchSite(domain, request, env));
      }
      if (method === 'DELETE') {
        return corsResponse(await handleDeleteSite(domain, env));
      }
    }

    // ── 9. GET /api/logs ───────────────────────────────────────────────────
    if (path === '/api/logs' && method === 'GET') {
      return corsResponse(await handleGetLogs(url, env));
    }

    // ── 10. GET /api/logs/export ───────────────────────────────────────────
    if (path === '/api/logs/export' && method === 'GET') {
      return corsResponse(await handleExportLogs(url, env));
    }

    // ── 11. GET /api/analytics ─────────────────────────────────────────────
    if (path === '/api/analytics' && method === 'GET') {
      return corsResponse(await handleGetAnalytics(env));
    }

    return corsResponse(Response.json({ error: 'not_found' }, { status: 404 }));
  } catch (err: any) {
    return corsResponse(Response.json({ error: 'internal_error', message: err.message || String(err) }, { status: 500 }));
  }
}

function corsResponse(res: Response): Response {
  const newHeaders = new Headers(res.headers);
  newHeaders.set('Access-Control-Allow-Origin', '*');
  newHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
  newHeaders.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: newHeaders,
  });
}

function isValidDomain(domain: string): boolean {
  const pattern = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
  return pattern.test(domain);
}

function todayString(): string {
  return new Date().toISOString().split('T')[0];
}



function generateKey(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function parseJSONL<T>(text: string): T[] {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      try {
        return JSON.parse(line) as T;
      } catch {
        return null;
      }
    })
    .filter(Boolean) as T[];
}

function toCSV(rows: Record<string, any>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = String(row[h] ?? '');
          return val.includes(',') ? `"${val}"` : val;
        })
        .join(','),
    ),
  ];
  return lines.join('\n');
}

// ─── HANDLERS ─────────────────────────────────────────────────────────────

async function handleGetStats(env: Env): Promise<Response> {
  const keysRes = await env.DNS_KV.list({ prefix: 'keys:' });
  const sitesRes = await env.DNS_KV.list({ prefix: 'sites:' });
  const rulesRes = await env.DNS_KV.list({ prefix: 'blocklist:' });

  let logText = "";
  try {
    const obj = await env.LOG_BUCKET.get(`logs/${todayString()}.jsonl`);
    if (obj) {
      logText = await obj.text();
    }
  } catch (err) {
    console.error("Error reading logs:", err);
  }

  const entries = parseJSONL<any>(logText);
  const queriesTotal = entries.length;
  const blockedEntries = entries.filter((e: any) => e.action === 'BLOCKED' || e.action === 'NXDOMAIN');
  const blockedToday = blockedEntries.length;
  const blockRate = queriesTotal > 0 ? Math.round((blockedToday / queriesTotal) * 100) : 0;

  // Top blocked domain
  const domainCount: Record<string, number> = {};
  for (const e of blockedEntries) {
    domainCount[e.domain] = (domainCount[e.domain] ?? 0) + 1;
  }
  const topBlockedDomain =
    Object.entries(domainCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Count active keys
  let activeKeys = 0;
  for (const key of keysRes.keys.slice(0, 100)) {
    const val = await env.DNS_KV.get(key.name);
    if (val) {
      try {
        if (JSON.parse(val).active === true) {
          activeKeys++;
        }
      } catch {}
    }
  }

  return Response.json({
    total_keys: keysRes.keys.length,
    active_keys: activeKeys,
    total_sites: sitesRes.keys.length,
    total_rules: rulesRes.keys.length,
    queries_today: queriesTotal,
    blocked_today: blockedToday,
    block_rate_today: blockRate,
    top_blocked_domain: topBlockedDomain,
  });
}

async function handleGetKeys(env: Env): Promise<Response> {
  const list = await env.DNS_KV.list({ prefix: 'keys:' });
  const records = await Promise.all(
    list.keys.map(async ({ name }) => {
      const raw = await env.DNS_KV.get(name);
      if (!raw) return null;
      const keyStr = name.slice('keys:'.length);
      try {
        const record = JSON.parse(raw);
        return {
          id: keyStr,
          masked: `${keyStr.slice(0, 4)}${'*'.repeat(24)}${keyStr.slice(-4)}`,
          ...record,
        };
      } catch {
        return null;
      }
    }),
  );
  return Response.json(records.filter(Boolean));
}

async function handlePostKeys(request: Request, env: Env): Promise<Response> {
  let body: { label?: string; notes?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (!body.label || typeof body.label !== 'string' || body.label.trim().length === 0) {
    return Response.json({ error: 'validation_error', message: 'label is required' }, { status: 422 });
  }
  if (body.label.trim().length > 64) {
    return Response.json({ error: 'validation_error', message: 'label max 64 chars' }, { status: 422 });
  }

  const key = generateKey();
  const record = {
    label: body.label.trim(),
    notes: (body.notes ?? '').trim(),
    created_at: new Date().toISOString(),
    active: true,
    last_used: null,
    query_count: 0,
  };

  await env.DNS_KV.put(`keys:${key}`, JSON.stringify(record));
  
  // Write audit log
  await env.DNS_KV.put(
    `audit:${new Date().toISOString()}`,
    JSON.stringify({ action: 'key_created', key_id: key.slice(0, 8), label: record.label, ts: new Date().toISOString() }),
    { expirationTtl: 30 * 24 * 3600 }
  ).catch(() => {});

  return Response.json(
    { id: key, ...record, masked: `${key.slice(0, 4)}${'*'.repeat(24)}${key.slice(-4)}` },
    { status: 201 }
  );
}

async function handlePatchKey(id: string, request: Request, env: Env): Promise<Response> {
  if (!/^[A-Za-z0-9]{32}$/.test(id)) {
    return Response.json({ error: 'invalid_id', message: 'Key ID must be 32 alphanumeric chars' }, { status: 400 });
  }

  let body: { label?: string; notes?: string; active?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const raw = await env.DNS_KV.get(`keys:${id}`);
  if (!raw) return Response.json({ error: 'key_not_found' }, { status: 404 });

  let record: any;
  try {
    record = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'record_corrupt' }, { status: 500 });
  }

  if (body.label !== undefined) {
    if (typeof body.label !== 'string' || body.label.trim().length === 0)
      return Response.json({ error: 'validation_error', message: 'label cannot be empty' }, { status: 422 });
    record.label = body.label.trim();
  }
  if (body.notes !== undefined) record.notes = String(body.notes).trim();
  if (body.active === false) {
    record.active = false;
    // Write audit log
    await env.DNS_KV.put(
      `audit:${new Date().toISOString()}`,
      JSON.stringify({ action: 'key_revoked', key_id: id.slice(0, 8), label: record.label, ts: new Date().toISOString() }),
      { expirationTtl: 30 * 24 * 3600 }
    ).catch(() => {});
  } else if (body.active === true) {
    record.active = true;
  }

  await env.DNS_KV.put(`keys:${id}`, JSON.stringify(record));
  return Response.json({ id, ...record });
}

async function handleDeleteKey(id: string, env: Env): Promise<Response> {
  if (!/^[A-Za-z0-9]{32}$/.test(id)) {
    return Response.json({ error: 'invalid_id' }, { status: 400 });
  }

  const raw = await env.DNS_KV.get(`keys:${id}`);
  if (!raw) return Response.json({ error: 'key_not_found' }, { status: 404 });

  let record: any;
  try {
    record = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'record_corrupt' }, { status: 500 });
  }

  if (record.active) {
    return Response.json(
      { error: 'key_still_active', message: 'Revoke the key before deleting it' },
      { status: 409 }
    );
  }

  await env.DNS_KV.delete(`keys:${id}`);
  return Response.json({ deleted: true, id });
}

async function handleGetRules(url: URL, env: Env): Promise<Response> {
  const search = url.searchParams.get('search') ?? '';
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10));
  const pageSize = 100;

  const list = await env.DNS_KV.list({ prefix: 'blocklist:' });
  let domains = list.keys.map(({ name }) => name.slice('blocklist:'.length));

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
}

async function handlePostRule(request: Request, env: Env): Promise<Response> {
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

  const existing = await env.DNS_KV.get(`blocklist:${domain}`);
  if (existing) {
    return Response.json({ error: 'already_blocked', message: 'Domain already in blocklist' }, { status: 409 });
  }

  await env.DNS_KV.put(`blocklist:${domain}`, '1');
  return Response.json({ domain, added: true }, { status: 201 });
}

async function handleDeleteRulesBulk(request: Request, env: Env): Promise<Response> {
  let body: { domains?: string[] };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  if (!body.domains || !Array.isArray(body.domains) || !body.domains.length) {
    return Response.json({ error: 'validation_error', message: 'domains array required' }, { status: 422 });
  }

  for (const d of body.domains) {
    await env.DNS_KV.delete(`blocklist:${d.toLowerCase().trim()}`);
  }

  return Response.json({ deleted: body.domains.length });
}

async function handleImportRules(request: Request, env: Env): Promise<Response> {
  let body: { url?: string; text?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  let rawText = body.text ?? '';

  if (body.url) {
    try {
      const res = await fetch(body.url, { headers: { Accept: 'text/plain' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      rawText = await res.text();
    } catch (err: any) {
      return Response.json({ error: 'url_fetch_failed', message: String(err) }, { status: 422 });
    }
  }

  if (!rawText.trim()) {
    return Response.json({ error: 'validation_error', message: 'No domains to import' }, { status: 422 });
  }

  const MAX_IMPORT = 10000;
  const domains = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim().toLowerCase())
    .filter((line) => line && isValidDomain(line))
    .filter((_, i) => i < MAX_IMPORT);

  if (!domains.length) {
    return Response.json({ error: 'no_valid_domains', message: 'No valid domains found in input' }, { status: 422 });
  }

  let added = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const domain of domains) {
    try {
      const existing = await env.DNS_KV.get(`blocklist:${domain}`);
      if (existing) {
        skipped++;
        continue;
      }
      await env.DNS_KV.put(`blocklist:${domain}`, '1');
      added++;
    } catch (err: any) {
      errors.push(`${domain}: ${String(err)}`);
    }
  }

  return Response.json({ added, skipped, errors: errors.slice(0, 20), total_parsed: domains.length });
}

const CONFIG_DEFAULTS: Record<string, string> = {
  session_ttl: '60',
  cookie_ttl: '86400',
  jwt_ttl: '3600',
  upstream_dns: 'https://9.9.9.9/dns-query',
  log_retention: '30',
};

async function handleGetSettings(env: Env): Promise<Response> {
  const config = { ...CONFIG_DEFAULTS };
  const keys = Object.keys(CONFIG_DEFAULTS);

  await Promise.all(
    keys.map(async (k) => {
      const val = await env.DNS_KV.get(`config:${k}`);
      if (val !== null) config[k] = val;
    })
  );

  return Response.json(config);
}

async function handlePatchSettings(request: Request, env: Env): Promise<Response> {
  let body: Record<string, string>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const ALLOWED_KEYS = ['session_ttl', 'cookie_ttl', 'jwt_ttl', 'upstream_dns', 'log_retention'];
  const updates = Object.entries(body).filter(([k]) => ALLOWED_KEYS.includes(k));
  if (!updates.length) {
    return Response.json({ error: 'no_valid_keys', message: `Valid keys: ${ALLOWED_KEYS.join(', ')}` }, { status: 422 });
  }

  // Validate values
  const validationErrors: Record<string, string> = {};
  for (const [k, v] of updates) {
    const value = String(v);
    if (k === 'session_ttl') {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 10 || n > 3600) validationErrors[k] = 'session_ttl must be 10–3600 seconds';
    } else if (k === 'cookie_ttl') {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 3600 || n > 604800) validationErrors[k] = 'cookie_ttl must be 1h–7d (3600–604800s)';
    } else if (k === 'jwt_ttl') {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 300 || n > 86400) validationErrors[k] = 'jwt_ttl must be 5m–24h (300–86400s)';
    } else if (k === 'upstream_dns') {
      try { new URL(value); } catch { validationErrors[k] = 'upstream_dns must be a valid URL'; }
    } else if (k === 'log_retention') {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 1 || n > 365) validationErrors[k] = 'log_retention must be 1–365 days';
    }
  }

  if (Object.keys(validationErrors).length) {
    return Response.json({ error: 'validation_error', fields: validationErrors }, { status: 422 });
  }

  await Promise.all(updates.map(([k, v]) => env.DNS_KV.put(`config:${k}`, String(v))));
  
  // Return updated config
  const config = { ...CONFIG_DEFAULTS };
  const keys = Object.keys(CONFIG_DEFAULTS);
  await Promise.all(
    keys.map(async (k) => {
      const val = await env.DNS_KV.get(`config:${k}`);
      if (val !== null) config[k] = val;
    })
  );

  return Response.json(config);
}

async function handleGetSites(env: Env): Promise<Response> {
  const list = await env.DNS_KV.list({ prefix: 'sites:' });
  const sites = await Promise.all(
    list.keys.map(async ({ name }) => {
      const raw = await env.DNS_KV.get(name);
      if (!raw) return null;
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })
  );
  return Response.json(sites.filter(Boolean));
}

async function handlePostSite(request: Request, env: Env): Promise<Response> {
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
  const existing = await env.DNS_KV.get(`sites:${domain}`);
  if (existing) {
    return Response.json({ error: 'domain_exists', message: 'This domain is already registered' }, { status: 409 });
  }

  const site = {
    domain,
    guard_enabled: true,
    created_at: new Date().toISOString(),
    notes: (body.notes ?? '').trim(),
    pattern: body.pattern ?? 'B',
  };

  await env.DNS_KV.put(`sites:${domain}`, JSON.stringify(site));
  return Response.json(site, { status: 201 });
}

async function handlePatchSite(domain: string, request: Request, env: Env): Promise<Response> {
  const raw = await env.DNS_KV.get(`sites:${domain}`);
  if (!raw) return Response.json({ error: 'site_not_found' }, { status: 404 });

  let site: any;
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
    site.pattern = body.pattern;
  }

  await env.DNS_KV.put(`sites:${domain}`, JSON.stringify(site));
  return Response.json(site);
}

async function handleDeleteSite(domain: string, env: Env): Promise<Response> {
  const existing = await env.DNS_KV.get(`sites:${domain}`);
  if (!existing) return Response.json({ error: 'site_not_found' }, { status: 404 });

  await env.DNS_KV.delete(`sites:${domain}`);
  return Response.json({ deleted: true, domain });
}

async function handleGetLogs(url: URL, env: Env): Promise<Response> {
  const date = url.searchParams.get('date') ?? new Date().toISOString().split('T')[0];
  const actionFilter = url.searchParams.get('action') ?? '';
  const domainFilter = url.searchParams.get('domain') ?? '';
  const deviceFilter = url.searchParams.get('device') ?? '';
  const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10));
  const pageSize = 100;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: 'invalid_date', message: 'date must be YYYY-MM-DD' }, { status: 400 });
  }

  let rawLog = "";
  try {
    const obj = await env.LOG_BUCKET.get(`logs/${date}.jsonl`);
    if (obj) {
      rawLog = await obj.text();
    }
  } catch {}

  if (!rawLog) {
    return Response.json({ entries: [], total: 0, page, page_size: pageSize, pages: 0 });
  }

  let entries = parseJSONL<any>(rawLog);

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
}

async function handleExportLogs(url: URL, env: Env): Promise<Response> {
  const date = url.searchParams.get('date') ?? new Date().toISOString().split('T')[0];
  const actionFilter = url.searchParams.get('action') ?? '';
  const domainFilter = url.searchParams.get('domain') ?? '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: 'invalid_date' }, { status: 400 });
  }

  let rawLog = "";
  try {
    const obj = await env.LOG_BUCKET.get(`logs/${date}.jsonl`);
    if (obj) {
      rawLog = await obj.text();
    }
  } catch {}

  let entries = rawLog ? parseJSONL<any>(rawLog) : [];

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
}

function dateRange(days: number): string[] {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    return d.toISOString().split('T')[0];
  });
}

async function handleGetAnalytics(env: Env): Promise<Response> {
  const dates = dateRange(7);

  const logResults = await Promise.allSettled(
    dates.map(async (date: string) => {
      try {
        const obj = await env.LOG_BUCKET.get(`logs/${date}.jsonl`);
        return obj ? await obj.text() : "";
      } catch {
        return "";
      }
    })
  );

  const allEntries: any[] = [];
  for (let i = 0; i < dates.length; i++) {
    const result = logResults[i];
    if (result.status === 'fulfilled' && result.value) {
      const entries = parseJSONL<any>(result.value);
      allEntries.push(...entries.map((e) => ({ ...e, date: dates[i] })));
    }
  }

  // 1. Queries over time (by date)
  const queriesOverTime = dates.map((date: string) => {
    const dayEntries = allEntries.filter((e) => e.date === date);
    return { date, total: dayEntries.length, blocked: dayEntries.filter((e) => e.action === 'BLOCKED').length };
  });

  // 2. Blocked vs Allowed (by date)
  const blockedVsAllowed = queriesOverTime;

  // 3. Top blocked domains (last 7 days)
  const domainCount: Record<string, number> = {};
  for (const e of allEntries.filter((e) => e.action === 'BLOCKED')) {
    domainCount[e.domain] = (domainCount[e.domain] ?? 0) + 1;
  }
  const topBlockedDomains = Object.entries(domainCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([domain, count]) => ({ domain, count }));

  // 4. Top active devices (by key_id)
  const deviceCount: Record<string, number> = {};
  for (const e of allEntries) {
    deviceCount[e.key_id] = (deviceCount[e.key_id] ?? 0) + 1;
  }
  const topDevices = Object.entries(deviceCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([key_id, count]) => ({ key_id, count }));

  // 5. Block rate gauge (today)
  const today = dates[dates.length - 1];
  const todayEntries = allEntries.filter((e) => e.date === today);
  const blockRateGauge =
    todayEntries.length > 0
      ? Math.round((todayEntries.filter((e) => e.action === 'BLOCKED').length / todayEntries.length) * 100)
      : 0;

  // 6. Query type distribution (last 7 days)
  const qtypeCount: Record<string, number> = {};
  for (const e of allEntries) {
    qtypeCount[e.qtype] = (qtypeCount[e.qtype] ?? 0) + 1;
  }
  const queryTypes = Object.entries(qtypeCount)
    .sort((a, b) => b[1] - a[1])
    .map(([qtype, count]) => ({ qtype, count }));

  return Response.json({
    queriesOverTime,
    blockedVsAllowed,
    topBlockedDomains,
    topDevices,
    blockRateGauge,
    queryTypes,
  });
}
