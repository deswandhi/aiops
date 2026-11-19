'use client';

import { FormEvent, useState } from 'react';
import { GitCommitHorizontal } from 'lucide-react';
import { api, fmt, Navigate, useApi, useRole } from '../../lib/api';
import { Badge, Button, ErrorBox, Field, Loading, Modal, Panel, Select, Table, inputClass, toneOf } from '../ui';

const SOURCES: [string, string][] = [['', 'All types'], ['incident', 'Incidents'], ['alert', 'Alerts'], ['synthetic', 'Synthetics'], ['change', 'Changes'], ['notification', 'Notifications']];

export default function Events({ navigate }: { navigate: Navigate }) {
  const [hours, setHours] = useState('24');
  const [type, setType] = useState('');
  const { data, error, reload } = useApi(`/events?hours=${hours}&type=${type}&limit=500`, [], 30000);
  const role = useRole();
  const [recording, setRecording] = useState(false);

  return (
    <Panel title="Event stream" subtitle="Everything that happened: alerts, incident changes, synthetic failures, deployments and other changes"
      actions={<>
        <Select label="Event type" value={type} onChange={setType} options={SOURCES} />
        <Select label="Time range" value={hours} onChange={setHours} options={[['1', 'Last hour'], ['24', 'Last 24 hours'], ['168', 'Last 7 days'], ['720', 'Last 30 days']]} />
        {role === 'admin' && <Button variant="primary" onClick={() => setRecording(true)}><GitCommitHorizontal className="w-3.5 h-3.5" /> Record change</Button>}
      </>}>
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <Table head={['Time', 'Type', 'Severity', 'Service', 'Event', 'Source']} empty={!data.events.length}>
          {data.events.map((e: any) => (
            <tr key={e.id} className={e.incident_id ? 'hover:bg-surface-hover/50 cursor-pointer' : ''}
              onClick={() => e.incident_id && navigate('incidents', { id: String(e.incident_id) })}>
              <td className="text-xs whitespace-nowrap text-text-tertiary">{fmt.time(e.ts)}</td>
              <td className="font-mono text-xs">{e.type}</td>
              <td><Badge tone={toneOf(e.severity)}>{e.severity}</Badge></td>
              <td>{e.service || '—'}</td>
              <td><span className="font-semibold">{e.title}</span>{e.message && <div className="text-xs text-text-secondary max-w-[520px] truncate" title={e.message}>{e.message}</div>}</td>
              <td className="text-xs text-text-tertiary">{e.source}</td>
            </tr>
          ))}
        </Table>
      )}
      {recording && <ChangeForm onClose={() => setRecording(false)} onSaved={() => { setRecording(false); reload(); }} />}
    </Panel>
  );
}

function ChangeForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await api('/events', { method: 'POST', json: { type: f.get('type'), title: f.get('title'), service: f.get('service'), message: f.get('message') } });
      onSaved();
    } catch (err: any) { setError(err.message); }
  };
  return (
    <Modal title="Record a change" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-text-secondary">Pipelines can post the same JSON to <code className="font-mono">POST /api/events</code> to mark deployments automatically.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select name="type" className={inputClass}>
            <option value="change.deployment">Deployment</option><option value="change.config">Configuration change</option>
            <option value="change.feature_flag">Feature flag</option><option value="change.maintenance">Maintenance</option></select></Field>
          <Field label="Service"><input name="service" className={inputClass} placeholder="payment-service" /></Field>
        </div>
        <Field label="Title"><input name="title" required className={inputClass} placeholder="payment-service v1.4.2 deployed" /></Field>
        <Field label="Details"><textarea name="message" rows={3} className={inputClass} /></Field>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Record</Button></div>
      </form>
    </Modal>
  );
}
