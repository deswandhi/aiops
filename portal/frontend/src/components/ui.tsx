'use client';

import React, { ReactNode } from 'react';
import { Line, Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, TimeScale, Filler,
  ChartOptions,
} from 'chart.js';
import 'chartjs-adapter-luxon';
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, OctagonAlert, XCircle } from 'lucide-react';
import { toDate } from '../lib/api';

ChartJS.register(LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, TimeScale, Filler);

/** Categorical series colours, validated for colour-vision deficiency (blue, orange, aqua). */
export const SERIES = ['#2a78d6', '#eb6834', '#1baf7a'];

export function Panel({ title, subtitle, actions, children, className = '', bodyClass = 'p-5' }: {
  title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string;
}) {
  return (
    <section className={`glass-panel ${className}`}>
      {(title || actions) && (
        <div className="px-5 py-4 border-b border-border-subtle flex flex-wrap items-center justify-between gap-3 bg-surface-hover/20">
          <div className="min-w-0">
            {title && <h2 className="font-bold text-sm text-text-primary">{title}</h2>}
            {subtitle && <p className="text-[11px] font-semibold text-text-tertiary">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

type Tone = 'ok' | 'warning' | 'critical' | 'neutral' | 'info';
const TONE: Record<Tone, string> = {
  ok: 'bg-status-ok-bg text-[#127a70]',
  warning: 'bg-status-warning-bg text-[#7a5c00]',
  critical: 'bg-status-error-bg text-[#b0006a]',
  neutral: 'bg-surface-hover text-text-secondary',
  info: 'bg-[#2a78d6]/10 text-[#1f5ea8]',
};
const TONE_ICON: Record<Tone, typeof CheckCircle2> = {
  ok: CheckCircle2, warning: AlertTriangle, critical: OctagonAlert, neutral: CircleDashed, info: CircleDashed,
};

export function toneOf(state: string | null | undefined): Tone {
  switch ((state || '').toLowerCase()) {
    case 'ok': case 'healthy': case 'resolved': case 'pass': case 'up': return 'ok';
    case 'warning': case 'at_risk': case 'acknowledged': case 'medium': case 'no_data': return 'warning';
    case 'critical': case 'alert': case 'breached': case 'open': case 'error': case 'high': case 'down': case 'fail': return 'critical';
    case 'info': case 'low': return 'info';
    default: return 'neutral';
  }
}

/** Status pill: icon + text, never colour alone. */
export function Badge({ children, tone, icon = true }: { children: ReactNode; tone?: Tone; icon?: boolean }) {
  const t = tone ?? toneOf(String(children));
  const Icon = TONE_ICON[t];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider whitespace-nowrap ${TONE[t]}`}>
      {icon && <Icon className="w-3 h-3" aria-hidden="true" />}
      {String(children).replace(/_/g, ' ')}
    </span>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) {
  const color = tone === 'critical' ? 'text-indosat-magenta' : tone === 'warning' ? 'text-status-warning' : tone === 'ok' ? 'text-indosat-teal' : 'text-text-primary';
  return (
    <div className="glass-panel p-5 flex flex-col justify-between min-h-[118px]">
      <div className="text-[11px] font-extrabold text-text-secondary tracking-wider uppercase">{label}</div>
      <div className={`text-3xl font-extrabold tracking-tight leading-none mt-3 ${color}`}>{value}</div>
      {sub && <div className="text-xs font-semibold text-text-tertiary mt-2">{sub}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div role="status" className="flex items-center gap-2 py-10 justify-center text-sm text-text-tertiary"><Loader2 className="w-4 h-4 animate-spin" /> {label}</div>;
}

export function ErrorBox({ message }: { message: string }) {
  return <div role="alert" className="flex items-start gap-2 rounded-xl bg-status-error-bg text-[#b0006a] px-4 py-3 text-sm font-semibold"><XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> {message}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-sm text-text-tertiary">{children}</div>;
}

export function Select({ value, onChange, options, label }: {
  value: string; onChange: (v: string) => void; options: [string, string][]; label: string;
}) {
  return (
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
      className="text-xs px-2.5 py-1.5 border border-border-medium rounded-md font-semibold bg-bg-main text-text-secondary outline-none focus:border-indosat-teal">
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export const RANGES: [string, string][] = [['15', 'Last 15 min'], ['60', 'Last 1 hour'], ['360', 'Last 6 hours'], ['1440', 'Last 24 hours'], ['4320', 'Last 3 days']];

export function Button({ children, onClick, disabled, variant = 'secondary', type = 'button', title }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: 'primary' | 'secondary' | 'danger'; type?: 'button' | 'submit'; title?: string;
}) {
  const styles = {
    primary: 'bg-indosat-magenta text-white hover:bg-[#c90078]',
    secondary: 'bg-surface-hover text-text-secondary hover:bg-border-subtle hover:text-text-primary',
    danger: 'bg-status-error-bg text-[#b0006a] hover:bg-indosat-magenta hover:text-white',
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled} title={title}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-50 cursor-pointer ${styles}`}>
      {children}
    </button>
  );
}

export const inputClass = 'w-full text-sm px-3 py-2 border border-border-medium rounded-lg bg-white text-text-primary outline-none focus:border-indosat-teal';

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-extrabold uppercase tracking-wider text-text-secondary mb-1">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-text-tertiary mt-1">{hint}</span>}
    </label>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-text-tertiary border-b border-border-subtle">
            {head.map((h, i) => <th key={i} className="px-3 py-2 font-extrabold whitespace-nowrap">{h}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-border-subtle [&>tr:last-child]:border-0 [&_td]:px-3 [&_td]:py-2.5">
          {children}
        </tbody>
      </table>
      {empty && <Empty>No data in this time range.</Empty>}
    </div>
  );
}

/** Tiny bar sparkline; each bar has a native hover title. */
export function Spark({ values, labels, color = SERIES[0], height = 28, highlight }: {
  values: number[]; labels?: string[]; color?: string; height?: number; highlight?: number[];
}) {
  if (!values.length) return <span className="text-xs text-text-tertiary">—</span>;
  const max = Math.max(...values, 1);
  const w = 4, gap = 2;
  return (
    <svg width={values.length * (w + gap)} height={height} role="img" aria-label="trend">
      {values.map((v, i) => {
        const h = Math.max(2, (v / max) * height);
        const bad = highlight && highlight[i] > 0;
        return <rect key={i} x={i * (w + gap)} y={height - h} width={w} height={h} rx={1.5}
          fill={bad ? '#eb6834' : color}><title>{`${labels?.[i] ?? ''} ${v}${bad ? ` (${highlight![i]} errors)` : ''}`}</title></rect>;
      })}
    </svg>
  );
}

export interface Series { label: string; points: { ts: string; value: number | null }[]; color?: string }

const axisCommon = {
  grid: { color: 'rgba(0,0,0,0.05)' },
  border: { display: false },
  ticks: { color: '#8991a0', font: { size: 11 } },
};

/** Time-series line chart with a crosshair-style index tooltip. One y-axis only. */
export function TimeChart({ series, height = 220, yLabel, format, area = false, min }: {
  series: Series[]; height?: number; yLabel?: string; format?: (v: number) => string; area?: boolean; min?: number;
}) {
  if (!series.length || series.every(s => !s.points.length)) return <Empty>No data in this time range.</Empty>;
  const options: ChartOptions<'line'> = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: series.length > 1, position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, color: '#596174', font: { size: 11, weight: 'bold' } } },
      tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${format ? format(c.parsed.y ?? 0) : c.formattedValue}` } },
    },
    scales: {
      x: { type: 'time', ...axisCommon, grid: { display: false }, ticks: { ...axisCommon.ticks, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } },
      y: { ...axisCommon, min, title: yLabel ? { display: true, text: yLabel, color: '#8991a0', font: { size: 11 } } : undefined,
        ticks: { ...axisCommon.ticks, callback: v => (format ? format(Number(v)) : String(v)) } },
    },
  };
  const data = {
    datasets: series.map((s, i) => {
      const color = s.color ?? SERIES[i % SERIES.length];
      return {
        label: s.label, data: s.points.map(p => ({ x: toDate(p.ts).getTime(), y: p.value })),
        borderColor: color, backgroundColor: area ? `${color}1f` : color, fill: area,
        borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.25, spanGaps: true,
      };
    }),
  };
  return <div style={{ height }}><Line options={options} data={data} /></div>;
}

/** Stacked time histogram (e.g. log volume by severity). */
export function TimeBars({ series, height = 140 }: { series: Series[]; height?: number }) {
  if (!series.length || series.every(s => !s.points.length)) return <Empty>No data in this time range.</Empty>;
  const options: ChartOptions<'bar'> = {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { display: series.length > 1, position: 'top', align: 'end', labels: { boxWidth: 10, boxHeight: 10, color: '#596174', font: { size: 11, weight: 'bold' } } } },
    scales: { x: { type: 'time', stacked: true, ...axisCommon, grid: { display: false }, ticks: { ...axisCommon.ticks, maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } }, y: { stacked: true, ...axisCommon } },
  };
  const data = {
    datasets: series.map((s, i) => ({
      label: s.label, data: s.points.map(p => ({ x: toDate(p.ts).getTime(), y: p.value })),
      backgroundColor: s.color ?? SERIES[i % SERIES.length], borderRadius: 2, borderSkipped: 'start' as const,
      borderColor: '#ffffff', borderWidth: { top: 2 }, barPercentage: 0.9, categoryPercentage: 1,
    })),
  };
  return <div style={{ height }}><Bar options={options} data={data as any} /></div>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/40 flex items-start justify-center p-4 overflow-y-auto" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
        className={`glass-panel w-full ${wide ? 'max-w-5xl' : 'max-w-xl'} my-10 shadow-2xl`}>
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between">
          <h2 className="font-extrabold text-base">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded-md hover:bg-surface-hover cursor-pointer"><XCircle className="w-5 h-5 text-text-tertiary" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
