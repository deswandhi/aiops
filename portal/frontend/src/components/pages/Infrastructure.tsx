'use client';

import { useState } from 'react';
import { Server } from 'lucide-react';
import { fmt, useApi } from '../../lib/api';
import { Badge, ErrorBox, Loading, Panel, RANGES, Select, TimeChart } from '../ui';

function Meter({ label, value }: { label: string; value: number | null }) {
  const v = value ?? 0;
  const tone = v >= 90 ? 'bg-indosat-magenta' : v >= 75 ? 'bg-indosat-yellow' : 'bg-indosat-teal';
  return (
    <div>
      <div className="flex justify-between text-xs font-bold mb-1"><span className="text-text-secondary">{label}</span><span>{fmt.pct(value)}</span></div>
      <div className="h-2 rounded-full bg-surface-hover overflow-hidden" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(v, 100)}%` }} />
      </div>
    </div>
  );
}

export default function Infrastructure() {
  const hosts = useApi('/infra/hosts', [], 60000);
  const [host, setHost] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('60');
  const selected = host ?? hosts.data?.hosts?.[0]?.host ?? null;
  const detail = useApi(selected ? `/infra/hosts/${encodeURIComponent(selected)}?minutes=${minutes}` : null);
  const s = detail.data?.series;

  return (
    <div className="space-y-6">
      {hosts.error ? <ErrorBox message={hosts.error} /> : !hosts.data ? <Loading /> : hosts.data.hosts.length === 0 ? (
        <Panel><p className="text-sm text-text-tertiary">No hosts are sending node-exporter metrics.</p></Panel>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {hosts.data.hosts.map((h: any) => (
            <button key={h.host} onClick={() => setHost(h.host)}
              className={`glass-panel p-5 text-left space-y-3 cursor-pointer ${selected === h.host ? 'ring-2 ring-indosat-magenta/30' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-bold"><Server className="w-4 h-4 text-text-tertiary" /> {h.host}</span>
                <Badge>{h.status}</Badge>
              </div>
              <div className="text-xs text-text-tertiary">{h.cpu_cores ?? '?'} cores · load {fmt.num(h.load1, 2)} · seen {fmt.ago(h.last_seen)}</div>
              <Meter label="CPU" value={h.cpu_pct} />
              <Meter label="Memory" value={h.memory_used_pct} />
              <Meter label="Root disk" value={h.disk_used_pct} />
            </button>
          ))}
        </div>
      )}
      {selected && (
        <Panel title={`Host ${selected}`} actions={<Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES} />}>
          {detail.error ? <ErrorBox message={detail.error} /> : !s ? <Loading /> : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">CPU used</h3>
                <TimeChart area min={0} format={v => fmt.pct(v, 0)} series={[{ label: 'CPU', points: s.cpu_pct }]} /></div>
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Memory used</h3>
                <TimeChart area min={0} format={v => fmt.pct(v, 0)} series={[{ label: 'Memory', points: s.memory_used_pct }]} /></div>
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Network throughput</h3>
                <TimeChart format={v => `${fmt.bytes(v)}/s`} series={[{ label: 'Received', points: s.net_rx_bytes_per_s }, { label: 'Sent', points: s.net_tx_bytes_per_s }]} /></div>
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Disk throughput</h3>
                <TimeChart format={v => `${fmt.bytes(v)}/s`} series={[{ label: 'Read', points: s.disk_read_bytes_per_s }, { label: 'Written', points: s.disk_write_bytes_per_s }]} /></div>
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Load average (1m)</h3>
                <TimeChart min={0} series={[{ label: 'load1', points: s.load1 }]} /></div>
              <div><h3 className="text-xs font-extrabold uppercase text-text-secondary mb-2">Root disk used</h3>
                <TimeChart min={0} format={v => fmt.pct(v, 0)} series={[{ label: 'Disk', points: s.disk_used_pct }]} /></div>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
