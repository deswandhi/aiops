'use client';

import InsightStrip from '../InsightStrip';
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { fmt, Navigate, useApi } from '../../lib/api';
import { Badge, Button, ErrorBox, Loading, Panel, RANGES, Select, Spark, Table, TimeChart } from '../ui';

export default function Services({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  const [minutes, setMinutes] = useState('60');
  const service = params.service;
  const list = useApi(service ? null : `/apm/services?minutes=${minutes}`, [], 60000);
  const range = <Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES} />;

  if (service) return <ServiceDetail service={service} minutes={minutes} range={range} navigate={navigate} />;

  const rows = list.data?.services ?? [];
  return (
    <Panel title="Service catalogue" subtitle="Discovered automatically from OpenTelemetry traces — RED metrics per service" actions={range}>
      {list.error ? <ErrorBox message={list.error} /> : !list.data ? <Loading /> : (
        <Table head={['Service', 'Status', 'Requests', 'Req/min', 'Error rate', 'p50', 'p95', 'p99', 'Operations', 'Traffic']} empty={!rows.length}>
          {rows.map((s: any) => (
            <tr key={s.service} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('apm', { service: s.service })}>
              <td className="font-bold text-indosat-magenta">{s.service}</td>
              <td><Badge>{s.status}</Badge></td>
              <td>{fmt.num(s.requests)}</td>
              <td>{fmt.num(s.rpm, 1)}</td>
              <td>{fmt.pct(s.error_rate, 2)} <span className="text-[11px] text-text-tertiary">({fmt.num(s.errors)})</span></td>
              <td>{fmt.ms(s.p50_ms)}</td>
              <td>{fmt.ms(s.p95_ms)}</td>
              <td>{fmt.ms(s.p99_ms)}</td>
              <td>{s.operations}</td>
              <td><Spark values={s.sparkline.map((p: any) => p.requests)} highlight={s.sparkline.map((p: any) => p.errors)} labels={s.sparkline.map((p: any) => fmt.clock(p.ts))} /></td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function ServiceDetail({ service, minutes, range, navigate }: { service: string; minutes: string; range: React.ReactNode; navigate: Navigate }) {
  const { data, error } = useApi(`/apm/services/${encodeURIComponent(service)}?minutes=${minutes}`, [], 60000);
  const tl = data?.timeline ?? [];
  return (
    <div className="space-y-6">
      <InsightStrip navigate={navigate} service={service} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button onClick={() => navigate('apm')}><ArrowLeft className="w-3.5 h-3.5" /> All services</Button>
        <div className="flex items-center gap-2">
          <Button onClick={() => navigate('traces', { service })}>Traces</Button>
          <Button onClick={() => navigate('logs', { service })}>Logs</Button>
          {range}
        </div>
      </div>
      <h2 className="text-xl font-extrabold">{service}</h2>
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Panel title="Requests and failed requests" subtitle="Per bucket">
              <TimeChart series={[
                { label: 'Requests', points: tl.map((t: any) => ({ ts: t.ts, value: t.requests })) },
                { label: 'Failed', points: tl.map((t: any) => ({ ts: t.ts, value: t.errors })) },
              ]} />
            </Panel>
            <Panel title="Latency" subtitle="Server span duration">
              <TimeChart format={v => fmt.ms(v)} series={[
                { label: 'p50', points: tl.map((t: any) => ({ ts: t.ts, value: t.p50_ms })) },
                { label: 'p95', points: tl.map((t: any) => ({ ts: t.ts, value: t.p95_ms })) },
              ]} />
            </Panel>
          </div>
          <Panel title="Operations" subtitle="All span names recorded by this service" bodyClass="p-2">
            <Table head={['Operation', 'Kind', 'Calls', 'Error rate', 'p50', 'p95', 'p99']} empty={!data.operations.length}>
              {data.operations.map((o: any) => (
                <tr key={o.operation + o.kind} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('traces', { service, operation: o.operation })}>
                  <td className="font-mono text-xs">{o.operation}</td>
                  <td className="text-xs text-text-tertiary">{o.kind.replace('SPAN_KIND_', '').toLowerCase()}</td>
                  <td>{fmt.num(o.calls)}</td>
                  <td>{o.errors ? <span className="font-bold text-[#b0006a]">{fmt.pct(o.error_rate, 2)}</span> : fmt.pct(0, 0)}</td>
                  <td>{fmt.ms(o.p50_ms)}</td><td>{fmt.ms(o.p95_ms)}</td><td>{fmt.ms(o.p99_ms)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Panel title="Dependencies" subtitle="Cross-service calls to and from this service">
              <Table head={['Caller', 'Callee', 'Calls', 'Errors', 'Avg']} empty={!data.dependencies.length}>
                {data.dependencies.map((d: any) => (
                  <tr key={d.source + d.target}>
                    <td className={d.source === service ? 'font-bold' : ''}>{d.source}</td>
                    <td className={d.target === service ? 'font-bold' : ''}>{d.target}</td>
                    <td>{fmt.num(d.calls)}</td><td>{fmt.num(d.errors)}</td><td>{fmt.ms(d.avg_ms)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
            <Panel title="Recent errors" subtitle="Select one to open the trace">
              <Table head={['Time', 'Operation', 'Message']} empty={!data.recent_errors.length}>
                {data.recent_errors.map((e: any) => (
                  <tr key={e.trace_id + e.ts} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('traces', { trace: e.trace_id })}>
                    <td className="text-xs whitespace-nowrap">{fmt.clock(e.ts)}</td>
                    <td className="font-mono text-xs">{e.operation}</td>
                    <td className="text-xs text-text-secondary max-w-[340px] truncate" title={e.message}>{e.message || '—'}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
