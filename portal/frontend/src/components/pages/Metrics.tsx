'use client';

import { useState } from 'react';
import { fmt, useApi } from '../../lib/api';
import { ErrorBox, Loading, Panel, RANGES, Select, Table, TimeChart, inputClass } from '../ui';

const AGGS: Record<string, [string, string][]> = {
  gauge: [['avg', 'Average'], ['max', 'Max'], ['min', 'Min'], ['p95', 'p95']],
  sum: [['rate', 'Rate per second'], ['avg', 'Average value'], ['max', 'Max value']],
  histogram: [['avg', 'Average'], ['rate', 'Observations per second'], ['max', 'Max'], ['min', 'Min']],
};

export default function Metrics() {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ name: string; type: string } | null>(null);
  const [agg, setAgg] = useState('avg');
  const [minutes, setMinutes] = useState('60');
  const [bySvc, setBySvc] = useState(false);
  const names = useApi(`/explorer/metrics/names?q=${encodeURIComponent(q)}&minutes=1440`);
  const series = useApi(picked ? `/explorer/metrics/series?${new URLSearchParams({
    name: picked.name, type: picked.type, agg, minutes, group_by_service: String(bySvc) })}` : null);
  const tooMany = (series.data?.series?.length ?? 0) > 3;

  const pick = (m: any) => { setPicked({ name: m.name, type: m.type }); setAgg(AGGS[m.type][0][0]); };
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-6">
      <Panel title="Metric catalogue" subtitle="Every metric received in the last 24 hours" bodyClass="p-3">
        <input aria-label="Filter metrics" className={`${inputClass} mb-3`} placeholder="Filter, e.g. node_memory" value={q} onChange={e => setQ(e.target.value)} />
        {names.error ? <ErrorBox message={names.error} /> : !names.data ? <Loading /> : (
          <ul className="max-h-[620px] overflow-y-auto divide-y divide-border-subtle">
            {names.data.metrics.map((m: any) => (
              <li key={m.name + m.type}>
                <button onClick={() => pick(m)} className={`w-full text-left px-2 py-2 rounded-md cursor-pointer ${picked?.name === m.name ? 'bg-indosat-magenta/10' : 'hover:bg-surface-hover'}`}>
                  <div className="font-mono text-xs font-bold break-all">{m.name}</div>
                  <div className="text-[11px] text-text-tertiary">{m.type}{m.unit ? ` · ${m.unit}` : ''}{m.description ? ` · ${m.description}` : ''}</div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={picked ? picked.name : 'Select a metric'} subtitle={picked ? `${picked.type} metric` : 'Pick a metric from the catalogue to chart it'}
        actions={picked && <>
          <Select label="Aggregation" value={agg} onChange={setAgg} options={AGGS[picked.type]} />
          <label className="flex items-center gap-1.5 text-xs font-bold text-text-secondary"><input type="checkbox" checked={bySvc} onChange={e => setBySvc(e.target.checked)} /> Split by service</label>
          <Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES} />
        </>}>
        {!picked ? <p className="text-sm text-text-tertiary py-16 text-center">No metric selected.</p>
          : series.error ? <ErrorBox message={series.error} /> : !series.data ? <Loading /> : (
            <>
              {tooMany && <p className="text-xs text-text-tertiary mb-2">Showing the first 3 of {series.data.series.length} services; all are listed in the table.</p>}
              <TimeChart height={320} format={v => fmt.num(v, 3)} series={series.data.series.slice(0, 3)} />
              <div className="mt-5">
                <Table head={['Series', 'Latest', 'Min', 'Max', 'Points']}>
                  {series.data.series.map((s: any) => {
                    const vals = s.points.map((p: any) => p.value).filter((v: any) => v !== null);
                    return (
                      <tr key={s.label}>
                        <td className="font-semibold">{s.label}</td>
                        <td>{fmt.num(vals[vals.length - 1], 3)}</td>
                        <td>{fmt.num(Math.min(...vals), 3)}</td>
                        <td>{fmt.num(Math.max(...vals), 3)}</td>
                        <td>{vals.length}</td>
                      </tr>
                    );
                  })}
                </Table>
              </div>
            </>
          )}
      </Panel>
    </div>
  );
}
