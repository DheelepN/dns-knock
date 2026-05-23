'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Globe, ShieldOff, Activity, Ban, TrendingUp, AlertCircle } from 'lucide-react';
import StatsCard from '@/components/StatsCard';
import type { DashboardStats } from '@/lib/types';

export default function HomePage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/stats', { headers: { Authorization: `Bearer ${process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? ''}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setError(data.message ?? data.error);
        else setStats(data as DashboardStats);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">DNS-Knock system overview · {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--success)', display: 'inline-block' }} className="pulse" />
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Live</span>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 10, padding: '0.75rem 1rem', marginBottom: '1.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center', color: 'var(--danger)' }}>
          <AlertCircle size={16} />
          <span style={{ fontSize: '0.85rem' }}>{error}</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="stats-grid" style={{ marginBottom: '2rem' }}>
        <StatsCard label="Device Keys" value={stats?.total_keys ?? 0} icon={<KeyRound size={18} />} accent="primary"
          trendLabel={`${stats?.active_keys ?? 0} active`} trend="neutral" loading={loading} />
        <StatsCard label="Protected Sites" value={stats?.total_sites ?? 0} icon={<Globe size={18} />} accent="primary" loading={loading} />
        <StatsCard label="Blocklist Rules" value={stats?.total_rules ?? 0} icon={<ShieldOff size={18} />} accent="warning" loading={loading} />
        <StatsCard label="Queries Today" value={stats?.queries_today ?? 0} icon={<Activity size={18} />} accent="success" loading={loading} />
        <StatsCard label="Blocked Today" value={stats?.blocked_today ?? 0} icon={<Ban size={18} />} accent="danger" loading={loading} />
        <StatsCard label="Block Rate" value={`${stats?.block_rate_today ?? 0}%`} icon={<TrendingUp size={18} />}
          accent={stats && stats.block_rate_today > 50 ? 'danger' : 'warning'} loading={loading} />
      </div>

      {/* Top blocked domain */}
      {stats?.top_blocked_domain && (
        <div className="card" style={{ marginBottom: '1.5rem' }}>
          <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>Top Blocked Domain Today</p>
          <code className="mono" style={{ fontSize: '0.9rem' }}>{stats.top_blocked_domain}</code>
        </div>
      )}

      {/* Quick actions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem' }}>
        {[
          { href: '/keys/new', label: 'Add Device Key', desc: 'Generate a new resolver credential', color: 'var(--primary)' },
          { href: '/rules', label: 'Manage Blocklist', desc: 'Add or import domains to block', color: 'var(--warning)' },
          { href: '/logs', label: 'View Query Logs', desc: 'Browse and export resolver activity', color: 'var(--accent)' },
          { href: '/analytics', label: 'Analytics', desc: 'Charts and trends over time', color: 'var(--success)' },
        ].map((action) => (
          <a key={action.href} href={action.href} style={{ textDecoration: 'none' }}>
            <div className="card" style={{ cursor: 'pointer', borderLeft: `3px solid ${action.color}` }}>
              <p style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.9rem', marginBottom: '0.25rem' }}>{action.label}</p>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>{action.desc}</p>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
