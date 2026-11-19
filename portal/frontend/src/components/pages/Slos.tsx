'use client';

import { FormEvent, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, fmt, useApi, useRole } from '../../lib/api';
import { Badge, Button, ErrorBox, Field, Loading, Modal, Panel, TimeChart, inputClass } from '../ui';

export default function Slos() {
  const { data, error, reload } = useApi('/slos', [], 60000);
  const role = useRole();
  const [selected, setSelected] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const slos = data?.slos ?? [];
  const current = selected ?? slos[0]?.id ?? null;
  const detail = useApi(current ? `/slos/${current}` : null, [current]);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-sm text-text-secondary max-w-3xl">Each objective counts requests (server spans) for one service. A request is bad when the service failed it, or for latency objectives, when it was slower than the threshold.</p>
        {role === 'admin' && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> New SLO</Button>}
      </div>
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {slos.map((s: any) => {
            const budget = s.error_budget_remaining_pct;
            return (
              <button key={s.id} onClick={() => setSelected(s.id)} className={`glass-panel p-5 text-left cursor-pointer ${current === s.id ? 'ring-2 ring-indosat-magenta/30' : ''}`}>
                <div className="flex items-start justify-between gap-2"><div><div className="font-bold">{s.name}</div>
                  <div className="text-[11px] text-text-tertiary">{s.service}{s.span_name ? ` · ${s.span_name}` : ''} · {s.window_days}d window</div></div><Badge>{s.status}</Badge></div>
                <div className="flex items-baseline gap-2 mt-4"><span className="text-3xl font-extrabold">{fmt.pct(s.current, 2)}</span><span className="text-xs text-text-tertiary">target {fmt.pct(s.target, 2)}</span></div>
                <div className="mt-3">
                  <div className="flex justify-between text-xs font-bold mb-1"><span className="text-text-secondary">Error budget left</span><span>{budget === null ? '—' : budget < 0 ? `Overspent ${fmt.pct(-budget, 0)}` : fmt.pct(budget, 0)}</span></div>
                  <div className="h-2 rounded-full bg-surface-hover overflow-hidden"><div className={`h-full ${budget !== null && budget < 25 ? 'bg-indosat-magenta' : 'bg-indosat-teal'}`} style={{ width: `${Math.max(0, Math.min(budget ?? 0, 100))}%` }} /></div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3 text-xs text-text-secondary">
                  <span>Burn rate (1h): <strong>{s.burn_rate_1h === null ? '—' : `${s.burn_rate_1h}×`}</strong></span>
                  <span>Bad: <strong>{fmt.num(s.bad_events)}</strong> / {fmt.num(s.allowed_bad_events)} allowed</span>
                </div>
                {s.data_coverage_hours < s.window_days * 24 && <div className="text-[11px] text-status-warning mt-2">Only {s.data_coverage_hours}h of data in the {s.window_days}d window (check retention).</div>}
              </button>
            );
          })}
        </div>
      )}
      {detail.data && (
        <Panel title={detail.data.name} subtitle="Hourly SLI and cumulative error budget across the window"
          actions={role === 'admin' && <Button variant="danger" onClick={async () => { await api(`/slos/${detail.data.id}`, { method: 'DELETE' }); setSelected(null); reload(); }}><Trash2 className="w-3.5 h-3.5" /> Delete</Button>}>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">SLI per hour vs target {fmt.pct(detail.data.target, 2)}</h3>
              <TimeChart format={v => fmt.pct(v, 1)} series={[
                { label: 'SLI', points: detail.data.series.map((p: any) => ({ ts: p.ts, value: p.sli })) },
                { label: 'Target', points: detail.data.series.map((p: any) => ({ ts: p.ts, value: detail.data.target })) },
              ]} /></div>
            <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Error budget remaining</h3>
              <TimeChart area format={v => fmt.pct(v, 0)} series={[{ label: 'Budget remaining', points: detail.data.series.map((p: any) => ({ ts: p.ts, value: p.budget_remaining_pct })) }]} /></div>
          </div>
        </Panel>
      )}
      {creating && <SloForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    </div>
  );
}

function SloForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [sli, setSli] = useState('availability');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api('/slos', { method: 'POST', json: { name: f.get('name'), service: f.get('service'), span_name: f.get('span_name'), sli,
        target: Number(f.get('target')), latency_ms: Number(f.get('latency_ms') || 0), window_days: Number(f.get('window_days')) } });
      onSaved();
    } catch (err: any) { setError(err.message); }
  };
  return (
    <Modal title="New service level objective" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name"><input name="name" required className={inputClass} placeholder="Checkout availability" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Service"><input name="service" required className={inputClass} placeholder="order-service" /></Field>
          <Field label="Operation (optional)"><input name="span_name" className={inputClass} placeholder="POST /orders" /></Field>
        </div>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Indicator"><select className={inputClass} value={sli} onChange={e => setSli(e.target.value)}><option value="availability">Availability</option><option value="latency">Latency</option></select></Field>
          <Field label="Target %"><input name="target" type="number" step="0.01" min="1" max="99.999" defaultValue={99} required className={inputClass} /></Field>
          <Field label="Under (ms)"><input name="latency_ms" type="number" disabled={sli !== 'latency'} defaultValue={sli === 'latency' ? 500 : ''} className={inputClass} /></Field>
          <Field label="Window (days)"><input name="window_days" type="number" min={1} max={30} defaultValue={1} className={inputClass} /></Field>
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Create</Button></div>
      </form>
    </Modal>
  );
}
