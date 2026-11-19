'use client';

import { FormEvent, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { api, fmt, useApi, useRole } from '../../lib/api';
import { Badge, Button, ErrorBox, Field, Loading, Modal, Panel, Table, inputClass } from '../ui';

export default function Synthetics() {
  const { data, error, reload } = useApi('/synthetics?hours=24', [], 30000);
  const role = useRole();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const act = async (id: number, fn: () => Promise<unknown>) => {
    setBusy(id); setActionError(null);
    try { await fn(); reload(); } catch (e: any) { setActionError(e.message); } finally { setBusy(null); }
  };

  return (
    <Panel title="Synthetic checks" subtitle="HTTP probes run from the platform on a schedule; failures feed monitors and the event stream"
      actions={role === 'admin' && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> New check</Button>}>
      {actionError && <div className="mb-3"><ErrorBox message={actionError} /></div>}
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <Table head={['Check', 'Target', 'Now', 'Uptime 24h', 'Avg latency', 'Last 30 runs', 'Last run', '']} empty={!data.checks.length}>
          {data.checks.map((c: any) => (
            <tr key={c.id}>
              <td className="font-bold">{c.name}<div className="text-[11px] text-text-tertiary">{c.service || '—'} · every {c.interval_seconds}s{c.enabled ? '' : ' · paused'}</div></td>
              <td className="font-mono text-xs break-all max-w-[260px]">{c.method} {c.url}</td>
              <td>{c.last_ok === null ? <Badge tone="neutral">pending</Badge> : <Badge>{c.last_ok ? 'up' : 'down'}</Badge>}</td>
              <td>{fmt.pct(c.uptime_pct, 2)}</td>
              <td>{fmt.ms(c.avg_latency_ms)}</td>
              <td>
                <div className="flex gap-0.5" aria-label="Recent results">
                  {c.recent.map((r: any, i: number) => (
                    <span key={i} title={`${fmt.time(r.ts)} · ${r.ok ? 'up' : 'down'} · ${fmt.ms(r.latency_ms)}`}
                      className={`w-1.5 h-5 rounded-sm ${r.ok ? 'bg-indosat-teal' : 'bg-indosat-magenta'}`} />
                  ))}
                </div>
              </td>
              <td className="text-xs text-text-tertiary whitespace-nowrap">{fmt.ago(c.last_run_at)}</td>
              <td className="whitespace-nowrap">
                {role === 'admin' && <div className="flex gap-1">
                  <Button title="Run now" disabled={busy === c.id} onClick={() => act(c.id, () => api(`/synthetics/${c.id}/run`, { method: 'POST' }))}><Play className="w-3.5 h-3.5" /></Button>
                  <Button title="Delete" variant="danger" disabled={busy === c.id} onClick={() => act(c.id, () => api(`/synthetics/${c.id}`, { method: 'DELETE' }))}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {creating && <CheckForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
    </Panel>
  );
}

function CheckForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSaving(true); setError(null);
    try {
      await api('/synthetics', { method: 'POST', json: {
        name: f.get('name'), url: f.get('url'), method: f.get('method'), service: f.get('service'),
        expected_status: Number(f.get('expected_status')), body_contains: f.get('body_contains'),
        interval_seconds: Number(f.get('interval_seconds')), timeout_seconds: Number(f.get('timeout_seconds')),
      } });
      onSaved();
    } catch (err: any) { setError(err.message); } finally { setSaving(false); }
  };
  return (
    <Modal title="New synthetic check" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name"><input name="name" required className={inputClass} placeholder="Checkout API health" /></Field>
        <div className="grid grid-cols-[110px_1fr] gap-3">
          <Field label="Method"><select name="method" className={inputClass}><option>GET</option><option>HEAD</option><option>POST</option></select></Field>
          <Field label="URL" hint="Requests are sent from the backend container, so internal service names resolve."><input name="url" required type="url" className={inputClass} placeholder="http://order-service:8000/health" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Expected status"><input name="expected_status" type="number" defaultValue={200} className={inputClass} /></Field>
          <Field label="Every (s)"><input name="interval_seconds" type="number" min={30} defaultValue={60} className={inputClass} /></Field>
          <Field label="Timeout (s)"><input name="timeout_seconds" type="number" min={1} max={60} defaultValue={10} className={inputClass} /></Field>
        </div>
        <Field label="Body must contain (optional)"><input name="body_contains" className={inputClass} placeholder='"status":"ok"' /></Field>
        <Field label="Service (optional)"><input name="service" className={inputClass} placeholder="order-service" /></Field>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? 'Saving…' : 'Create check'}</Button></div>
      </form>
    </Modal>
  );
}
