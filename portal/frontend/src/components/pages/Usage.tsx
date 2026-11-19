'use client';

import { useState } from 'react';
import { fmt, useApi } from '../../lib/api';
import { ErrorBox, Loading, Panel, Select, Stat, Table, TimeChart } from '../ui';

export default function Usage() {
  const [hours, setHours] = useState('24');
  const { data, error } = useApi(`/usage?hours=${hours}`);
  if (error) return <ErrorBox message={error} />;
  if (!data) return <Loading />;
  const signals = ['traces', 'logs', 'metrics'];
  const retention = data.tables.map((t: any) => t.retention_days).filter((d: any) => d !== null);
  const ratio = data.totals.compressed_bytes ? data.totals.uncompressed_bytes / data.totals.compressed_bytes : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat label="Stored records" value={fmt.compact(data.totals.rows)} sub="Across traces, logs, and metrics" />
        <Stat label="Disk used" value={fmt.bytes(data.totals.compressed_bytes)} sub={`${fmt.bytes(data.totals.uncompressed_bytes)} before compression`} />
        <Stat label="Compression" value={ratio ? `${ratio.toFixed(1)}×` : '—'} sub="ClickHouse columnar storage" />
        <Stat label="Retention" value={!retention.length ? 'no TTL' : Math.min(...retention) === Math.max(...retention) ? `${retention[0]} days` : `${Math.min(...retention)}–${Math.max(...retention)} days`} sub="Set per table by TTL" />
      </div>
      <Panel title="Ingestion volume" subtitle="Records received per hour, by signal" actions={<Select label="Time range" value={hours} onChange={setHours} options={[['6', 'Last 6 hours'], ['24', 'Last 24 hours'], ['72', 'Last 3 days']]} />}>
        <TimeChart format={v => fmt.compact(v)} series={signals.map(sig => ({ label: sig, points: data.hourly.filter((h: any) => h.signal === sig).map((h: any) => ({ ts: h.ts, value: h.records })) }))} />
      </Panel>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel title="Storage by table" bodyClass="p-2">
          <Table head={['Table', 'Signal', 'Records', 'On disk', 'Ratio', 'Retention']}>
            {data.tables.map((t: any) => (
              <tr key={t.table}><td className="font-mono text-xs">{t.table}</td><td>{t.signal}</td><td>{fmt.compact(t.rows)}</td>
                <td>{fmt.bytes(t.compressed_bytes)}</td><td>{t.compression_ratio ? `${t.compression_ratio}×` : '—'}</td><td>{t.retention}</td></tr>
            ))}
          </Table>
        </Panel>
        <Panel title={`Ingestion by service · last ${hours}h`} subtitle="Use this to find noisy sources before they drive cost" bodyClass="p-2">
          <Table head={['Service', 'Signal', 'Records', 'Per hour']}>
            {data.ingest_by_service.map((r: any) => (
              <tr key={r.signal + r.service}><td className="font-semibold">{r.service}</td><td>{r.signal}</td><td>{fmt.num(r.records)}</td><td>{fmt.num(r.per_hour)}</td></tr>
            ))}
          </Table>
        </Panel>
      </div>
    </div>
  );
}
