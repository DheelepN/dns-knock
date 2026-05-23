'use client';

import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, ToggleLeft, Eye, EyeOff, RefreshCw, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import Modal from '@/components/Modal';
import CopyButton from '@/components/CopyButton';
import { relativeTime } from '@/lib/utils';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

interface Key {
  id: string;
  masked: string;
  label: string;
  notes: string;
  created_at: string;
  active: boolean;
  last_used: string | null;
  query_count: number;
}

export default function KeysPage() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ type: 'revoke' | 'delete'; key: Key } | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/keys', { headers: { Authorization: `Bearer ${ADMIN()}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setKeys(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load keys');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchKeys(); }, [fetchKeys]);

  const handleRevoke = async (key: Key) => {
    setRevokingId(key.id);
    try {
      const res = await fetch(`/api/keys/${key.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: false }),
      });
      if (!res.ok) throw new Error((await res.json()).message ?? 'Failed');
      await fetchKeys();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Revoke failed');
    } finally {
      setRevokingId(null);
      setConfirmModal(null);
    }
  };

  const handleDelete = async (key: Key) => {
    setDeletingId(key.id);
    try {
      const res = await fetch(`/api/keys/${key.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ADMIN()}` },
      });
      if (!res.ok) throw new Error((await res.json()).message ?? 'Failed');
      await fetchKeys();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setDeletingId(null);
      setConfirmModal(null);
    }
  };

  const toggleReveal = (id: string) => {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Device Keys</h1>
          <p className="page-subtitle">Manage resolver credentials for authorized devices</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-ghost" onClick={fetchKeys} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <Link href="/keys/new" className="btn btn-primary"><Plus size={14} /> New Key</Link>
        </div>
      </div>

      {error && (
        <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 10, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center' }}>
          <AlertCircle size={15} /> {error}
          <button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Label</th>
              <th>Key</th>
              <th>Status</th>
              <th>Created</th>
              <th>Last Used</th>
              <th>Queries</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}>
                <div className="spinner" style={{ margin: '0 auto' }} />
              </td></tr>
            )}
            {!loading && !keys.length && (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}>
                No device keys yet. <Link href="/keys/new" style={{ color: 'var(--primary)' }}>Create one →</Link>
              </td></tr>
            )}
            {keys.map((key) => (
              <tr key={key.id}>
                <td>
                  <span style={{ fontWeight: 500 }}>{key.label}</span>
                  {key.notes && <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '2px 0 0' }}>{key.notes}</p>}
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <code className="mono" style={{ fontSize: '0.75rem' }}>
                      {revealedKeys.has(key.id) ? key.id : key.masked}
                    </code>
                    <button onClick={() => toggleReveal(key.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-faint)', padding: 2 }}>
                      {revealedKeys.has(key.id) ? <EyeOff size={12} /> : <Eye size={12} />}
                    </button>
                    {revealedKeys.has(key.id) && <CopyButton text={key.id} />}
                  </div>
                </td>
                <td>
                  <span className={`badge ${key.active ? 'badge-active' : 'badge-revoked'}`}>
                    {key.active ? '● Active' : '✕ Revoked'}
                  </span>
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{relativeTime(key.created_at)}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{relativeTime(key.last_used)}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{key.query_count.toLocaleString()}</td>
                <td>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {key.active && (
                      <button
                        className="btn btn-ghost"
                        style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                        onClick={() => setConfirmModal({ type: 'revoke', key })}
                        disabled={revokingId === key.id}
                      >
                        <ToggleLeft size={13} /> Revoke
                      </button>
                    )}
                    {!key.active && (
                      <button
                        className="btn btn-danger"
                        style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                        onClick={() => setConfirmModal({ type: 'delete', key })}
                        disabled={deletingId === key.id}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Confirm Modal */}
      <Modal open={!!confirmModal} onClose={() => setConfirmModal(null)} title={confirmModal?.type === 'revoke' ? 'Revoke Key?' : 'Delete Key?'}>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', lineHeight: 1.6, marginBottom: '1.25rem' }}>
          {confirmModal?.type === 'revoke'
            ? `Revoking "${confirmModal?.key.label}" will block this device from all protected apps within 5 seconds. This cannot be undone from the dashboard.`
            : `Permanently delete "${confirmModal?.key.label}"? This action cannot be undone.`
          }
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setConfirmModal(null)}>Cancel</button>
          <button
            className="btn btn-danger"
            onClick={() => confirmModal && (confirmModal.type === 'revoke' ? handleRevoke(confirmModal.key) : handleDelete(confirmModal.key))}
          >
            {confirmModal?.type === 'revoke' ? 'Revoke Key' : 'Delete Permanently'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
