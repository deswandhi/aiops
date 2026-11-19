'use client';

import { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { fmt, useApi } from '../../lib/api';
import { Badge, Button, ErrorBox, Loading, Panel, RANGES, Select, Table, toneOf } from '../ui';

export default function Security() {
  const [minutes, setMinutes] = useState('60');
  const [runId, setRunId] = useState(0);
  const scan = useApi(`/security/scan?minutes=${minutes}&sample=5000`, [runId]);
  const audit = useApi('/security/audit?hours=168&limit=300', [], 60000);
  const findings = scan.data?.findings ?? [];
  const serious = findings.filter((f: any) => f.severity !== 'low');

  return (
    <div className="space-y-6">
      <Panel title="Sensitive data scanner" subtitle="Scans recent log bodies and span attributes for personal data, card numbers, and secrets"
        actions={<><Select label="Time range" value={minutes} onChange={setMinutes} options={RANGES.slice(0, 4)} /><Button onClick={() => setRunId(r => r + 1)}>Rescan</Button></>}>
        {scan.error ? <ErrorBox message={scan.error} /> : !scan.data || scan.loading ? <Loading label="Scanning telemetry…" /> : (
          <>
            <div className="flex flex-wrap items-center gap-4 mb-4 text-sm">
              {serious.length ? <span className="flex items-center gap-1.5 font-bold text-[#b0006a]"><ShieldAlert className="w-4 h-4" /> {serious.length} sensitive data type(s) found</span>
                : <span className="flex items-center gap-1.5 font-bold text-[#127a70]"><ShieldCheck className="w-4 h-4" /> No sensitive data found above low severity</span>}
              <span className="text-text-tertiary">Scanned {fmt.num(scan.data.scanned.logs)} logs and {fmt.num(scan.data.scanned.spans)} spans</span>
              <span className="text-text-tertiary">Masking in explorers: <strong>{scan.data.masking_enabled ? 'on' : 'off'}</strong></span>
            </div>
            <Table head={['Data type', 'Severity', 'Occurrences', 'Where', 'Masked sample']} empty={!findings.length}>
              {findings.map((f: any) => (
                <tr key={f.rule} className="align-top">
                  <td className="font-bold">{f.label}</td>
                  <td><Badge tone={toneOf(f.severity === 'medium' ? 'warning' : f.severity)}>{f.severity}</Badge></td>
                  <td>{fmt.num(f.count)}</td>
                  <td className="text-xs">{Object.entries(f.services).map(([s, n]) => `${s} (${n})`).join(', ')}<div className="text-text-tertiary">{Object.entries(f.sources).map(([s, n]) => `${s}: ${n}`).join(' · ')}</div></td>
                  <td className="font-mono text-[11px] max-w-[420px] break-all text-text-secondary">{f.samples[0]?.masked}</td>
                </tr>
              ))}
            </Table>
          </>
        )}
      </Panel>
      <Panel title="Audit trail" subtitle="Every change made through the portal (and denied attempts), last 7 days" bodyClass="p-2">
        {audit.error ? <ErrorBox message={audit.error} /> : !audit.data ? <Loading /> : (
          <Table head={['Time', 'User', 'Role', 'Action', 'Result', 'Address']} empty={!audit.data.entries.length}>
            {audit.data.entries.map((a: any) => (
              <tr key={a.id}>
                <td className="text-xs whitespace-nowrap text-text-tertiary">{fmt.time(a.ts)}</td>
                <td className="font-semibold">{a.username}</td>
                <td className="text-xs">{a.role}</td>
                <td className="font-mono text-xs">{a.method} {a.path}</td>
                <td><Badge tone={a.status < 300 ? 'ok' : a.status === 401 || a.status === 403 ? 'critical' : 'warning'}>{String(a.status)}</Badge></td>
                <td className="text-xs text-text-tertiary">{a.address}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
