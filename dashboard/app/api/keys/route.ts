/**
 * GET  /api/keys — list all device keys (masked)
 * POST /api/keys — create a new device key
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvList, kvGet, kvPut, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { generateKey } from '@/lib/utils';
import type { DeviceKeyRecord } from '@/lib/types';

export const GET = withAuth(async () => {
  if (!isCfConfigured()) return cfConfigError();

  try {
    const { keys } = await kvList('keys:');
    const records = await Promise.all(
      keys.map(async ({ name }) => {
        const raw = await kvGet(name).catch(() => null);
        if (!raw) return null;
        const keyStr = name.slice('keys:'.length);
        try {
          const record: DeviceKeyRecord = JSON.parse(raw);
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
    const filtered = records.filter(Boolean);
    return Response.json(filtered);
  } catch (err) {
    console.error('GET /api/keys error:', err);
    return Response.json({ error: 'fetch_failed', message: String(err) }, { status: 500 });
  }
});

export const POST = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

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
  const record: DeviceKeyRecord = {
    label: body.label.trim(),
    notes: (body.notes ?? '').trim(),
    created_at: new Date().toISOString(),
    active: true,
    last_used: null,
    query_count: 0,
  };

  try {
    await kvPut(`keys:${key}`, JSON.stringify(record));
    // Write audit log
    await kvPut(
      `audit:${new Date().toISOString()}`,
      JSON.stringify({ action: 'key_created', key_id: key.slice(0, 8), label: record.label, ts: new Date().toISOString() }),
      30 * 24 * 3600,
    ).catch(() => {}); // audit write is best-effort
    return Response.json(
      { id: key, ...record, masked: `${key.slice(0, 4)}${'*'.repeat(24)}${key.slice(-4)}` },
      { status: 201 },
    );
  } catch (err) {
    console.error('POST /api/keys error:', err);
    return Response.json({ error: 'create_failed', message: String(err) }, { status: 500 });
  }
});
