'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import type { ChartOptions } from 'chart.js';
import {
  ArrowRight, BellOff, Bot, BrainCircuit, CheckCheck, ChevronRight, Clock, GitBranch, Lightbulb, Loader2, Radar,
  RefreshCw, Siren, Sparkles, Waypoints, ScrollText, Boxes, X,
} from 'lucide-react';
import { api, fmt, Navigate, useApi, useRole } from '../../lib/api';
import { Badge, Button, Empty, ErrorBox, Loading, Panel, Select, Table } from '../ui';

// ── Formatting helpers ─────────────────────────────────────
export function fmtVal(v: number | null | undefined, unit: string) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (unit === '%') return `${v.toFixed(1)}%`;
  if (unit === 'ms') return fmt.ms(v);
  if (unit === 'req/min' || unit === 'logs/min') return `${v.toFixed(1)} ${unit}`;
  if (unit === 'logs') return `${fmt.num(v)} logs`;
  return v.toFixed(2);
}

function duration(s: number | null | undefined) {
  if (s === null || s === undefined) return '';
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function change(peak: number | null, base: number | null) {
  if (peak === null || base === null) return '—';
  if (!base) return 'from ~0';
  const pct = ((peak - base) / Math.abs(base)) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(0)}%`;
}

const KIND_LABEL: Record<string, string> = {
  error_rate: 'Error rate', latency: 'Latency', traffic_drop: 'Traffic', log_surge: 'Error logs',
  new_log_pattern: 'New log pattern', host_load: 'Host load', host_memory: 'Host memory', capacity_forecast: 'Forecast',
};

// ── Chart: observed vs. learned expected range, anomaly window highlighted ─────
export function InsightChart({ insight, height = 240, mini = false }: { insight: any; height?: number; mini?: boolean }) {
  const rows: any[] = insight.series ?? insight.data?.series ?? [];
  if (!rows.length) return mini ? null : <Empty>No chart for this insight.</Empty>;
  const forecast = insight.kind === 'capacity_forecast';
  const drop = insight.kind === 'traffic_drop';
  const s = insight.start_ts * 1000, e = insight.end_ts * 1000;
  const inside = (x: number) => !forecast && x >= s && x < e;
  const pts = (i: number) => rows.map(r => ({ x: r[0] * 1000, y: r[i] }));
  const anomaly = '#d6204e', normal = '#2a78d6', band = 'rgba(137,145,160,0.16)';
  const datasets: any[] = forecast ? [
    { label: 'Capacity limit', data: pts(3), borderColor: anomaly, borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0 },
    { label: 'Trend / projection', data: pts(2), borderColor: '#eb6834', borderDash: [4, 4], borderWidth: 2, pointRadius: 0 },
    { label: 'Observed', data: pts(1), borderColor: normal, borderWidth: 2, pointRadius: 0, spanGaps: true },
  ] : [
    { label: drop ? 'Expected range (low)' : 'Expected range', data: pts(3), borderColor: 'transparent', backgroundColor: band, fill: 1, pointRadius: 0 },
    { label: 'Expected', data: pts(2), borderColor: '#8991a0', borderDash: [4, 4], borderWidth: 1.2, pointRadius: 0, backgroundColor: band },
    {
      label: 'Observed', data: pts(1), borderColor: normal, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, spanGaps: true, tension: 0.2,
      segment: { borderColor: (c: any) => (inside(c.p0.parsed.x) || inside(c.p1.parsed.x) ? anomaly : normal) },
    },
  ];
  const options: ChartOptions<'line'> = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: !mini, position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, color: '#596174', font: { size: 11, weight: 'bold' } } },
      tooltip: { enabled: !mini, callbacks: { label: c => ` ${c.dataset.label}: ${fmtVal(c.parsed.y, insight.unit)}` } },
    },
    scales: {
      x: { type: 'time', display: !mini, grid: { display: false }, border: { display: false }, ticks: { color: '#8991a0', font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } },
      y: { display: !mini, grid: { color: 'rgba(0,0,0,0.05)' }, border: { display: false }, beginAtZero: true,
        ticks: { color: '#8991a0', font: { size: 11 }, callback: v => fmtVal(Number(v), insight.unit) } },
    },
  };
  return <div style={{ height }}><Line options={options} data={{ datasets }} /></div>;
}

function StatusPill({ insight }: { insight: any }) {
  if (insight.kind === 'capacity_forecast') return <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[#b35a00]"><Clock className="w-3 h-3" /> Predicted</span>;
  return insight.ongoing
    ? <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-indosat-magenta"><span className="w-2 h-2 rounded-full bg-indosat-magenta animate-pulse" /> Ongoing</span>
    : <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-text-tertiary"><CheckCheck className="w-3 h-3" /> Resolved</span>;
}

// ── Feed ───────────────────────────────────────────────────
export default function Insights({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  const [hours, setHours] = useState('24');
  const [status, setStatus] = useState(params.status ?? 'all');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [service, setService] = useState(params.service ?? '');
  const [showMuted, setShowMuted] = useState(false);
  const [selected, setSelected] = useState<number | null>(params.id ? Number(params.id) : null);
  const [scanning, setScanning] = useState(false);
  const role = useRole();

  const q = new URLSearchParams({ hours, status, category, severity, service, include_muted: String(showMuted) });
  const feed = useApi(`/insights?${q}`, [], 60000);
  const items: any[] = useMemo(() => feed.data?.insights ?? [], [feed.data]);
  const sum = feed.data?.summary;
  const facets = feed.data?.facets ?? {};

  // Group into stories: signals that overlap in time share an origin.
  const stories = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const i of items) {
      const g = i.data?.group ?? `i${i.id}`;
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(i);
    }
    const rank: Record<string, number> = { critical: 3, high: 2, medium: 1 };
    return [...map.values()].map(m => m.sort((a, b) => (b.data?.root_cause?.is_origin ? 1 : 0) - (a.data?.root_cause?.is_origin ? 1 : 0) || rank[b.severity] - rank[a.severity]))
      .sort((a, b) => Math.max(...b.map(x => x.ongoing)) - Math.max(...a.map(x => x.ongoing)) || Math.max(...b.map(x => x.start_ts)) - Math.max(...a.map(x => x.start_ts)));
  }, [items]);

  const rescan = async () => {
    setScanning(true);
    try { await api('/insights/scan', { method: 'POST' }); feed.reload(); } finally { setScanning(false); }
  };

  const facetList = (key: string, value: string, set: (v: string) => void, title: string) => (
    <div>
      <div className="text-[10px] font-extrabold uppercase tracking-widest text-text-tertiary mb-2">{title}</div>
      <ul className="space-y-0.5">
        {Object.entries(facets[key] ?? {}).sort((a: any, b: any) => b[1] - a[1]).map(([k, n]: any) => (
          <li key={k}>
            <button onClick={() => set(value === k ? '' : k)}
              className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs font-semibold cursor-pointer ${value === k ? 'bg-indosat-magenta/10 text-indosat-magenta' : 'text-text-secondary hover:bg-surface-hover'}`}>
              <span className={`truncate ${key === 'service' ? '' : 'capitalize'}`}>{k}</span><span className="text-text-tertiary">{n}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* How it works strip */}
      <div className="glass-panel px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-semibold text-text-secondary">
        <span className="flex items-center gap-2 text-text-primary font-extrabold"><Radar className="w-4 h-4 text-indosat-magenta" /> Always-on detection</span>
        <span>Baselines learned per signal (rolling 90 min, median ± MAD)</span>
        <span>Every service · error logs · hosts · capacity</span>
        <span>No thresholds to configure</span>
        <span className="ml-auto flex items-center gap-2 text-text-tertiary">
          Last scan {feed.data?.scanned_at ? fmt.ago(feed.data.scanned_at) : '—'}
          {role === 'admin' && <Button onClick={rescan} disabled={scanning}><RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} /> Scan now</Button>}
        </span>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Headline label="Ongoing anomalies" value={sum?.ongoing} tone={sum?.ongoing ? 'critical' : 'ok'} sub="Detected right now" />
        <Headline label="Critical insights" value={sum?.critical} tone={sum?.critical ? 'critical' : 'ok'} sub={`In the last ${hours} h`} />
        <Headline label="Services affected" value={sum?.services_affected} sub="With error, latency, or log anomalies" />
        <Headline label="Noise reduction" value={sum ? sum.noise_reduction.split('→')[1]?.trim() : undefined} sub={sum ? `${sum.total} correlated signals grouped by origin` : ''} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-6">
        <aside className="glass-panel p-4 space-y-5 self-start">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-text-tertiary mb-2">Time range</div>
            <Select label="Time range" value={hours} onChange={setHours} options={[['6', 'Last 6 hours'], ['24', 'Last 24 hours'], ['72', 'Last 3 days'], ['168', 'Last 7 days']]} />
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-text-tertiary mb-2">Status</div>
            <div className="flex gap-1">
              {['all', 'ongoing', 'resolved'].map(s => (
                <button key={s} onClick={() => setStatus(s)} className={`px-2 py-1 rounded-md text-[11px] font-bold capitalize cursor-pointer ${status === s ? 'bg-indosat-magenta text-white' : 'bg-surface-hover text-text-secondary'}`}>{s}</button>
              ))}
            </div>
          </div>
          {facetList('category', category, setCategory, 'Category')}
          {facetList('severity', severity, setSeverity, 'Severity')}
          {facetList('service', service, setService, 'Service / host')}
          <label className="flex items-center gap-2 text-xs font-semibold text-text-secondary cursor-pointer">
            <input type="checkbox" checked={showMuted} onChange={e => setShowMuted(e.target.checked)} /> Show muted
          </label>
        </aside>

        <div className="space-y-4 min-w-0">
          {feed.error && <ErrorBox message={feed.error} />}
          {feed.loading && !feed.data && <Loading label="Scanning telemetry for anomalies…" />}
          {feed.data && !stories.length && (
            <div className="glass-panel p-10 text-center">
              <CheckCheck className="w-8 h-8 mx-auto text-indosat-teal" />
              <p className="mt-3 font-bold text-text-primary">No anomalies in this range</p>
              <p className="text-sm text-text-tertiary">Every monitored signal stayed inside its learned range.</p>
            </div>
          )}
          {stories.map(story => <StoryCard key={story[0].data?.group ?? story[0].id} story={story} onOpen={setSelected} />)}
        </div>
      </div>

      {selected !== null && (
        <InsightDrawer key={selected} id={selected} navigate={navigate} role={role} onClose={() => setSelected(null)} onOpen={setSelected} onChanged={feed.reload} />
      )}
    </div>
  );
}

function Headline({ label, value, sub, tone }: { label: string; value: any; sub?: string; tone?: 'ok' | 'critical' }) {
  const color = tone === 'critical' ? 'text-indosat-magenta' : tone === 'ok' ? 'text-indosat-teal' : 'text-text-primary';
  return (
    <div className="glass-panel p-5 min-h-[110px] flex flex-col justify-between">
      <div className="text-[11px] font-extrabold text-text-secondary tracking-wider uppercase">{label}</div>
      <div className={`text-3xl font-extrabold tracking-tight leading-none mt-3 ${color}`}>{value ?? '—'}</div>
      {sub && <div className="text-xs font-semibold text-text-tertiary mt-2">{sub}</div>}
    </div>
  );
}

function StoryCard({ story, onOpen }: { story: any[]; onOpen: (id: number) => void }) {
  const lead = story[0];
  const rc = lead.data?.root_cause;
  const ongoing = story.some(s => s.ongoing);
  const start = Math.min(...story.map(s => s.start_ts));
  const end = Math.max(...story.map(s => s.end_ts));
  return (
    <section className={`glass-panel overflow-hidden ${ongoing ? 'ring-1 ring-indosat-magenta/30' : ''}`}>
      {story.length > 1 && (
        <div className="px-5 py-2.5 border-b border-border-subtle bg-surface-hover/30 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-text-secondary">
          <span className="flex items-center gap-1.5 text-text-primary"><GitBranch className="w-3.5 h-3.5 text-indosat-magenta" /> Correlated story · {story.length} signals</span>
          {rc?.service && <span>Likely origin: <span className="text-indosat-magenta">{rc.service}</span></span>}
          <span className="text-text-tertiary">{fmt.time(start)} · {duration(end - start)}</span>
        </div>
      )}
      <ul className="divide-y divide-border-subtle">
        {story.map(i => (
          <li key={i.id}>
            <button onClick={() => onOpen(i.id)} className="w-full text-left px-5 py-4 hover:bg-surface-hover/40 cursor-pointer grid grid-cols-1 md:grid-cols-[1fr_220px] gap-4 items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <Badge>{i.severity}</Badge>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-text-tertiary">{i.category} · {KIND_LABEL[i.kind] ?? i.kind}</span>
                  <StatusPill insight={i} />
                  {i.data?.root_cause?.is_origin && story.length > 1 && <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indosat-magenta text-white">Origin</span>}
                  {i.state !== 'open' && <Badge tone="neutral" icon={false}>{i.state}</Badge>}
                  {i.incident_id && <Badge tone="info" icon={false}>{`incident #${i.incident_id}`}</Badge>}
                </div>
                <div className="font-extrabold text-text-primary">{i.title}</div>
                <p className="text-xs text-text-secondary mt-1 line-clamp-2">{i.summary}</p>
                <div className="text-[11px] font-semibold text-text-tertiary mt-1.5">
                  {i.kind === 'capacity_forecast' ? `Detected ${fmt.ago(i.detected_at)}` : `${fmt.time(i.start_ts)} · ${duration(i.duration_s)}`}
                  {i.peak !== null && i.kind !== 'new_log_pattern' && i.kind !== 'capacity_forecast' && <> · peak {fmtVal(i.peak, i.unit)} vs expected {fmtVal(i.baseline, i.unit)} ({change(i.peak, i.baseline)})</>}
                </div>
              </div>
              <div className="hidden md:block"><InsightChart insight={i} height={60} mini /></div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Detail drawer ──────────────────────────────────────────
function InsightDrawer({ id, navigate, role, onClose, onOpen, onChanged }: {
  id: number; navigate: Navigate; role: string; onClose: () => void; onOpen: (id: number) => void; onChanged: () => void;
}) {
  const detail = useApi(`/insights/${id}`, [id]);
  const [ai, setAi] = useState<{ text: string; engine: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('operations');
  const i = detail.data;

  const explain = async (refresh = false) => {
    setAiLoading(true); setAiError(null);
    try {
      const r = await api(`/insights/${id}/explain${refresh ? '?refresh=true' : ''}`, { method: 'POST' });
      setAi({ text: r.explanation, engine: r.engine });
    } catch (e: any) { setAiError(e.message); } finally { setAiLoading(false); }
  };
  // The drawer is keyed by insight id, so this runs once per insight.
  useEffect(() => { explain(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const act = async (what: string, fn: () => Promise<any>) => {
    setBusy(what);
    try { await fn(); detail.reload(); onChanged(); } catch (e: any) { alert(e.message); } finally { setBusy(''); }
  };

  const ev = i?.evidence ?? {};
  const tabs = [
    ['operations', 'Operations', ev.operations], ['traces', 'Example traces', ev.traces], ['downstream', 'Downstream calls', ev.downstream],
    ['logs', 'Log patterns', ev.logs], ['changes', 'Recent changes', ev.changes],
  ].filter(t => Array.isArray(t[2])) as [string, string, any[]][];
  const activeTab = tabs.some(t => t[0] === tab) ? tab : tabs[0]?.[0] ?? '';

  const rc = i?.data?.root_cause;
  const isService = i && !['host_load', 'host_memory', 'capacity_forecast'].includes(i.kind);
  const lookback = i ? Math.max(1, Math.ceil((Date.now() / 1000 - i.start_ts) / 3600) + 1) : 1;
  const question = !i ? '' : i.kind === 'host_load' ? `Show node_load1 per 5 minutes over the last ${lookback} hours`
    : i.kind === 'host_memory' || i.kind === 'capacity_forecast' ? `Show node memory usage percent per 5 minutes over the last ${Math.max(lookback, 6)} hours`
    : i.kind === 'latency' ? `For ${i.service}, show p95 latency in ms and request count per 5 minutes over the last ${lookback} hours`
    : i.kind === 'log_surge' || i.kind === 'new_log_pattern' ? `For ${i.service}, show the most frequent ERROR log messages in the last ${lookback} hours with counts`
    : `For ${i.service}, show failed and total requests per 5 minutes over the last ${lookback} hours`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Insight detail" onClick={e => e.stopPropagation()}
        className="h-full w-full max-w-[980px] bg-bg-main shadow-2xl overflow-y-auto">
        <div className="sticky top-0 z-10 bg-surface-card/95 backdrop-blur border-b border-border-subtle px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em] text-indosat-magenta mb-1"><BrainCircuit className="w-3.5 h-3.5" /> AI Insight #{id}</div>
            <h2 className="text-lg font-extrabold text-text-primary leading-snug">{i?.title ?? 'Loading…'}</h2>
            {i && (
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <Badge>{i.severity}</Badge><StatusPill insight={i} />
                <span className="text-xs font-semibold text-text-tertiary">{i.category} · {i.service} · {i.kind === 'capacity_forecast' ? 'projection' : `${fmt.time(i.start_ts)} → ${i.ongoing ? 'now' : fmt.time(i.end_ts)} (${duration(i.duration_s)})`}</span>
              </div>
            )}
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-md hover:bg-surface-hover cursor-pointer"><X className="w-5 h-5 text-text-tertiary" /></button>
        </div>

        {detail.error && <div className="p-6"><ErrorBox message={detail.error} /></div>}
        {!i ? <Loading /> : (
          <div className="p-6 space-y-5">
            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              {i.incident ? (
                <Button variant="primary" onClick={() => navigate('incidents', { id: String(i.incident.id) })}><Siren className="w-3.5 h-3.5" /> Incident #{i.incident.id} · {i.incident.status}</Button>
              ) : role === 'admin' && (
                <Button variant="primary" disabled={!!busy} onClick={() => act('incident', async () => { const inc = await api(`/insights/${id}/incident`, { method: 'POST' }); navigate('incidents', { id: String(inc.id) }); })}>
                  <Siren className="w-3.5 h-3.5" /> {busy === 'incident' ? 'Declaring…' : 'Declare incident'}
                </Button>
              )}
              {role === 'admin' && i.state !== 'acknowledged' && <Button disabled={!!busy} onClick={() => act('ack', () => api(`/insights/${id}`, { method: 'PATCH', json: { state: 'acknowledged' } }))}><CheckCheck className="w-3.5 h-3.5" /> Acknowledge</Button>}
              {role === 'admin' && (i.state === 'muted'
                ? <Button disabled={!!busy} onClick={() => act('open', () => api(`/insights/${id}`, { method: 'PATCH', json: { state: 'open' } }))}><BellOff className="w-3.5 h-3.5" /> Unmute</Button>
                : <Button disabled={!!busy} onClick={() => act('mute', () => api(`/insights/${id}`, { method: 'PATCH', json: { state: 'muted' } }))}><BellOff className="w-3.5 h-3.5" /> Mute</Button>)}
              <Button onClick={() => navigate('chatbot', { q: question })}><Bot className="w-3.5 h-3.5" /> Ask Tando Assistant</Button>
              {isService && <>
                <Button onClick={() => navigate('apm', { service: i.service })}><Boxes className="w-3.5 h-3.5" /> Service</Button>
                <Button onClick={() => navigate('traces', { service: i.service, ...(i.kind === 'error_rate' ? { status: 'error' } : {}) })}><Waypoints className="w-3.5 h-3.5" /> Traces</Button>
                <Button onClick={() => navigate('logs', { service: i.service })}><ScrollText className="w-3.5 h-3.5" /> Logs</Button>
              </>}
              {!isService && <Button onClick={() => navigate(i.kind === 'capacity_forecast' ? 'predictive' : 'infra')}><ArrowRight className="w-3.5 h-3.5" /> {i.kind === 'capacity_forecast' ? 'Forecasts' : 'Infrastructure'}</Button>}
            </div>

            {/* Chart + key numbers */}
            <Panel title={i.kind === 'capacity_forecast' ? 'Observed usage and projection' : 'Observed vs. expected range'}
              subtitle={i.kind === 'capacity_forecast' ? 'Linear trend over the last 6 hours, projected to the capacity limit' : 'Grey band = range learned from the preceding 90 minutes; red = anomalous window'}>
              <InsightChart insight={i} height={240} />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
                <KV label={i.kind === 'capacity_forecast' ? 'Current' : 'Expected'} value={fmtVal(i.baseline, i.unit)} />
                <KV label={i.kind === 'capacity_forecast' ? 'Limit' : 'Observed peak'} value={fmtVal(i.peak, i.unit)} accent />
                <KV label={i.kind === 'capacity_forecast' ? 'Time to limit' : 'Change'} value={i.kind === 'capacity_forecast' ? duration(i.data?.eta_seconds) : change(i.peak, i.baseline)} />
                <KV label={i.data?.requests !== undefined ? 'Requests in window' : i.data?.logs !== undefined ? 'Log lines' : 'Duration'}
                  value={i.data?.requests !== undefined ? `${fmt.num(i.data.requests)}${i.data.errors ? ` (${fmt.num(i.data.errors)} failed)` : ''}` : i.data?.logs !== undefined ? fmt.num(i.data.logs) : duration(i.duration_s) || '—'} />
              </div>
            </Panel>

            {/* AI analysis */}
            <section className="glass-panel p-5 border-l-4 border-l-indosat-magenta">
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="font-extrabold text-sm text-text-primary flex items-center gap-2"><Sparkles className="w-4 h-4 text-indosat-magenta" /> AI root-cause analysis</h3>
                <div className="flex items-center gap-2">
                  {ai && <span className="text-[10px] font-extrabold uppercase tracking-wider text-text-tertiary">{ai.engine === 'gemini' ? 'Generated by Gemini from evidence' : 'Rule-based (LLM unavailable)'}</span>}
                  <Button onClick={() => explain(true)} disabled={aiLoading}><RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} /> Regenerate</Button>
                </div>
              </div>
              {aiLoading && !ai && <div className="flex items-center gap-2 text-sm text-text-tertiary py-4"><Loader2 className="w-4 h-4 animate-spin" /> Reading traces, logs and changes around this anomaly…</div>}
              {aiError && <ErrorBox message={aiError} />}
              {ai && <AiText text={ai.text} />}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Root cause path */}
              <Panel title="Probable origin" subtitle="Deepest anomalous service in the call graph">
                {rc?.service ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(rc.chain?.length ? rc.chain : [rc.service]).map((s: string, n: number, arr: string[]) => (
                        <React.Fragment key={s}>
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${s === rc.service ? 'bg-indosat-magenta text-white' : 'bg-surface-hover text-text-primary'}`}>{s}</span>
                          {n < arr.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-text-tertiary" />}
                        </React.Fragment>
                      ))}
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">{rc.reason}</p>
                    {i.data?.impacted_services?.length > 0 && <p className="text-xs text-text-secondary"><span className="font-bold text-text-primary">Exposed callers:</span> {i.data.impacted_services.join(', ')}</p>}
                  </div>
                ) : <p className="text-sm text-text-tertiary">This signal is not linked to the service call graph{i.kind.startsWith('host') || i.kind === 'capacity_forecast' ? ' (host-level signal)' : ''}.</p>}
              </Panel>

              {/* Related */}
              <Panel title="Correlated signals" subtitle="Anomalies in the same time window, grouped into one story">
                {i.related?.length ? (
                  <ul className="space-y-2">
                    {i.related.map((r: any) => (
                      <li key={r.id}>
                        <button onClick={() => onOpen(r.id)} className="w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-surface-hover cursor-pointer">
                          <Badge>{r.severity}</Badge>
                          <span className="text-sm font-bold text-text-primary truncate">{r.title}</span>
                          {r.data?.root_cause?.is_origin && <span className="text-[10px] font-extrabold uppercase text-indosat-magenta">origin</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-text-tertiary">No other anomaly overlapped this one.</p>}
              </Panel>
            </div>

            {/* Evidence */}
            {tabs.length > 0 && (
              <Panel title="Evidence" subtitle="Live telemetry from the anomalous window (sensitive values masked)" bodyClass="p-0">
                <div className="flex flex-wrap gap-1 px-5 pt-3 border-b border-border-subtle">
                  {tabs.map(([k, label, rows]) => (
                    <button key={k} onClick={() => setTab(k)}
                      className={`px-3 py-2 text-xs font-bold border-b-2 -mb-px cursor-pointer ${activeTab === k ? 'border-indosat-magenta text-indosat-magenta' : 'border-transparent text-text-secondary hover:text-text-primary'}`}>
                      {label} <span className="text-text-tertiary">{rows.length}</span>
                    </button>
                  ))}
                </div>
                <div className="p-3"><EvidenceTable tab={activeTab} ev={ev} navigate={navigate} service={i.service} /></div>
              </Panel>
            )}

            {/* Next steps */}
            <Panel title="Suggested next steps">
              <ol className="space-y-2">
                {i.next_steps?.map((s: string, n: number) => (
                  <li key={n} className="flex gap-2.5 text-sm text-text-secondary"><Lightbulb className="w-4 h-4 text-[#b38600] flex-shrink-0 mt-0.5" /> {s}</li>
                ))}
              </ol>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

function KV({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-surface-hover/50 px-3 py-2.5">
      <div className="text-[10px] font-extrabold uppercase tracking-wider text-text-tertiary">{label}</div>
      <div className={`text-base font-extrabold mt-0.5 ${accent ? 'text-indosat-magenta' : 'text-text-primary'}`}>{value}</div>
    </div>
  );
}

function AiText({ text }: { text: string }) {
  const heading = /^(Summary|Probable root cause|Impact|Recommended actions|What happened|Likely origin|Main signal|Downstream|Top log pattern):/i;
  return (
    <div className="space-y-2 text-sm text-text-secondary leading-relaxed">
      {text.split('\n').filter(l => l.trim()).map((line, n) => {
        const clean = line.replace(/\*\*/g, '').replace(/`/g, '');
        const m = clean.match(heading);
        return m
          ? <p key={n}><span className="font-extrabold text-text-primary">{m[1]}:</span>{clean.slice(m[0].length)}</p>
          : <p key={n} className={/^\s*\d+\./.test(clean) ? 'pl-3' : ''}>{clean}</p>;
      })}
    </div>
  );
}

function EvidenceTable({ tab, ev, navigate, service }: { tab: string; ev: any; navigate: Navigate; service: string }) {
  const rows: any[] = ev[tab] ?? [];
  if (!rows.length) return <Empty>Nothing recorded for this window.</Empty>;
  if (tab === 'operations') return (
    <Table head={['Operation', 'Calls', 'Errors', 'p95', 'Sample error']}>
      {rows.map((r, n) => (
        <tr key={n} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('traces', { service, operation: r.operation })}>
          <td className="font-bold">{r.operation}</td><td>{fmt.num(r.calls)}</td>
          <td className={r.errors ? 'text-indosat-magenta font-bold' : ''}>{fmt.num(r.errors)}</td><td>{fmt.ms(r.p95_ms)}</td>
          <td className="text-xs text-text-tertiary max-w-[320px] truncate">{r.sample_message || '—'}</td>
        </tr>
      ))}
    </Table>
  );
  if (tab === 'traces') return (
    <Table head={['Time', 'Operation', 'Duration', 'Status', 'Trace']}>
      {rows.map(r => (
        <tr key={r.trace_id + r.operation} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('traces', { trace: r.trace_id })}>
          <td className="whitespace-nowrap text-xs">{fmt.time(r.ts)}</td><td className="font-bold">{r.operation}</td><td>{fmt.ms(r.duration_ms)}</td>
          <td><Badge>{r.error ? 'error' : 'ok'}</Badge></td><td className="font-mono text-xs text-indosat-magenta">{r.trace_id.slice(0, 12)}…</td>
        </tr>
      ))}
    </Table>
  );
  if (tab === 'downstream') return (
    <Table head={['Called service', 'Operation', 'Calls', 'Errors', 'p95']}>
      {rows.map((r, n) => (
        <tr key={n} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('apm', { service: r.service })}>
          <td className="font-bold">{r.service}</td><td>{r.operation}</td><td>{fmt.num(r.calls)}</td>
          <td className={r.errors ? 'text-indosat-magenta font-bold' : ''}>{fmt.num(r.errors)}</td><td>{fmt.ms(r.p95_ms)}</td>
        </tr>
      ))}
    </Table>
  );
  if (tab === 'logs') return (
    <Table head={['Count', 'Severity', 'Pattern', '']}>
      {rows.map((r, n) => (
        <tr key={n}>
          <td className="font-bold">{fmt.num(r.count)}</td><td><Badge>{r.severity === 'ERROR' ? 'error' : 'warning'}</Badge></td>
          <td className="font-mono text-xs text-text-secondary max-w-[520px] break-words">{r.pattern}</td>
          <td>{r.trace_id && <button className="text-xs font-bold text-indosat-magenta cursor-pointer" onClick={() => navigate('traces', { trace: r.trace_id })}>Trace</button>}</td>
        </tr>
      ))}
    </Table>
  );
  return (
    <Table head={['Time', 'Change', 'Service']}>
      {rows.map((r, n) => <tr key={n}><td className="text-xs">{fmt.time(r.ts)}</td><td className="font-bold">{r.title}</td><td>{r.service || 'all'}</td></tr>)}
    </Table>
  );
}
