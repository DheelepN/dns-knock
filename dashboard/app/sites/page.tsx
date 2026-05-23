'use client';

import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, RefreshCw, Globe, AlertCircle, ToggleLeft, ToggleRight } from 'lucide-react';
import Modal from '@/components/Modal';
import { isValidDomain, relativeTime } from '@/lib/utils';
import type { ProtectedSite } from '@/lib/types';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

export default function SitesPage() {
  const [sites, setSites] = useState<ProtectedSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newDomain, setNewDomain] = useState('');
  const [newPattern, setNewPattern] = useState<'A' | 'B' | 'AB'>('B');
  const [newNotes, setNewNotes] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<ProtectedSite | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchSites = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch('/api/sites', { headers: { Authorization: `Bearer ${ADMIN()}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setSites(data);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchSites(); }, [fetchSites]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomain.trim() || !isValidDomain(newDomain.trim())) {
      setError('Enter a valid domain name'); return;
    }
    setAdding(true); setError(null);
    try {
      const res = await fetch('/api/sites', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: newDomain.trim(), pattern: newPattern, notes: newNotes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setNewDomain(''); setNewNotes(''); setNewPattern('B'); setShowAdd(false);
      await fetchSites();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed to add site'); }
    finally { setAdding(false); }
  };

  const handleToggleGuard = async (site: ProtectedSite) => {
    try {
      await fetch(`/api/sites/${encodeURIComponent(site.domain)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ guard_enabled: !site.guard_enabled }),
      });
      await fetchSites();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
  };

  const handleDelete = async (site: ProtectedSite) => {
    setDeleting(true);
    try {
      await fetch(`/api/sites/${encodeURIComponent(site.domain)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${ADMIN()}` },
      });
      setDeleteConfirm(null); await fetchSites();
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setDeleting(false); }
  };

  const patternLabel = (p: string) => ({ A: 'Site Guard', B: 'SDK', AB: 'Both' })[p] ?? p;

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Protected Sites</h1><p className="page-subtitle">Track domains protected by DNS-Knock</p></div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-ghost" onClick={fetchSites} disabled={loading}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={14} /> Add Site</button>
        </div>
      </div>

      {error && <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center', fontSize: '0.85rem' }}><AlertCircle size={15} /> {error}<button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}>✕</button></div>}

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Domain</th><th>Pattern</th><th>Guard</th><th>Added</th><th>Notes</th><th>Actions</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>}
            {!loading && !sites.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}>No sites yet. Add one to track DNS-Knock protected domains.</td></tr>}
            {sites.map((site) => (
              <tr key={site.domain}>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Globe size={14} style={{ color: 'var(--primary)' }} /><span style={{ fontFamily: 'var(--mono)', fontSize: '0.85rem' }}>{site.domain}</span></div></td>
                <td><span className="badge badge-neutral">{patternLabel(site.pattern)}</span></td>
                <td>
                  <button onClick={() => handleToggleGuard(site)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: site.guard_enabled ? 'var(--success)' : 'var(--text-faint)', display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.8rem' }}>
                    {site.guard_enabled ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                    {site.guard_enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{relativeTime(site.created_at)}</td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{site.notes || '—'}</td>
                <td><button className="btn btn-danger" style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }} onClick={() => setDeleteConfirm(site)}><Trash2 size={13} /> Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Protected Site">
        <form onSubmit={handleAdd}>
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Domain *</label>
            <input id="site-domain" className="input" type="text" placeholder="myapp.example.com" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} required />
          </div>
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Pattern</label>
            <select id="site-pattern" className="input" value={newPattern} onChange={(e) => setNewPattern(e.target.value as 'A' | 'B' | 'AB')}>
              <option value="B">SDK (Pattern B) — app hosted anywhere</option>
              <option value="A">Site Guard (Pattern A) — Cloudflare-proxied</option>
              <option value="AB">Both — maximum protection</option>
            </select>
          </div>
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Notes (optional)</label>
            <input id="site-notes" className="input" type="text" placeholder="Internal project, team notes..." value={newNotes} onChange={(e) => setNewNotes(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setShowAdd(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={adding}>{adding ? <span className="spinner" /> : <Plus size={14} />} Add Site</button>
          </div>
        </form>
      </Modal>

      {/* Delete confirm */}
      <Modal open={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Remove Site?">
        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '1.25rem' }}>Remove <code className="mono">{deleteConfirm?.domain}</code> from the protected sites list? This does not affect the SDK or Worker configuration.</p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-ghost" onClick={() => setDeleteConfirm(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={() => deleteConfirm && handleDelete(deleteConfirm)} disabled={deleting}>Remove Site</button>
        </div>
      </Modal>
    </div>
  );
}
