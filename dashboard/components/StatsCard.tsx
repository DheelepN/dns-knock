import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface StatsCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  trendLabel?: string;
  accent?: 'primary' | 'success' | 'danger' | 'warning';
  loading?: boolean;
}

const ACCENT_MAP = {
  primary: 'var(--primary)',
  success: 'var(--success)',
  danger:  'var(--danger)',
  warning: 'var(--warning)',
};

export default function StatsCard({
  label, value, icon, trend, trendLabel, accent = 'primary', loading,
}: StatsCardProps) {
  const color = ACCENT_MAP[accent];

  return (
    <div className="card" style={{ position: 'relative', overflow: 'hidden' }}>
      {/* Glow accent */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: 2,
        background: `linear-gradient(90deg, ${color}, transparent)`,
      }} />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>
            {label}
          </p>
          {loading ? (
            <div style={{ height: 28, width: 80, background: 'var(--border)', borderRadius: 6, animation: 'pulse 1.5s infinite' }} />
          ) : (
            <p style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1, margin: 0 }}>
              {typeof value === 'number' ? value.toLocaleString() : value}
            </p>
          )}
          {trendLabel && (
            <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: 4 }}>
              {trend === 'up' && <TrendingUp size={12} style={{ color: 'var(--success)' }} />}
              {trend === 'down' && <TrendingDown size={12} style={{ color: 'var(--danger)' }} />}
              {trend === 'neutral' && <Minus size={12} />}
              {trendLabel}
            </p>
          )}
        </div>
        {icon && (
          <div style={{
            width: 40, height: 40, borderRadius: 10,
            background: `${color}20`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color,
          }}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}
