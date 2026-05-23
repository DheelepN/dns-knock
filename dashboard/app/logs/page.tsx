'use client';

import { useEffect, useState, useCallback } from 'react';
import { Download, RefreshCw, Search, AlertCircle, FileText } from 'lucide-react';
import type { LogEntry } from '@/lib/types';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

const ACTION_COLORS: Record<string, string> = {
  ALLOWED: 'badge-allowed',
  BLOCKED: 'badge-blocked',
  KEY_INVALID: 'badge-revoked',
  NXDOMAIN: 'badge-warning',
};

export default function LogsPage() {
  const today = new Date().toISOString().split('T')[0];
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [date, setDate] = useState(today);
  const [actionFilter, setActionFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async (p = 1) => {
    setLoading(true); setError(null);
    try {
      const params = new URLSearchParams({ date, page: String(p), action: actionFilter, domain: domainFilter });
      const res = await fetch(`/api/logs?${params}`, { headers: { Authorization: `Bearer ${ADMIN()}` } });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setEntries(data.entries); setTotal(data.total); setPages(data.pages);
    } catch (e) { setError(e instanceof Error ? e.message : 'Failed'); }
    finally { setLoading(false); }
  }, [date, actionFilter, domainFilter]);

  useEffect(() => { setPage(1); fetchLogs(1); }, [date, actionFilter, fetchLogs]);

  const handleExport = () => {
    const params = new URLSearchParams({ date, action: actionFilter, domain: domainFilter });
    const url = `/api/logs/export?${params}`;
    const a = document.createElement('a');
    a.href = url; a.download = `dns-knock-logs-${date}.csv`;
    // Add auth header via fetch then create blob URL
    fetch(url, { headers: { Authorization: `Bearer ${ADMIN()}` } })
      .then((r) => r.blob())
      .then((blob) => { const burl = URL.createObjectURL(blob); a.href = burl; a.click(); URL.revokeObjectURL(burl); });
  };

  const formatTime = (ts: string) => {
    try { return new Date(ts).toLocaleTimeString(); } catch { return ts; }
  };

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Query Logs</h1><p className="page-subtitle">{total.toLocaleString()} entries for {date}</p></div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button className="btn btn-ghost" onClick={() => fetchLogs(page)} disabled={loading}><RefreshCw size={14} /> Refresh</button>
          <button className="btn btn-ghost" onClick={handleExport}><Download size={14} /> Export CSV</button>
        </div>
      </div>

      {error && <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center', fontSize: '0.85rem' }}><AlertCircle size={15} /> {error}</div>}

      {/* Filters */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <input id="log-date" type="date" className="input" style={{ width: 'auto' }} value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        <select id="log-action" className="input" style={{ width: 'auto', minWidth: 160 }} value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="">All Actions</option>
          <option value="ALLOWED">Allowed</option>
          <option value="BLOCKED">Blocked</option>
          <option value="KEY_INVALID">Invalid Key</option>
          <option value="NXDOMAIN">NXDOMAIN</option>
        </select>
        <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
          <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-faint)' }} />
          <input id="log-domain" className="input" style={{ paddingLeft: '2.25rem' }} placeholder="Filter by domain..." value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && fetchLogs(1)} />
        </div>
        <button className="btn btn-ghost" onClick={() => fetchLogs(1)}><Search size={14} /> Apply</button>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Time</th><th>Device</th><th>Domain</th><th>Type</th><th>Action</th><th>Latency</th></tr></thead>
          <tbody>
            {loading && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem' }}><div className="spinner" style={{ margin: '0 auto' }} /></td></tr>}
            {!loading && !entries.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-faint)' }}><FileText size={32} style={{ marginBottom: 8, opacity: 0.3 }} /><br />No log entries found for the selected filters.</td></tr>}
            {entries.map((entry, i) => (
              <tr key={i}>
                <td style={{ fontSize: '0.78rem', fontFamily: 'var(--mono)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatTime(entry.ts)}</td>
                <td><code className="mono" style={{ fontSize: '0.75rem' }}>{entry.key_id}</code></td>
                <td><span style={{ fontFamily: 'var(--mono)', fontSize: '0.82rem' }}>{entry.domain}</span></td>
                <td><span className="badge badge-neutral">{entry.qtype}</span></td>
                <td><span className={`badge ${ACTION_COLORS[entry.action] ?? 'badge-neutral'}`}>{entry.action}</span></td>
                <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{entry.latency_ms}ms</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginTop: '1rem' }}>
          <button className="btn btn-ghost" onClick={() => { setPage(p => p - 1); fetchLogs(page - 1); }} disabled={page <= 1}>← Prev</button>
          <span style={{ padding: '0.5rem 0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Page {page} of {pages}</span>
          <button className="btn btn-ghost" onClick={() => { setPage(p => p + 1); fetchLogs(page + 1); }} disabled={page >= pages}>Next →</button>
        </div>
      )}
    </div>
  );
}
