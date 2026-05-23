'use client';

import { useEffect, useState, useCallback } from 'react';
import { Plus, Trash2, Upload, Search, AlertCircle, ShieldOff } from 'lucide-react';
import Modal from '@/components/Modal';
import { isValidDomain } from '@/lib/utils';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

interface Rule { domain: string; }
interface PageInfo { total: number; page: number; pages: number; }

export default function RulesPage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState<PageInfo>({ total: 0, page: 1, pages: 1 });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [newDomain, setNewDomain] = useState('');
  const [importText, setImportText] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ added: number; skipped: number } | null>(null);

  const fetchRules = useCallback(async (p = 1, s = search) => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ page: String(p), search: s });
      const res = await fetch(`/api/rules?${params}`, { headers: { Authorization: `Bearer ${ADMIN()}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setRules(data.rules); setPageInfo({ total: data.total, page: data.page, pages: data.pages });
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setLoading(false); }
  }, [search]);

  useEffect(() => { fetchRules(1, ''); }, [fetchRules]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault(); setPage(1); fetchRules(1, search);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidDomain(newDomain.trim())) { setError('Invalid domain'); return; }
    setAdding(true); setError(null);
    try {
      const res = await fetch('/api/rules', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: newDomain.trim() }),
      });
      if (!res.ok) throw new Error((await res.json()).message ?? 'Failed');
      setNewDomain(''); setShowAdd(false); fetchRules(page);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setAdding(false); }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault(); setImporting(true); setError(null);
    try {
      const res = await fetch('/api/rules/import', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim() || undefined, text: importText.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setImportResult({ added: data.added, skipped: data.skipped }); fetchRules(1, '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed'); }
    finally { setImporting(false); }
  };

  const handleBulkDelete = async () => {
    if (!selected.size) return;
    try {
      await fetch('/api/rules', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ domains: Array.from(selected) }),
      });
      setSelected(new Set()); fetchRules(page);
    } catch (e) { setError(e instanceof Error ? e.message : 'Delete failed'); }
  };

  const toggleSelect = (domain: string) => {
    setSelected((prev) => { const n = new Set(prev); if (n.has(domain)) n.delete(domain); else n.add(domain); return n; });
  };

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Blocklist</h1><p className="page-subtitle">{pageInfo.total.toLocaleString()} blocked domains</p></div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {selected.size > 0 && <button className="btn btn-danger" onClick={handleBulkDelete}><Trash2 size={14} /> Delete {selected.size}</button>}
          <button className="btn btn-ghost" onClick={() => setShowImport(true)}><Upload size={14} /> Import</button>
          <button className="btn btn-primary" onClick={() => setShowAdd(true)}><Plus size={14} /> Add Domain</button>
        </div>
      </div>

      {error && <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center', fontSize: '0.85rem' }}><AlertCircle size={15} /> {error}<button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}>✕</button></div>}

      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }} />
          <input id="blocklist-search" className="input" style={{ paddingLeft: '2.25rem' }} placeholder="Search domains..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-ghost"><Search size={14} /> Search</button>
        {search && <button type="button" className="btn btn-ghost" onClick={() => { setSearch(''); fetchRules(1, ''); }}>Clear</button>}
      </form>

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr>
            <th style={{ width: 40 }}><input type="checkbox" onChange={(e) => setSelected(e.target.checked ? new Set(rules.map((r) => r.domain)) : new Set())} /></th>
            <th>Domain</th>
            <th style={{ width: 80 }}>Remove</th>
          </tr></thead>
          <tbody>
            {loading && <tr><td colSpan={3} style={{ textAlign: 'center', padding: '3rem' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>}
            {!loading && !rules.length && <tr><td colSpan={3} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}><ShieldOff size={32} style={{ marginBottom: 8, opacity: 0.3 }} /><br />No blocked domains{search ? ' matching your search' : ''}.</td></tr>}
            {rules.map((rule) => (
              <tr key={rule.domain}>
                <td><input type="checkbox" checked={selected.has(rule.domain)} onChange={() => toggleSelect(rule.domain)} /></td>
                <td><code className="mono" style={{ fontSize: '0.82rem' }}>{rule.domain}</code></td>
                <td><button className="btn btn-danger" style={{ padding: '0.25rem 0.5rem', fontSize: '0.7rem' }} onClick={() => { setSelected(new Set([rule.domain])); handleBulkDelete(); }}><Trash2 size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {pageInfo.pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginTop: '1rem' }}>
          <button className="btn btn-ghost" onClick={() => { setPage(p => p - 1); fetchRules(page - 1); }} disabled={page <= 1}>← Prev</button>
          <span style={{ padding: '0.5rem 0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Page {page} of {pageInfo.pages}</span>
          <button className="btn btn-ghost" onClick={() => { setPage(p => p + 1); fetchRules(page + 1); }} disabled={page >= pageInfo.pages}>Next →</button>
        </div>
      )}

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Block Domain">
        <form onSubmit={handleAdd}>
          <div style={{ marginBottom: '1rem' }}><label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Domain *</label><input id="block-domain" className="input" type="text" placeholder="ads.example.com" value={newDomain} onChange={(e) => setNewDomain(e.target.value)} required /></div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-faint)', marginBottom: '1.25rem' }}>Subdomains are automatically blocked when a parent domain is blocked.</p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setShowAdd(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={adding}>{adding ? <span className="spinner" /> : <ShieldOff size={14} />} Block Domain</button>
          </div>
        </form>
      </Modal>

      <Modal open={showImport} onClose={() => { setShowImport(false); setImportResult(null); }} title="Import Blocklist" size="lg">
        {importResult ? (
          <div style={{ textAlign: 'center', padding: '1rem' }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>✓</div>
            <p style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Import Complete</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{importResult.added} added · {importResult.skipped} skipped (duplicates)</p>
            <button className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => { setShowImport(false); setImportResult(null); }}>Done</button>
          </div>
        ) : (
          <form onSubmit={handleImport}>
            <div style={{ marginBottom: '1rem' }}><label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Import from URL (one domain per line)</label><input id="import-url" className="input" type="url" placeholder="https://raw.githubusercontent.com/.../domains.txt" value={importUrl} onChange={(e) => setImportUrl(e.target.value)} /></div>
            <div style={{ marginBottom: '1.25rem' }}><label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Or paste domains (one per line)</label><textarea id="import-text" className="input" rows={8} placeholder="evil.com\nads.tracker.io\n..." value={importText} onChange={(e) => setImportText(e.target.value)} style={{ resize: 'vertical', fontFamily: 'var(--mono)', fontSize: '0.8rem' }} /></div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={() => setShowImport(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={importing || (!importUrl.trim() && !importText.trim())}>{importing ? <span className="spinner" /> : <Upload size={14} />} Import</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
