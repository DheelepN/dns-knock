/**
 * PATCH  /api/keys/[id] — update label/notes or revoke (active:false)
 * DELETE /api/keys/[id] — permanently delete a revoked key
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvGet, kvPut, kvDelete, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import type { DeviceKeyRecord } from '@/lib/types';

export const PATCH = withAuth(async (request: NextRequest, ctx: unknown) => {
  if (!isCfConfigured()) return cfConfigError();

  const { params } = ctx as { params: { id: string } };
  const id = params?.id;

  if (!id || !/^[A-Za-z0-9]{32}$/.test(id)) {
    return Response.json({ error: 'invalid_id', message: 'Key ID must be 32 alphanumeric chars' }, { status: 400 });
  }

  let body: { label?: string; notes?: string; active?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  const raw = await kvGet(`keys:${id}`).catch(() => null);
  if (!raw) return Response.json({ error: 'key_not_found' }, { status: 404 });

  let record: DeviceKeyRecord;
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
    await kvPut(
      `audit:${new Date().toISOString()}`,
      JSON.stringify({ action: 'key_revoked', key_id: id.slice(0, 8), label: record.label, ts: new Date().toISOString() }),
      30 * 24 * 3600,
    ).catch(() => {});
  }

  try {
    await kvPut(`keys:${id}`, JSON.stringify(record));
    return Response.json({ id, ...record });
  } catch (err) {
    return Response.json({ error: 'update_failed', message: String(err) }, { status: 500 });
  }
});

export const DELETE = withAuth(async (_req: NextRequest, ctx: unknown) => {
  if (!isCfConfigured()) return cfConfigError();

  const { params } = ctx as { params: { id: string } };
  const id = params?.id;

  if (!id || !/^[A-Za-z0-9]{32}$/.test(id)) {
    return Response.json({ error: 'invalid_id' }, { status: 400 });
  }

  const raw = await kvGet(`keys:${id}`).catch(() => null);
  if (!raw) return Response.json({ error: 'key_not_found' }, { status: 404 });

  let record: DeviceKeyRecord;
  try {
    record = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'record_corrupt' }, { status: 500 });
  }

  // Only allow deleting revoked keys
  if (record.active) {
    return Response.json(
      { error: 'key_still_active', message: 'Revoke the key before deleting it' },
      { status: 409 },
    );
  }

  try {
    await kvDelete(`keys:${id}`);
    return Response.json({ deleted: true, id });
  } catch (err) {
    return Response.json({ error: 'delete_failed', message: String(err) }, { status: 500 });
  }
});
