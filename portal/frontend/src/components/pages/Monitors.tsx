'use client';

import { useState } from 'react';
import { Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { api, fmt, useApi, useRole } from '../../lib/api';
import { Badge, Button, ErrorBox, Field, Loading, Modal, Panel, Table, inputClass } from '../ui';

const KINDS: Record<string, string> = {
  error_rate: 'Request error rate (%)',
  latency: 'Request latency percentile (ms)',
  log_count: 'Log line count',
  metric: 'Metric value',
  synthetic: 'Synthetic check failure rate (%)',
};

interface Monitor {
  id?: number; name: string; kind: string; config: Record<string, any>; comparator: string; threshold: number;
  window_minutes: number; severity: string; service: string; webhook_url: string; enabled: boolean | number;
  state?: string; last_value?: number | null; last_eval_at?: number | null; last_error?: string; condition?: string;
}

const BLANK: Monitor = { name: '', kind: 'error_rate', config: {}, comparator: '>', threshold: 5, window_minutes: 5,
  severity: 'high', service: '', webhook_url: '', enabled: true };

export default function Monitors() {
  const { data, error, reload } = useApi('/monitors', [], 30000);
  const role = useRole();
  const [editing, setEditing] = useState<Monitor | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const act = async (id: number, fn: () => Promise<unknown>) => {
    setBusy(id); setActionError(null);
    try { await fn(); reload(); } catch (e: any) { setActionError(e.message); } finally { setBusy(null); }
  };

  return (
    <Panel title="Monitors" subtitle="Evaluated every minute. Alerts for the same service converge into one incident and resolve automatically when all recover."
      actions={role === 'admin' && <Button variant="primary" onClick={() => setEditing({ ...BLANK })}><Plus className="w-3.5 h-3.5" /> New monitor</Button>}>
      {actionError && <div className="mb-3"><ErrorBox message={actionError} /></div>}
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <Table head={['Monitor', 'Condition', 'Severity', 'State', 'Last value', 'Evaluated', '']} empty={!data.monitors.length}>
          {data.monitors.map((m: Monitor) => (
            <tr key={m.id} className={m.enabled ? '' : 'opacity-60'}>
              <td className="font-bold">{m.name}<div className="text-[11px] text-text-tertiary font-semibold">{KINDS[m.kind]}{m.service ? ` · ${m.service}` : ''}{m.config?.metric ? ` · ${m.config.metric}` : ''}</div></td>
              <td className="text-xs font-mono">{m.condition}</td>
              <td><Badge>{m.severity}</Badge></td>
              <td>{m.enabled ? <Badge>{m.state}</Badge> : <Badge tone="neutral">paused</Badge>}{m.last_error && <div className="text-[11px] text-[#b0006a] max-w-[220px] truncate" title={m.last_error}>{m.last_error}</div>}</td>
              <td>{fmt.num(m.last_value ?? null, 2)}</td>
              <td className="text-xs text-text-tertiary whitespace-nowrap">{fmt.ago(m.last_eval_at)}</td>
              <td className="whitespace-nowrap">{role === 'admin' && <div className="flex gap-1">
                <Button title="Evaluate now" disabled={busy === m.id} onClick={() => act(m.id!, () => api(`/monitors/${m.id}/evaluate`, { method: 'POST' }))}><Play className="w-3.5 h-3.5" /></Button>
                <Button title="Edit" onClick={() => setEditing(m)}><Pencil className="w-3.5 h-3.5" /></Button>
                <Button title="Delete" variant="danger" disabled={busy === m.id} onClick={() => act(m.id!, () => api(`/monitors/${m.id}`, { method: 'DELETE' }))}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>}</td>
            </tr>
          ))}
        </Table>
      )}
      {editing && <MonitorForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </Panel>
  );
}

function MonitorForm({ initial, onClose, onSaved }: { initial: Monitor; onClose: () => void; onSaved: () => void }) {
  const [m, setM] = useState<Monitor>({ ...initial, enabled: Boolean(initial.enabled) });
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ value: number | null; would_alert: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const checks = useApi(m.kind === 'synthetic' ? '/synthetics' : null, [m.kind]);
  const set = (patch: Partial<Monitor>) => { setM(prev => ({ ...prev, ...patch })); setPreview(null); };
  const setCfg = (patch: Record<string, any>) => set({ config: { ...m.config, ...patch } });
  const body = () => ({ name: m.name, kind: m.kind, config: m.config, comparator: m.comparator, threshold: Number(m.threshold),
    window_minutes: Number(m.window_minutes), severity: m.severity, service: m.service, webhook_url: m.webhook_url, enabled: Boolean(m.enabled) });

  const runPreview = async () => {
    setError(null);
    try { setPreview(await api('/monitors/preview', { method: 'POST', json: { ...body(), name: m.name || 'preview' } })); }
    catch (e: any) { setError(e.message); }
  };
  const save = async () => {
    setSaving(true); setError(null);
    try {
      await api(m.id ? `/monitors/${m.id}` : '/monitors', { method: m.id ? 'PUT' : 'POST', json: body() });
      onSaved();
    } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  };

  return (
    <Modal title={m.id ? `Edit monitor` : 'New monitor'} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); save(); }} className="space-y-4">
        <Field label="Name"><input required className={inputClass} value={m.name} onChange={e => set({ name: e.target.value })} placeholder="Payment error rate high" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Signal"><select className={inputClass} value={m.kind} onChange={e => set({ kind: e.target.value, config: {} })}>
            {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Service" hint={m.kind === 'metric' ? 'Matches resource service.name; blank for all' : 'Blank for all services'}>
            <input className={inputClass} value={m.service} onChange={e => set({ service: e.target.value })} placeholder="payment-service" /></Field>
        </div>
        {m.kind === 'latency' && <div className="grid grid-cols-2 gap-3">
          <Field label="Percentile"><select className={inputClass} value={m.config.percentile ?? 0.95} onChange={e => setCfg({ percentile: Number(e.target.value) })}>
            <option value={0.5}>p50</option><option value={0.95}>p95</option><option value={0.99}>p99</option></select></Field>
          <Field label="Operation (optional)"><input className={inputClass} value={m.config.operation ?? ''} onChange={e => setCfg({ operation: e.target.value })} placeholder="POST /orders" /></Field>
        </div>}
        {m.kind === 'error_rate' && <Field label="Operation (optional)"><input className={inputClass} value={m.config.operation ?? ''} onChange={e => setCfg({ operation: e.target.value })} placeholder="POST /orders" /></Field>}
        {m.kind === 'log_count' && <div className="grid grid-cols-2 gap-3">
          <Field label="Severities"><input className={inputClass} value={m.config.severity ?? 'ERROR'} onChange={e => setCfg({ severity: e.target.value })} /></Field>
          <Field label="Text contains (optional)"><input className={inputClass} value={m.config.query ?? ''} onChange={e => setCfg({ query: e.target.value })} placeholder="timeout" /></Field>
        </div>}
        {m.kind === 'metric' && <div className="grid grid-cols-3 gap-3">
          <Field label="Metric"><input required className={inputClass} value={m.config.metric ?? ''} onChange={e => setCfg({ metric: e.target.value })} placeholder="node_load1" /></Field>
          <Field label="Type"><select className={inputClass} value={m.config.type ?? 'gauge'} onChange={e => setCfg({ type: e.target.value })}>
            <option value="gauge">gauge</option><option value="sum">counter (sum)</option><option value="histogram">histogram</option></select></Field>
          <Field label="Aggregation"><select className={inputClass} value={m.config.agg ?? 'avg'} onChange={e => setCfg({ agg: e.target.value })}>
            {['avg', 'max', 'min', 'sum', 'rate', 'increase'].map(a => <option key={a}>{a}</option>)}</select></Field>
        </div>}
        {m.kind === 'synthetic' && <Field label="Synthetic check"><select required className={inputClass} value={m.config.check_id ?? ''} onChange={e => setCfg({ check_id: Number(e.target.value) })}>
          <option value="">Choose a check…</option>
          {(checks.data?.checks ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        <div className="grid grid-cols-4 gap-3">
          <Field label="Alert when"><select className={inputClass} value={m.comparator} onChange={e => set({ comparator: e.target.value })}>
            {['>', '>=', '<', '<='].map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Threshold"><input required type="number" step="any" className={inputClass} value={m.threshold} onChange={e => set({ threshold: e.target.value as any })} /></Field>
          <Field label="Window (min)"><input type="number" min={1} max={1440} className={inputClass} value={m.window_minutes} onChange={e => set({ window_minutes: e.target.value as any })} /></Field>
          <Field label="Severity"><select className={inputClass} value={m.severity} onChange={e => set({ severity: e.target.value })}>
            {['critical', 'high', 'medium', 'low', 'info'].map(s => <option key={s}>{s}</option>)}</select></Field>
        </div>
        <Field label="Webhook URL (optional)" hint="Slack-compatible JSON {text, incident}. Falls back to ALERT_WEBHOOK_URL.">
          <input className={inputClass} value={m.webhook_url} onChange={e => set({ webhook_url: e.target.value })} placeholder="https://hooks.slack.com/services/…" /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(m.enabled)} onChange={e => set({ enabled: e.target.checked })} /> Enabled</label>
        {preview && <div className="rounded-xl bg-surface-hover px-4 py-3 text-sm">Current value: <strong>{preview.value === null ? 'no data' : fmt.num(preview.value, 2)}</strong> — {preview.would_alert ? <Badge tone="critical">would alert</Badge> : <Badge tone="ok">ok</Badge>}</div>}
        {error && <ErrorBox message={error} />}
        <div className="flex justify-between gap-2">
          <Button onClick={runPreview}>Test against live data</Button>
          <div className="flex gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Save monitor'}</Button></div>
        </div>
      </form>
    </Modal>
  );
}
