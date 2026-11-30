'use client';

import { ArrowRight } from 'lucide-react';
import { fmt, Navigate, useApi } from '../../lib/api';
import InsightStrip from '../InsightStrip';
import { Badge, ErrorBox, Panel, Spark, Stat, Table, toneOf } from '../ui';

export default function Overview({ navigate }: { navigate: Navigate }) {
  const services = useApi('/apm/services?minutes=60', [], 60000);
  const incidents = useApi('/incidents?status=active', [], 30000);
  const slos = useApi('/slos', [], 60000);
  const checks = useApi('/synthetics?hours=24', [], 60000);
  const hosts = useApi('/infra/hosts', [], 60000);
  const events = useApi('/events?hours=24&limit=12', [], 30000);

  const svc = services.data?.services ?? [];
  const active = incidents.data?.incidents ?? [];
  const sloList = slos.data?.slos ?? [];
  const breached = sloList.filter((s: any) => s.status === 'breached').length;
  const checkList = checks.data?.checks ?? [];
  const failing = checkList.filter((c: any) => c.last_ok === 0).length;
  const uptimes = checkList.map((c: any) => c.uptime_pct).filter((v: any) => v !== null);
  const uptime = uptimes.length ? uptimes.reduce((a: number, b: number) => a + b, 0) / uptimes.length : null;
  const conv = incidents.data?.convergence;

  return (
    <div className="space-y-6">
      <InsightStrip navigate={navigate} />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <Stat label="Active incidents" value={incidents.data ? active.length : '—'} tone={active.length ? 'critical' : 'ok'}
          sub={conv ? `${conv.alerts} alerts converged into ${conv.incidents} incidents` : undefined} />
        <Stat label="SLOs breached" value={slos.data ? `${breached} / ${sloList.length}` : '—'} tone={breached ? 'critical' : 'ok'}
          sub="Against each objective's window" />
        <Stat label="Synthetic uptime (24h)" value={fmt.pct(uptime, 2)} tone={failing ? 'critical' : 'ok'}
          sub={`${failing} of ${checkList.length} checks failing now`} />
        <Stat label="Services reporting" value={services.data ? svc.length : '—'}
          tone={svc.some((s: any) => s.status === 'critical') ? 'critical' : 'ok'}
          sub={`${(hosts.data?.hosts ?? []).length} host(s) monitored`} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel className="xl:col-span-2" title="Service health" subtitle="Last hour · request = server span; failed if any span of the service in that trace errored"
          actions={<button className="text-xs font-bold text-indosat-magenta flex items-center gap-1 cursor-pointer" onClick={() => navigate('apm')}>All services <ArrowRight className="w-3 h-3" /></button>}>
          {services.error ? <ErrorBox message={services.error} /> : (
            <Table head={['Service', 'Status', 'Req/min', 'Error rate', 'p95', 'Traffic (errors in orange)']} empty={services.data && !svc.length}>
              {svc.map((s: any) => (
                <tr key={s.service} className="hover:bg-surface-hover/50 cursor-pointer" onClick={() => navigate('apm', { service: s.service })}>
                  <td className="font-bold">{s.service}</td>
                  <td><Badge>{s.status}</Badge></td>
                  <td>{fmt.num(s.rpm, 1)}</td>
                  <td>{fmt.pct(s.error_rate, 2)}</td>
                  <td>{fmt.ms(s.p95_ms)}</td>
                  <td><Spark values={s.sparkline.map((p: any) => p.requests)} highlight={s.sparkline.map((p: any) => p.errors)} labels={s.sparkline.map((p: any) => fmt.clock(p.ts))} /></td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>

        <Panel title="Active incidents" actions={<button className="text-xs font-bold text-indosat-magenta flex items-center gap-1 cursor-pointer" onClick={() => navigate('incidents')}>Open queue <ArrowRight className="w-3 h-3" /></button>}>
          {active.length === 0 ? <p className="text-sm text-text-tertiary py-6 text-center">No active incidents.</p> : (
            <ul className="space-y-3">
              {active.slice(0, 6).map((i: any) => (
                <li key={i.id}>
                  <button className="w-full text-left rounded-xl border border-border-subtle p-3 hover:border-indosat-magenta/40 cursor-pointer" onClick={() => navigate('incidents', { id: String(i.id) })}>
                    <div className="flex items-center justify-between gap-2"><span className="font-bold text-sm truncate">#{i.id} {i.title}</span><Badge>{i.severity}</Badge></div>
                    <div className="text-xs text-text-tertiary mt-1">{i.service || 'global'} · {i.alert_count} alert(s) · opened {fmt.ago(i.opened_at)} · <span className="font-bold">{i.status}</span></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel title="Service level objectives" actions={<button className="text-xs font-bold text-indosat-magenta flex items-center gap-1 cursor-pointer" onClick={() => navigate('slos')}>Details <ArrowRight className="w-3 h-3" /></button>}>
          <Table head={['Objective', 'Target', 'Current', 'Budget left', 'Status']} empty={slos.data && !sloList.length}>
            {sloList.map((s: any) => (
              <tr key={s.id}>
                <td className="font-semibold">{s.name}<div className="text-[11px] text-text-tertiary">{s.service}</div></td>
                <td>{fmt.pct(s.target, 2)}</td>
                <td>{fmt.pct(s.current, 2)}</td>
                <td>{s.error_budget_remaining_pct === null ? '—' : s.error_budget_remaining_pct < 0 ? 'Overspent' : fmt.pct(s.error_budget_remaining_pct, 0)}</td>
                <td><Badge>{s.status}</Badge></td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Recent events" subtitle="Alerts, incidents, synthetics, and changes"
          actions={<button className="text-xs font-bold text-indosat-magenta flex items-center gap-1 cursor-pointer" onClick={() => navigate('events')}>Event stream <ArrowRight className="w-3 h-3" /></button>}>
          {(events.data?.events ?? []).length === 0 ? <p className="text-sm text-text-tertiary py-6 text-center">No events in the last 24 hours.</p> : (
            <ul className="divide-y divide-border-subtle">
              {events.data.events.map((e: any) => (
                <li key={e.id} className="py-2 flex items-center gap-3 text-sm">
                  <span className="text-xs text-text-tertiary w-16 flex-shrink-0">{fmt.ago(e.ts)}</span>
                  <Badge tone={toneOf(e.severity)}>{e.type.split('.').pop()}</Badge>
                  <span className="truncate">{e.title}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
