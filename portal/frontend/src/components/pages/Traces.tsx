'use client';

import { FormEvent, Fragment, useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { fmt, Navigate, useApi } from '../../lib/api';
import InsightStrip from '../InsightStrip';
import { Badge, Button, ErrorBox, Loading, Panel, RANGES, SERIES, Select, Table, inputClass } from '../ui';

export default function Traces({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  if (params.trace) return <TraceView traceId={params.trace} navigate={navigate} />;
  return (
    <div className="space-y-6">
      <InsightStrip navigate={navigate} service={params.service ?? ''} />
      <TraceSearch navigate={navigate} params={params} />
    </div>
  );
}

function TraceSearch({ navigate, params }: { navigate: Navigate; params: Record<string, string> }) {
  const [minutes, setMinutes] = useState('60');
  const [service, setService] = useState(params.service ?? '');
  const [status, setStatus] = useState(params.status ?? '');
  const [operation, setOperation] = useState(params.operation ?? '');
  const [minMs, setMinMs] = useState('');
  const [query, setQuery] = useState({ operation: params.operation ?? '', minMs: '' });
  const services = useApi('/apm/services?minutes=1440');
  const qs = new URLSearchParams({ minutes, service, status, operation: query.operation, min_ms: query.minMs || '0', limit: '200' });
  const { data, error, loading } = useApi(`/explorer/traces?${qs}`);

  const submit = (e: FormEvent) => { e.preventDefault(); setQuery({ operation, minMs }); };
  return (
    <Panel title="Trace explorer" subtitle="One row per trace (root span). A trace is failed when any of its spans errored."
      actions={<Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES} />}>
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-5 gap-3 mb-5">
        <select aria-label="Service" className={inputClass} value={service} onChange={e => setService(e.target.value)}>
          <option value="">All services</option>
          {(services.data?.services ?? []).map((s: any) => <option key={s.service}>{s.service}</option>)}
        </select>
        <select aria-label="Status" className={inputClass} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Any status</option><option value="error">Failed</option><option value="ok">Succeeded</option>
        </select>
        <input aria-label="Operation contains" className={inputClass} placeholder="Operation contains…" value={operation} onChange={e => setOperation(e.target.value)} />
        <input aria-label="Minimum duration (ms)" className={inputClass} placeholder="Min duration (ms)" inputMode="decimal" value={minMs} onChange={e => setMinMs(e.target.value)} />
        <Button type="submit" variant="primary"><Search className="w-3.5 h-3.5" /> Search</Button>
      </form>
      {error ? <ErrorBox message={error} /> : !data || loading ? <Loading /> : (
        <Table head={['Time', 'Root service', 'Operation', 'Duration', 'Spans', 'Services', 'Status']} empty={!data.traces.length}>
          {data.traces.map((t: any) => (
            <tr key={t.trace_id} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('traces', { trace: t.trace_id })}>
              <td className="text-xs whitespace-nowrap">{fmt.time(t.ts)}</td>
              <td className="font-semibold">{t.service}</td>
              <td className="font-mono text-xs">{t.operation}</td>
              <td>{fmt.ms(t.duration_ms)}</td>
              <td>{t.spans}</td><td>{t.services}</td>
              <td>{t.error ? <Badge tone="critical">{`${t.error_spans} failed`}</Badge> : <Badge tone="ok">ok</Badge>}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

interface Span { span_id: string; parent_id: string; service: string; name: string; kind: string; status: string;
  status_message: string; offset_ms: number; duration_ms: number; attributes: Record<string, string>; depth?: number }

function order(spans: Span[]): Span[] {
  const children: Record<string, Span[]> = {};
  const ids = new Set(spans.map(s => s.span_id));
  for (const s of spans) (children[ids.has(s.parent_id) ? s.parent_id : ''] ??= []).push(s);
  const out: Span[] = [];
  const walk = (parent: string, depth: number) =>
    (children[parent] ?? []).sort((a, b) => a.offset_ms - b.offset_ms).forEach(s => { out.push({ ...s, depth }); walk(s.span_id, depth + 1); });
  walk('', 0);
  return out;
}

function TraceView({ traceId, navigate }: { traceId: string; navigate: Navigate }) {
  const { data, error } = useApi(`/explorer/traces/${encodeURIComponent(traceId)}`);
  const [selected, setSelected] = useState<string | null>(null);
  const spans = useMemo(() => (data ? order(data.spans) : []), [data]);
  const colors = useMemo(() => Object.fromEntries((data?.services ?? []).map((s: string, i: number) => [s, SERIES[i % SERIES.length]])), [data]);
  const span = spans.find(s => s.span_id === selected);
  const total = data?.duration_ms || 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => navigate('traces')}><ArrowLeft className="w-3.5 h-3.5" /> Trace search</Button>
        <Button onClick={() => navigate('logs', { trace_id: traceId })}>Logs for this trace</Button>
        <span className="font-mono text-xs text-text-tertiary break-all">{traceId}</span>
      </div>
      {error ? <ErrorBox message={error} /> : !data ? <Loading /> : (
        <>
          <Panel title={`Waterfall · ${fmt.ms(data.duration_ms)} · ${spans.length} spans`}
            subtitle={<span className="flex flex-wrap gap-3 mt-1">{data.services.map((s: string) => <span key={s} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: colors[s] }} />{s}</span>)}</span>}
            bodyClass="p-2">
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                {spans.map(s => {
                  const failed = s.status === 'STATUS_CODE_ERROR';
                  return (
                    <button key={s.span_id} onClick={() => setSelected(s.span_id)}
                      className={`w-full grid grid-cols-[minmax(240px,34%)_1fr_80px] items-center gap-3 px-3 py-1.5 text-left text-xs rounded-md cursor-pointer ${selected === s.span_id ? 'bg-indosat-magenta/10' : 'hover:bg-surface-hover'}`}>
                      <span className="truncate" style={{ paddingLeft: (s.depth ?? 0) * 14 }} title={`${s.service} · ${s.name}`}>
                        <span className="font-bold">{s.service}</span> <span className="font-mono text-text-secondary">{s.name}</span>
                        {failed && <span className="ml-1 font-extrabold text-[#b0006a]">· failed</span>}
                      </span>
                      <span className="relative h-3.5 bg-surface-hover rounded">
                        <span className="absolute top-0 h-full rounded" style={{
                          left: `${(s.offset_ms / total) * 100}%`, width: `max(3px, ${(s.duration_ms / total) * 100}%)`,
                          background: colors[s.service], outline: failed ? '2px solid #b0006a' : undefined,
                        }} />
                      </span>
                      <span className="text-right tabular-nums">{fmt.ms(s.duration_ms)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Panel>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Panel title={span ? `${span.service} · ${span.name}` : 'Span details'} subtitle={span ? `${span.kind.replace('SPAN_KIND_', '').toLowerCase()} · starts at +${fmt.ms(span.offset_ms)}` : 'Select a span in the waterfall'}>
              {span ? (
                <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-xs">
                  <dt className="font-bold text-text-tertiary">Status</dt><dd>{span.status.replace('STATUS_CODE_', '')}{span.status_message ? ` — ${span.status_message}` : ''}</dd>
                  {Object.entries(span.attributes).map(([k, v]) => <Fragment key={k}><dt className="font-mono text-text-tertiary">{k}</dt><dd className="font-mono break-all">{v}</dd></Fragment>)}
                </dl>
              ) : <p className="text-sm text-text-tertiary">Attributes are shown with sensitive values masked.</p>}
            </Panel>
            <Panel title={`Logs in this trace (${data.logs.length})`}>
              {data.logs.length === 0 ? <p className="text-sm text-text-tertiary">No logs were correlated with this trace.</p> : (
                <ul className="space-y-1.5 text-xs font-mono max-h-[360px] overflow-y-auto">
                  {data.logs.map((l: any, i: number) => (
                    <li key={i} className={l.span_id === selected ? 'bg-indosat-yellow/20 rounded px-1' : 'px-1'}>
                      <span className="text-text-tertiary">{fmt.clock(l.ts)}</span> <Badge>{l.severity || 'log'}</Badge> <span className="font-bold">{l.service}</span> {l.body}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
