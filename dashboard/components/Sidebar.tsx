'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  KeyRound,
  Globe,
  ShieldOff,
  ScrollText,
  BarChart3,
  Smartphone,
  Code2,
  Settings,
  Zap,
} from 'lucide-react';

const NAV = [
  { section: 'Overview' },
  { href: '/',           label: 'Dashboard',       icon: LayoutDashboard },
  { href: '/analytics',  label: 'Analytics',        icon: BarChart3 },
  { section: 'Access Control' },
  { href: '/keys',       label: 'Device Keys',      icon: KeyRound },
  { href: '/sites',      label: 'Protected Sites',  icon: Globe },
  { href: '/rules',      label: 'Blocklist',        icon: ShieldOff },
  { section: 'Monitoring' },
  { href: '/logs',       label: 'Query Logs',       icon: ScrollText },
  { section: 'Setup' },
  { href: '/devices',    label: 'Device Onboarding', icon: Smartphone },
  { href: '/sdk',        label: 'SDK Guide',        icon: Code2 },
  { href: '/settings',   label: 'Settings',         icon: Settings },
];

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div style={{
          width: 28, height: 28,
          background: 'linear-gradient(135deg, #00b4d8, #7c3aed)',
          borderRadius: 6,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Zap size={14} color="#fff" />
        </div>
        <span>DNS-Knock</span>
      </div>

      {/* Nav */}
      <nav className="sidebar-nav">
        {NAV.map((item, i) => {
          if ('section' in item && !('href' in item)) {
            return <div key={i} className="nav-section-label">{item.section}</div>;
          }
          if (!('href' in item)) return null;
          const Icon = (item as { icon: React.ComponentType<{ size?: number }> }).icon;
          const isActive = item.href === '/'
            ? pathname === '/'
            : pathname.startsWith(item.href!);
          return (
            <Link
              key={item.href}
              href={item.href!}
              className={`nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={15} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div style={{
        padding: '1rem',
        borderTop: '1px solid var(--border)',
        fontSize: '0.7rem',
        color: 'var(--text-faint)',
        fontFamily: 'var(--mono)',
      }}>
        v2.0 · Cloudflare Edge
      </div>
    </aside>
  );
}
