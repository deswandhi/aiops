'use client';

import InsightStrip from '../InsightStrip';
import { FormEvent, useState } from 'react';
import { Search, ShieldCheck } from 'lucide-react';
import { fmt, Navigate, useApi } from '../../lib/api';
import { Badge, Button, ErrorBox, Loading, Panel, RANGES, SERIES, Select, Table, TimeBars, inputClass } from '../ui';

const SEVERITIES: [string, string][] = [['', 'All severities'], ['ERROR,FATAL', 'Errors'], ['WARN,WARNING', 'Warnings'], ['INFO', 'Info'], ['DEBUG', 'Debug']];

export default function Logs({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  const [minutes, setMinutes] = useState('60');
  const [service, setService] = useState(params.service ?? '');
  const [severity, setSeverity] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const traceId = params.trace_id ?? '';
  const services = useApi('/apm/services?minutes=1440');
  const qs = new URLSearchParams({ minutes: traceId ? '4320' : minutes, service, severity, q, trace_id: traceId, limit: '300' });
  const { data, error, loading } = useApi(`/explorer/logs?${qs}`);

  const submit = (e: FormEvent) => { e.preventDefault(); setQ(text); };
  const h = data?.histogram ?? [];
  return (
    <div className="space-y-6">
      <InsightStrip navigate={navigate} service={service} />
      <Panel title="Log explorer" subtitle={traceId ? `Logs correlated with trace ${traceId}` : 'Full-text search across all services'}
        actions={<>
          {data?.masked && <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indosat-teal"><ShieldCheck className="w-3.5 h-3.5" /> Sensitive data masked</span>}
          {traceId ? <Button onClick={() => navigate('logs')}>Clear trace filter</Button> : <Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES} />}
        </>}>
        <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-[1fr_200px_180px_auto] gap-3 mb-5">
          <input aria-label="Search log text" className={inputClass} placeholder="Search text, e.g. timeout or 402" value={text} onChange={e => setText(e.target.value)} />
          <select aria-label="Service" className={inputClass} value={service} onChange={e => setService(e.target.value)}>
            <option value="">All services</option>
            {(services.data?.services ?? []).map((s: any) => <option key={s.service}>{s.service}</option>)}
          </select>
          <select aria-label="Severity" className={inputClass} value={severity} onChange={e => setSeverity(e.target.value)}>
            {SEVERITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Button type="submit" variant="primary"><Search className="w-3.5 h-3.5" /> Search</Button>
        </form>
        {error ? <ErrorBox message={error} /> : !data || loading ? <Loading /> : (
          <>
            <div className="flex flex-wrap gap-2 mb-3 text-xs">
              <span className="font-bold">{fmt.num(data.total)} matching lines</span>
              {data.facets.slice(0, 8).map((f: any) => <span key={f.service + f.severity} className="text-text-tertiary">· {f.service} {f.severity.toLowerCase()} {fmt.compact(f.count)}</span>)}
            </div>
            <TimeBars series={[
              { label: 'Errors', color: SERIES[1], points: h.map((b: any) => ({ ts: b.ts, value: b.errors })) },
              { label: 'Warnings', color: SERIES[2], points: h.map((b: any) => ({ ts: b.ts, value: b.warnings })) },
              { label: 'Other', color: SERIES[0], points: h.map((b: any) => ({ ts: b.ts, value: b.total - b.errors - b.warnings })) },
            ]} />
          </>
        )}
      </Panel>
      {data && (
        <Panel title={`Latest ${data.logs.length} lines`} bodyClass="p-2">
          <Table head={['Time', 'Severity', 'Service', 'Message', 'Trace']} empty={!data.logs.length}>
            {data.logs.map((l: any, i: number) => (
              <tr key={i} className="align-top">
                <td className="text-xs whitespace-nowrap text-text-tertiary">{fmt.time(l.ts)}</td>
                <td><Badge>{l.severity || 'log'}</Badge></td>
                <td className="text-xs font-semibold whitespace-nowrap">{l.service}</td>
                <td className="font-mono text-xs whitespace-pre-wrap break-all max-w-[720px]">{l.body}</td>
                <td>{l.trace_id && <button className="text-xs font-bold text-indosat-magenta cursor-pointer" onClick={() => navigate('traces', { trace: l.trace_id })}>View</button>}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
    </div>
  );
}
