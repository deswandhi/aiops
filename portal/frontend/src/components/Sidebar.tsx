import React from 'react';
import {
  TrendingUp,
  Search,
  Activity,
  MessageSquareCode,
  BrainCircuit,
  ShieldAlert, X,
  LayoutDashboard, Boxes, Waypoints, ScrollText, LineChart, Server, Globe, BellRing, Radio, Target, ShieldCheck, Database,
} from 'lucide-react';
import { HealthState } from '../hooks/useHealthCheck';

interface SidebarProps {
  currentPage: string;
  onPageChange: (page: string) => void;
  health: HealthState;
  mobileOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ currentPage, onPageChange, health, mobileOpen, onClose }: SidebarProps) {
  const navItems = [
    { id: 'overview', label: 'Command Center', group: 'Overview', icon: LayoutDashboard },
    { id: 'apm', label: 'Services (APM)', group: 'Observe', icon: Boxes },
    { id: 'traces', label: 'Traces', group: 'Observe', icon: Waypoints },
    { id: 'logs', label: 'Logs', group: 'Observe', icon: ScrollText },
    { id: 'metrics', label: 'Metrics', group: 'Observe', icon: LineChart },
    { id: 'infra', label: 'Infrastructure', group: 'Observe', icon: Server },
    { id: 'synthetics', label: 'Synthetics', group: 'Observe', icon: Globe },
    { id: 'insights', label: 'Insights Feed', group: 'AI Insights', icon: BrainCircuit },
    { id: 'predictive', label: 'Forecasts', group: 'AI Insights', icon: TrendingUp },
    { id: 'detective', label: 'Anomaly Explorer', group: 'AI Insights', icon: Search },
    { id: 'diagnostic', label: 'Root Cause Analysis', group: 'AI Insights', icon: Activity },
    { id: 'chatbot', label: 'Tando Assistant', group: 'AI Insights', icon: MessageSquareCode },
    { id: 'incidents', label: 'Incidents', group: 'Respond', icon: ShieldAlert },
    { id: 'monitors', label: 'Monitors', group: 'Respond', icon: BellRing },
    { id: 'slos', label: 'SLOs', group: 'Respond', icon: Target },
    { id: 'events', label: 'Events', group: 'Respond', icon: Radio },
    { id: 'security', label: 'Security', group: 'Govern', icon: ShieldCheck },
    { id: 'usage', label: 'Data Usage', group: 'Govern', icon: Database },
  ];

  // Group items
  const groups = Array.from(new Set(navItems.map(item => item.group)));

  const getHealthText = () => {
    switch (health) {
      case 'ok': return 'ClickHouse connected';
      case 'error': return 'ClickHouse error';
      case 'unreachable': return 'API unreachable';
      case 'checking': default: return 'Checking...';
    }
  };

  const getHealthDotColor = () => {
    switch (health) {
      case 'ok': return 'bg-status-ok shadow-[0_0_8px_var(--color-indosat-teal)]';
      case 'error': return 'bg-status-error shadow-[0_0_8px_var(--color-indosat-magenta)]';
      case 'unreachable': return 'bg-status-error shadow-[0_0_8px_var(--color-indosat-magenta)]';
      case 'checking': default: return 'bg-text-tertiary animate-pulse';
    }
  };

  return (
    <aside className={`fixed lg:relative z-40 inset-y-0 left-0 w-[270px] bg-surface-card border-r border-border-subtle flex flex-col h-full flex-shrink-0 shadow-2xl lg:shadow-none transition-transform duration-200 lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      {/* Product brand */}
      <div className="px-4 py-4 border-b border-border-subtle flex items-start gap-2">
        <div className="tando-logo-frame sidebar-product-logo"><img src="/tando-logo.png" alt="Tando" width="2167" height="725" /></div>
        <button className="lg:hidden p-1 rounded-md hover:bg-surface-hover" onClick={onClose} aria-label="Close navigation"><X className="w-5 h-5" /></button>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto py-5">
        {groups.map(group => (
          <div key={group} className="mb-5 px-4">
            <div className="text-[10px] font-bold text-text-tertiary tracking-widest uppercase px-3 mb-2">
              {group}
            </div>
            <nav className="space-y-1">
              {navItems
                .filter(item => item.group === group)
                .map(item => {
                  const Icon = item.icon;
                  const isActive = currentPage === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onPageChange(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center gap-3 px-3.5 py-2 rounded-xl font-semibold text-sm transition-all duration-150 text-left cursor-pointer select-none ${
                        isActive
                          ? 'bg-indosat-magenta/10 text-indosat-magenta ring-1 ring-indosat-magenta/10'
                          : 'text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                      }`}
                    >
                      <Icon className={`w-4.5 h-4.5 flex-shrink-0 transition-opacity ${isActive ? 'opacity-100' : 'opacity-70'}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </nav>
          </div>
        ))}
      </div>

      {/* Health Status Indicator */}
      <div className="p-5 border-t border-border-subtle bg-surface-hover/30">
        <img className="sidebar-business-logo" src="/indosat-business.png" alt="Indosat Business" width="2306" height="805" />
        <div className="flex items-center gap-2.5 font-semibold text-xs text-text-secondary select-none">
          <span className={`w-2.5 h-2.5 rounded-full ${getHealthDotColor()}`} />
          <span>{getHealthText()}</span>
        </div>
      </div>
    </aside>
  );
}
