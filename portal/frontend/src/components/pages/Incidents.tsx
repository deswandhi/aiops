'use client';

import { FormEvent, useState } from 'react';
import { ArrowLeft, Bot, Plus } from 'lucide-react';
import { api, fmt, Navigate, useApi, useRole } from '../../lib/api';
import { Badge, Button, ErrorBox, Field, Loading, Modal, Panel, Stat, Table, inputClass, toneOf } from '../ui';

const FILTERS: [string, string][] = [['active', 'Active'], ['open', 'Open'], ['acknowledged', 'Acknowledged'], ['resolved', 'Resolved'], ['', 'All']];

export default function Incidents({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  if (params.id) return <IncidentDetail id={params.id} navigate={navigate} />;
  return <IncidentList navigate={navigate} />;
}

function IncidentList({ navigate }: { navigate: Navigate }) {
  const [status, setStatus] = useState('active');
  const { data, error, reload } = useApi(`/incidents?status=${status}`, [], 30000);
  const role = useRole();
  const [creating, setCreating] = useState(false);
  const counts = data?.counts ?? {};
  const conv = data?.convergence;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat label="Open" value={counts.open ?? 0} tone={counts.open ? 'critical' : 'ok'} />
        <Stat label="Acknowledged" value={counts.acknowledged ?? 0} tone={counts.acknowledged ? 'warning' : 'ok'} />
        <Stat label="Resolved" value={counts.resolved ?? 0} />
        <Stat label="Alert convergence" value={conv && conv.incidents ? `${(conv.alerts / conv.incidents).toFixed(1)}×` : '—'}
          sub={conv ? `${conv.alerts} alerts → ${conv.incidents} incidents` : undefined} />
      </div>
      <Panel title="Incident queue"
        actions={<>
          <div className="flex rounded-lg bg-surface-hover p-0.5" role="tablist">
            {FILTERS.map(([v, l]) => <button key={v} role="tab" aria-selected={status === v} onClick={() => setStatus(v)}
              className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${status === v ? 'bg-white shadow-sm text-text-primary' : 'text-text-tertiary'}`}>{l}</button>)}
          </div>
          {role === 'admin' && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> Declare incident</Button>}
        </>}>
        {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
          <Table head={['#', 'Title', 'Service', 'Severity', 'Status', 'Alerts', 'Assignee', 'Opened']} empty={!data.incidents.length}>
            {data.incidents.map((i: any) => (
              <tr key={i.id} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('incidents', { id: String(i.id) })}>
                <td className="text-text-tertiary">{i.id}</td>
                <td className="font-bold">{i.title}</td>
                <td>{i.service || '—'}</td>
                <td><Badge>{i.severity}</Badge></td>
                <td><Badge>{i.status}</Badge></td>
                <td>{i.alert_count}</td>
                <td>{i.assignee || <span className="text-text-tertiary">unassigned</span>}</td>
                <td className="text-xs text-text-tertiary whitespace-nowrap">{fmt.ago(i.opened_at)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
      {creating && <DeclareForm onClose={() => setCreating(false)} onSaved={id => { setCreating(false); reload(); navigate('incidents', { id: String(id) }); }} />}
    </div>
  );
}

function DeclareForm({ onClose, onSaved }: { onClose: () => void; onSaved: (id: number) => void }) {
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const inc = await api('/incidents', { method: 'POST', json: { title: f.get('title'), service: f.get('service'), severity: f.get('severity'), description: f.get('description'), assignee: f.get('assignee') } });
      onSaved(inc.id);
    } catch (err: any) { setError(err.message); }
  };
  return (
    <Modal title="Declare incident" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title"><input name="title" required className={inputClass} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Service"><input name="service" className={inputClass} /></Field>
          <Field label="Severity"><select name="severity" defaultValue="high" className={inputClass}>{['critical', 'high', 'medium', 'low'].map(s => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Assignee"><input name="assignee" className={inputClass} /></Field>
        </div>
        <Field label="Description"><textarea name="description" rows={3} className={inputClass} /></Field>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Declare</Button></div>
      </form>
    </Modal>
  );
}

function IncidentDetail({ id, navigate }: { id: string; navigate: Navigate }) {
  const { data: inc, error, reload } = useApi(`/incidents/${id}`, [], 30000);
  const role = useRole();
  const [note, setNote] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [rca, setRca] = useState<{ summary: string; engine: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key); setActionError(null);
    try { await fn(); reload(); } catch (e: any) { setActionError(e.message); } finally { setBusy(''); }
  };
  const patch = (json: Record<string, unknown>) => run('patch', () => api(`/incidents/${id}`, { method: 'PATCH', json }));
  const admin = role === 'admin';

  if (error) return <ErrorBox message={error} />;
  if (!inc) return <Loading />;
  const summary = rca?.summary ?? inc.rca;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => navigate('incidents')}><ArrowLeft className="w-3.5 h-3.5" /> Incident queue</Button>
        {admin && <div className="flex flex-wrap gap-2">
          {inc.status === 'open' && <Button disabled={!!busy} onClick={() => patch({ status: 'acknowledged' })}>Acknowledge</Button>}
          {inc.status !== 'resolved' ? <Button variant="primary" disabled={!!busy} onClick={() => patch({ status: 'resolved' })}>Resolve</Button>
            : <Button disabled={!!busy} onClick={() => patch({ status: 'open' })}>Reopen</Button>}
        </div>}
      </div>
      {actionError && <ErrorBox message={actionError} />}
      <div>
        <div className="flex flex-wrap items-center gap-2 mb-1"><Badge>{inc.severity}</Badge><Badge>{inc.status}</Badge>
          <span className="text-xs text-text-tertiary">#{inc.id} · opened {fmt.time(inc.opened_at)}{inc.resolved_at ? ` · resolved ${fmt.time(inc.resolved_at)}` : ''}</span></div>
        <h2 className="text-xl font-extrabold">{inc.title}</h2>
        {inc.description && <p className="text-sm text-text-secondary mt-1">{inc.description}</p>}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6">
        <div className="space-y-6">
          <Panel title="Root cause analysis" subtitle="Evidence from traces and logs in the incident window, narrated by Gemini when configured"
            actions={admin && <Button variant="primary" disabled={!!busy} onClick={() => run('rca', async () => setRca(await api(`/incidents/${id}/rca`, { method: 'POST' })))}>
              <Bot className="w-3.5 h-3.5" /> {busy === 'rca' ? 'Analysing…' : summary ? 'Re-run analysis' : 'Analyse'}</Button>}>
            {summary ? <div className="text-sm whitespace-pre-wrap leading-relaxed">{summary}{rca && <div className="mt-3 text-[11px] text-text-tertiary">Engine: {rca.engine}</div>}</div>
              : <p className="text-sm text-text-tertiary">No analysis yet.</p>}
          </Panel>
          <Panel title="Timeline">
            <ol className="relative border-l-2 border-border-subtle ml-2 space-y-4">
              {inc.timeline.map((e: any) => (
                <li key={e.id} className="ml-4">
                  <span className={`absolute -left-[7px] w-3 h-3 rounded-full ${toneOf(e.severity) === 'critical' ? 'bg-indosat-magenta' : toneOf(e.severity) === 'warning' ? 'bg-indosat-yellow' : 'bg-indosat-teal'}`} />
                  <div className="text-xs text-text-tertiary">{fmt.time(e.ts)} · {e.type}</div>
                  <div className="text-sm font-semibold">{e.title}</div>
                  {e.message && <div className="text-sm text-text-secondary whitespace-pre-wrap">{e.message}</div>}
                </li>
              ))}
            </ol>
            {admin && <form className="mt-5 flex gap-2" onSubmit={e => { e.preventDefault(); if (note.trim()) run('note', async () => { await api(`/incidents/${id}/notes`, { method: 'POST', json: { text: note } }); setNote(''); }); }}>
              <input aria-label="Add a note" className={inputClass} value={note} onChange={e => setNote(e.target.value)} placeholder="Add a note to the timeline…" />
              <Button type="submit" disabled={!!busy}>Add note</Button>
            </form>}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Details">
            <dl className="text-sm space-y-3">
              <div><dt className="text-[11px] font-extrabold uppercase text-text-tertiary">Service</dt>
                <dd>{inc.service ? <button className="font-bold text-indosat-magenta cursor-pointer" onClick={() => navigate('apm', { service: inc.service })}>{inc.service}</button> : '—'}</dd></div>
              <div><dt className="text-[11px] font-extrabold uppercase text-text-tertiary">Assignee</dt>
                <dd>{admin ? <form className="flex gap-2 mt-1" onSubmit={e => { e.preventDefault(); patch({ assignee: assignee ?? inc.assignee }); }}>
                  <input aria-label="Assignee" className={inputClass} value={assignee ?? inc.assignee} onChange={e => setAssignee(e.target.value)} placeholder="unassigned" />
                  <Button type="submit">Save</Button></form> : inc.assignee || 'unassigned'}</dd></div>
              <div><dt className="text-[11px] font-extrabold uppercase text-text-tertiary">Converged alerts</dt><dd>{inc.alert_count}</dd></div>
              {admin && <div><dt className="text-[11px] font-extrabold uppercase text-text-tertiary">Severity</dt>
                <dd><select aria-label="Severity" className={inputClass} value={inc.severity} onChange={e => patch({ severity: e.target.value })}>
                  {['critical', 'high', 'medium', 'low', 'info'].map(s => <option key={s}>{s}</option>)}</select></dd></div>}
            </dl>
          </Panel>
          <Panel title="Firing monitors">
            {inc.monitors.length === 0 ? <p className="text-sm text-text-tertiary">None firing.</p> : (
              <ul className="space-y-2 text-sm">{inc.monitors.map((m: any) => (
                <li key={m.id} className="flex items-center justify-between gap-2"><span className="font-semibold">{m.name}</span><span className="text-xs">{fmt.num(m.last_value, 2)} {m.comparator} {m.threshold}</span></li>))}</ul>
            )}
          </Panel>
          {inc.service && <Panel title="Investigate">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate('traces', { service: inc.service, status: 'error' })}>Failed traces</Button>
              <Button onClick={() => navigate('logs', { service: inc.service })}>Logs</Button>
              <Button onClick={() => navigate('diagnostic')}>Causal graph</Button>
            </div>
          </Panel>}
        </div>
      </div>
    </div>
  );
}
