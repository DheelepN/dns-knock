'use client';

import { useEffect, useState } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';
const COLORS = ['#00b4d8', '#7c3aed', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#3b82f6', '#ec4899', '#14b8a6', '#f97316'];

interface AnalyticsData {
  queriesOverTime: Array<{ date: string; total: number; blocked: number }>;
  blockedVsAllowed: Array<{ date: string; total: number; blocked: number }>;
  topBlockedDomains: Array<{ domain: string; count: number }>;
  topDevices: Array<{ key_id: string; count: number }>;
  blockRateGauge: number;
  queryTypes: Array<{ qtype: string; count: number }>;
}

interface PieLabelProps {
  name?: string;
  percent?: number;
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = () => {
    setLoading(true); setError(null);
    fetch('/api/analytics', { headers: { Authorization: `Bearer ${ADMIN()}` } })
      .then((r) => r.json())
      .then((d) => { if (d.error) throw new Error(d.message ?? d.error); setData(d); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const chartStyle = { background: 'transparent', border: '1px solid var(--border)', borderRadius: 10, padding: '1.25rem' };
  const labelStyle = { fill: 'var(--text-muted)', fontSize: 11 };
  const gridStyle = { stroke: 'var(--border)', strokeDasharray: '3 3' };

  if (loading) return (
    <div><div className="page-header"><h1 className="page-title">Analytics</h1></div>
    <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}><div className="spinner" /></div></div>
  );

  if (error) return (
    <div><div className="page-header"><h1 className="page-title">Analytics</h1></div>
    <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 10, padding: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center' }}>
      <AlertCircle size={16} /> {error}
    </div></div>
  );

  const allowedData = data?.blockedVsAllowed.map((d) => ({ ...d, allowed: d.total - d.blocked })) ?? [];

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Analytics</h1><p className="page-subtitle">Last 7 days of resolver activity</p></div>
        <button className="btn btn-ghost" onClick={fetchData}><RefreshCw size={14} /> Refresh</button>
      </div>

      {/* Block rate gauge */}
      <div className="card" style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '2rem' }}>
        <div>
          <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>{"Today's Block Rate"}</p>
          <div style={{ fontSize: '3rem', fontWeight: 800, lineHeight: 1, color: (data?.blockRateGauge ?? 0) > 50 ? 'var(--danger)' : 'var(--success)' }}>
            {data?.blockRateGauge ?? 0}%
          </div>
        </div>
        <div style={{ flex: 1, height: 12, background: 'var(--bg)', borderRadius: 6, overflow: 'hidden' }}>
          <div style={{ width: `${data?.blockRateGauge ?? 0}%`, height: '100%', background: (data?.blockRateGauge ?? 0) > 50 ? 'var(--danger)' : 'var(--success)', borderRadius: 6, transition: 'width 0.5s' }} />
        </div>
      </div>

      {/* Charts grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.25rem', marginBottom: '1.25rem' }}>
        {/* Queries over time */}
        <div style={chartStyle}>
          <p style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Queries Over Time</p>
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={data?.queriesOverTime ?? []}>
              <CartesianGrid {...gridStyle} />
              <XAxis dataKey="date" tick={labelStyle} tickFormatter={(v) => v.slice(5)} />
              <YAxis tick={labelStyle} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="total" stroke="#00b4d8" strokeWidth={2} dot={false} name="Total" />
              <Line type="monotone" dataKey="blocked" stroke="#ef4444" strokeWidth={2} dot={false} name="Blocked" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Blocked vs Allowed */}
        <div style={chartStyle}>
          <p style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Blocked vs Allowed</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={allowedData}>
              <CartesianGrid {...gridStyle} />
              <XAxis dataKey="date" tick={labelStyle} tickFormatter={(v) => v.slice(5)} />
              <YAxis tick={labelStyle} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="allowed" stackId="a" fill="#22c55e" name="Allowed" />
              <Bar dataKey="blocked" stackId="a" fill="#ef4444" name="Blocked" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Top blocked domains */}
        <div style={chartStyle}>
          <p style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Top Blocked Domains</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data?.topBlockedDomains ?? []} layout="vertical">
              <CartesianGrid {...gridStyle} />
              <XAxis type="number" tick={labelStyle} />
              <YAxis type="category" dataKey="domain" tick={labelStyle} width={120} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="count" fill="#ef4444" name="Blocks" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Query type distribution */}
        <div style={chartStyle}>
          <p style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Query Type Distribution</p>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={data?.queryTypes ?? []} dataKey="count" nameKey="qtype" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }: PieLabelProps) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`} labelLine={false}>
                {(data?.queryTypes ?? []).map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top devices */}
      <div style={chartStyle}>
        <p style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Top Active Devices (by key_id)</p>
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={data?.topDevices ?? []} layout="vertical">
            <CartesianGrid {...gridStyle} />
            <XAxis type="number" tick={labelStyle} />
            <YAxis type="category" dataKey="key_id" tick={labelStyle} width={80} />
            <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
            <Bar dataKey="count" fill="#7c3aed" name="Queries" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
