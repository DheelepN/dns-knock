/**
 * GET   /api/settings — read current config
 * PATCH /api/settings — update config values
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { getConfig, setConfig, isCfConfigured, cfConfigError } from '@/lib/cf-api';

const ALLOWED_KEYS = ['session_ttl', 'cookie_ttl', 'jwt_ttl', 'upstream_dns', 'log_retention'] as const;
type ConfigKey = typeof ALLOWED_KEYS[number];

function validateConfigValue(key: ConfigKey, value: string): string | null {
  switch (key) {
    case 'session_ttl': {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 10 || n > 3600) return 'session_ttl must be 10–3600 seconds';
      break;
    }
    case 'cookie_ttl': {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 3600 || n > 604800) return 'cookie_ttl must be 1h–7d (3600–604800s)';
      break;
    }
    case 'jwt_ttl': {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 300 || n > 86400) return 'jwt_ttl must be 5m–24h (300–86400s)';
      break;
    }
    case 'upstream_dns': {
      try { new URL(value); } catch { return 'upstream_dns must be a valid URL'; }
      break;
    }
    case 'log_retention': {
      const n = parseInt(value, 10);
      if (isNaN(n) || n < 1 || n > 365) return 'log_retention must be 1–365 days';
      break;
    }
  }
  return null;
}

export const GET = withAuth(async () => {
  if (!isCfConfigured()) return cfConfigError();

  try {
    const config = await getConfig();
    return Response.json(config);
  } catch (err) {
    return Response.json({ error: 'fetch_failed', message: String(err) }, { status: 500 });
  }
});

export const PATCH = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  let body: Record<string, string>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const updates = Object.entries(body).filter(([k]) => ALLOWED_KEYS.includes(k as ConfigKey));
  if (!updates.length) {
    return Response.json({ error: 'no_valid_keys', message: `Valid keys: ${ALLOWED_KEYS.join(', ')}` }, { status: 422 });
  }

  const validationErrors: Record<string, string> = {};
  for (const [k, v] of updates) {
    const err = validateConfigValue(k as ConfigKey, String(v));
    if (err) validationErrors[k] = err;
  }
  if (Object.keys(validationErrors).length) {
    return Response.json({ error: 'validation_error', fields: validationErrors }, { status: 422 });
  }

  try {
    await Promise.all(updates.map(([k, v]) => setConfig(k, String(v))));
    const config = await getConfig();
    return Response.json(config);
  } catch (err) {
    return Response.json({ error: 'update_failed', message: String(err) }, { status: 500 });
  }
});
