'use client';

import { useState } from 'react';
import { ArrowRight, BrainCircuit, ChevronDown, ChevronUp } from 'lucide-react';
import { fmt, Navigate, useApi } from '../lib/api';
import { Badge } from './ui';

/** Contextual AI Insights band for any page; scoped to a service when given. */
export default function InsightStrip({ navigate, service = '', hours = 24 }: { navigate: Navigate; service?: string; hours?: number }) {
  const q = new URLSearchParams({ hours: String(hours), service });
  const feed = useApi(`/insights?${q}`, [], 60000);
  const [open, setOpen] = useState(false);
  const items: any[] = feed.data?.insights ?? [];
  if (!feed.data) return null;
  const ongoing = items.filter(i => i.ongoing && i.kind !== 'capacity_forecast');
  const shown = open ? items.slice(0, 8) : (ongoing.length ? ongoing : items).slice(0, 3);

  return (
    <section className={`glass-panel overflow-hidden ${ongoing.length ? 'ring-1 ring-indosat-magenta/30' : ''}`}>
      <div className="px-5 py-3 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 text-sm font-extrabold text-text-primary">
          <BrainCircuit className="w-4 h-4 text-indosat-magenta" /> AI Insights{service ? ` · ${service}` : ''}
        </span>
        {ongoing.length > 0
          ? <span className="flex items-center gap-1.5 text-xs font-bold text-indosat-magenta"><span className="w-2 h-2 rounded-full bg-indosat-magenta animate-pulse" /> {ongoing.length} ongoing</span>
          : <span className="text-xs font-bold text-indosat-teal">No ongoing anomalies</span>}
        <span className="text-xs font-semibold text-text-tertiary">{items.length} detected in the last {hours} h</span>
        <div className="ml-auto flex items-center gap-3">
          {items.length > 3 && (
            <button className="text-xs font-bold text-text-secondary flex items-center gap-1 cursor-pointer" onClick={() => setOpen(o => !o)}>
              {open ? <>Less <ChevronUp className="w-3 h-3" /></> : <>More <ChevronDown className="w-3 h-3" /></>}
            </button>
          )}
          <button className="text-xs font-bold text-indosat-magenta flex items-center gap-1 cursor-pointer" onClick={() => navigate('insights', service ? { service } : {})}>
            Open AI Insights <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>
      {shown.length > 0 && (
        <ul className="border-t border-border-subtle divide-y divide-border-subtle">
          {shown.map(i => (
            <li key={i.id}>
              <button className="w-full text-left px-5 py-2.5 flex items-center gap-3 hover:bg-surface-hover/40 cursor-pointer" onClick={() => navigate('insights', { id: String(i.id) })}>
                <Badge>{i.severity}</Badge>
                <span className="text-sm font-bold text-text-primary truncate">{i.title}</span>
                {i.data?.root_cause?.service && <span className="hidden md:inline text-xs text-text-tertiary truncate">origin: {i.data.root_cause.service}</span>}
                <span className="ml-auto text-xs font-semibold text-text-tertiary whitespace-nowrap">{i.ongoing ? 'ongoing' : fmt.ago(i.end_ts)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
