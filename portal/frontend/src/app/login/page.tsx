"use client";

import React, { useState, useEffect } from 'react';
import Sidebar from '../../components/Sidebar';
import StatCard from '../../components/StatCard';
import MetricForecast from '../../components/MetricForecast';
import AnomalyDetector from '../../components/AnomalyDetector';
import LogPatterns from '../../components/LogPatterns';
import TraceShapes from '../../components/TraceShapes';
import DependencyGraph from '../../components/DependencyGraph';
import TelemetryCorrelation from '../../components/TelemetryCorrelation';
import IncidentSummarizer from '../../components/IncidentSummarizer';
import AIOpsChat from '../../components/AIOpsChat';
import Overview from '../../components/pages/Overview';
import Services from '../../components/pages/Services';
import Traces from '../../components/pages/Traces';
import Logs from '../../components/pages/Logs';
import Metrics from '../../components/pages/Metrics';
import Infrastructure from '../../components/pages/Infrastructure';
import Synthetics from '../../components/pages/Synthetics';
import Monitors from '../../components/pages/Monitors';
import Incidents from '../../components/pages/Incidents';
import Events from '../../components/pages/Events';
import Slos from '../../components/pages/Slos';
import Security from '../../components/pages/Security';
import Usage from '../../components/pages/Usage';
import Insights from '../../components/pages/Insights';
import InsightStrip from '../../components/InsightStrip';
import InfoOverlay from '../../components/InfoOverlay';
import { useHealthCheck } from '../../hooks/useHealthCheck';
import { PredictiveSummary } from '../../types/otel';
import { HelpCircle, RefreshCw, Menu, ChevronRight, Activity } from 'lucide-react';

import AuthGate from '../../components/AuthGate';

const apiBase = '/api';

export default function Home() {
  return <AuthGate><Dashboard /></AuthGate>;
}

function Dashboard() {
  const [currentPage, setCurrentPage] = useState<string>('overview');
  const [pageParams, setPageParams] = useState<Record<string, string>>({});
  const navigate = (page: string, params: Record<string, string> = {}) => {
    setCurrentPage(page);
    setPageParams(params);
    setMobileNavOpen(false);
    document.querySelector('main')?.scrollTo({ top: 0 });
  };
  const [infoModuleId, setInfoModuleId] = useState<string | null>(null);
  const [summary, setSummary] = useState<PredictiveSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  
  const health = useHealthCheck(apiBase);

  const fetchSummary = async () => {
    setSummaryLoading(true);
    try {
      const res = await fetch(`${apiBase}/predictive/summary`);
      const data = await res.json();
      setSummary(data);
    } catch (err) {
      console.error("Error loading predictive summary:", err);
    } finally {
      setSummaryLoading(false);
    }
  };

  useEffect(() => {
    if (currentPage === 'predictive') {
      fetchSummary();
    }
  }, [currentPage]);

  const renderActiveTab = () => {
    switch (currentPage) {
      case 'predictive':
        return (
          <div className="space-y-6">
            <InsightStrip navigate={navigate} />
            {/* Summary Cards */}
            <div className="flex items-center justify-between"><div><h2 className="text-base font-extrabold text-text-primary">System at a glance</h2><p className="text-xs text-text-tertiary mt-0.5">Latest capacity and transaction signals</p></div><span className="text-[11px] font-bold text-text-tertiary uppercase tracking-wider">Live metrics</span></div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <StatCard
                label="System Load (1m avg)"
                value={summary?.load?.load1 !== undefined ? summary.load.load1.toFixed(2) : '—'}
                subText={summaryLoading ? "Refreshing..." : "Calculated from node_load1"}
                color={summary?.load?.load1 && summary.load.load1 > 4 ? 'amber' : 'default'}
              />
              <StatCard
                label="Available Memory"
                value={summary?.memory?.used_pct !== undefined ? `${(100 - summary.memory.used_pct).toFixed(1)}%` : '—'}
                subText={summaryLoading ? "Refreshing..." : `${summary?.memory?.used_pct !== undefined ? summary.memory.used_pct.toFixed(1) : '—'}% utilized`}
                color={summary?.memory?.used_pct && summary.memory.used_pct > 85 ? 'red' : 'teal'}
              />
              <StatCard
                label="Inbound Order Volume"
                value={summary?.orders?.last_hour !== undefined ? `${summary.orders.last_hour} /hr` : '—'}
                subText={summary?.orders?.change_pct !== undefined 
                  ? `${summary.orders.change_pct >= 0 ? '+' : ''}${summary.orders.change_pct.toFixed(1)}% compared to prev hour`
                  : "Compared to last hour"
                }
                color={summary?.orders?.change_pct !== undefined && summary.orders.change_pct < -5 ? 'magenta' : 'green'}
              />
            </div>

            {/* Prophet Analytics Rows */}
            <div className="space-y-5 pt-3">
              <div><h2 className="text-base font-extrabold text-text-primary">Capacity forecasts</h2><p className="text-xs text-text-tertiary mt-0.5">Explore projected demand across critical resources</p></div>
              <MetricForecast
                type="memory"
                title="Memory Availability Forecast"
                apiBase={apiBase}
                color="#24BCAD" // Indosat Teal
                yAxisLabel="Free Memory (GB)"
                placeholderText="Click 'Run forecast' to generate 24-hour memory depletion prediction"
                onShowInfo={setInfoModuleId}
              />
              <MetricForecast
                type="cpu"
                title="CPU Utilization Forecast"
                apiBase={apiBase}
                color="#FFCA09" // Indosat Yellow
                yAxisLabel="CPU Utilization (%)"
                placeholderText="Click 'Run forecast' to calculate CPU saturation baseline & forecast"
                onShowInfo={setInfoModuleId}
              />
              <MetricForecast
                type="traffic"
                title="Order Traffic Forecast"
                apiBase={apiBase}
                color="#EB008C" // Indosat Magenta
                yAxisLabel="Inbound Transactions (Orders / 5m)"
                placeholderText="Click 'Run forecast' to predict transactional volume limits"
                onShowInfo={setInfoModuleId}
              />
            </div>
          </div>
        );

      case 'detective':
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6">
              <AnomalyDetector 
                apiBase={apiBase} 
                onShowInfo={setInfoModuleId} 
              />
              <LogPatterns 
                apiBase={apiBase} 
                onShowInfo={setInfoModuleId} 
              />
              <TraceShapes 
                apiBase={apiBase} 
                onShowInfo={setInfoModuleId} 
              />
            </div>
          </div>
        );

      case 'diagnostic':
        return (
          <div className="space-y-6">
            <InsightStrip navigate={navigate} />
            {/* Dependency Graph Component */}
            <DependencyGraph 
              apiBase={apiBase} 
              onShowInfo={setInfoModuleId} 
            />

            {/* Cross-Telemetry and Summarization */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <TelemetryCorrelation 
                apiBase={apiBase} 
                onShowInfo={setInfoModuleId} 
              />
              <IncidentSummarizer 
                apiBase={apiBase} 
                onShowInfo={setInfoModuleId} 
              />
            </div>
          </div>
        );

      case 'chatbot':
        return (
          <div className="space-y-6">
            <div className="glass-panel p-6 bg-surface-card select-none">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-extrabold text-text-primary">Natural Language ClickHouse Terminal</h2>
                  <span className="bg-status-ok-bg text-indosat-teal px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                    Powered by Gemini 2.5 Flash
                  </span>
                </div>
                <button
                  onClick={() => setInfoModuleId('chatbot')}
                  className="w-6 h-6 rounded-full border border-border-medium bg-surface-card hover:bg-indosat-teal hover:border-indosat-teal hover:text-white flex items-center justify-center cursor-pointer transition-all"
                  title="How this works"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-xs font-semibold text-text-secondary mb-6 leading-relaxed">
                Translate natural language statements into high-efficiency ClickHouse SQL commands. Query spans, system resources, and metrics directly without writing raw database queries.
              </p>
              
              <AIOpsChat key={pageParams.q ?? ''} apiBase={apiBase} initialQuestion={pageParams.q} />
            </div>
          </div>
        );

      case 'insights': return <Insights key={JSON.stringify(pageParams)} navigate={navigate} params={pageParams} />;
      case 'overview': return <Overview navigate={navigate} />;
      case 'apm': return <Services key={pageParams.service ?? ''} navigate={navigate} params={pageParams} />;
      case 'traces': return <Traces key={JSON.stringify(pageParams)} navigate={navigate} params={pageParams} />;
      case 'logs': return <Logs key={JSON.stringify(pageParams)} navigate={navigate} params={pageParams} />;
      case 'metrics': return <Metrics />;
      case 'infra': return <Infrastructure />;
      case 'synthetics': return <Synthetics />;
      case 'monitors': return <Monitors />;
      case 'incidents': return <Incidents key={pageParams.id ?? ''} navigate={navigate} params={pageParams} />;
      case 'events': return <Events navigate={navigate} />;
      case 'slos': return <Slos />;
      case 'security': return <Security />;
      case 'usage': return <Usage />;

      default:
        return (
          <div className="flex items-center justify-center py-20 text-text-tertiary">
            Tab not implemented.
          </div>
        );
    }
  };

  const getPageHeaderTitle = () => {
    switch (currentPage) {
      case 'overview': return 'Command Center';
      case 'apm': return pageParams.service ? `Service · ${pageParams.service}` : 'Services (APM)';
      case 'traces': return pageParams.trace ? 'Trace Detail' : 'Trace Explorer';
      case 'logs': return 'Log Explorer';
      case 'metrics': return 'Metrics Explorer';
      case 'infra': return 'Infrastructure';
      case 'synthetics': return 'Synthetic Monitoring';
      case 'monitors': return 'Monitors';
      case 'events': return 'Event Stream';
      case 'slos': return 'Service Level Objectives';
      case 'security': return 'Security & Compliance';
      case 'usage': return 'Data Usage & Retention';
      case 'insights': return 'AI Insights';
      case 'predictive': return 'Capacity Forecasts';
      case 'detective': return 'Anomaly Explorer';
      case 'diagnostic': return 'Root Cause Analysis';
      case 'chatbot': return 'Tando Assistant';
      case 'incidents': return pageParams.id ? `Incident #${pageParams.id}` : 'Incidents';
      default: return 'Tando Dashboard';
    }
  };

  const pageDescriptions: Record<string, string> = {
    insights: 'Anomalies detected automatically across every service, log stream and host — correlated into stories with a probable origin, impact and AI analysis.',
    predictive: 'Forward-looking capacity forecasts (Prophet) for memory, CPU and transaction volume, refreshed on open.',
    detective: 'Deep-dive ML detectors: multivariate metric anomalies, log pattern clustering, and trace shape deviations.',
    diagnostic: 'Service dependency map, cross-telemetry correlation and an AI incident summary to pinpoint the origin.',
    chatbot: 'Ask questions about your telemetry in natural language; answers are computed live from ClickHouse.',
    incidents: 'Converged alerts and declared incidents, from first signal to resolution.',
    overview: 'Service health, active incidents, objectives, and recent changes at a glance.',
    apm: 'Request rate, errors, and latency for every instrumented service.',
    traces: 'Follow a request across services and see where time and errors go.',
    logs: 'Search every log line, with sensitive values masked.',
    metrics: 'Browse and chart any metric received from your systems.',
    infra: 'Host CPU, memory, disk, and network from node-exporter.',
    synthetics: 'Probe your endpoints on a schedule and track uptime.',
    monitors: 'Define the conditions that should raise an incident.',
    events: 'Alerts, incident changes, synthetic results, and deployments in one stream.',
    slos: 'Reliability targets with error budgets and burn rates.',
    security: 'Sensitive data findings and an audit trail of portal changes.',
    usage: 'What telemetry is stored, how fast it grows, and how long it is kept.',
  };

  return (
    <div className="flex min-h-0 h-[calc(100dvh-51px)] bg-bg-main font-sans antialiased overflow-hidden">
      {mobileNavOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-slate-950/45 lg:hidden" onClick={() => setMobileNavOpen(false)} />}
      {/* Dynamic Navigation Sidebar */}
      <Sidebar
        currentPage={currentPage} 
        onPageChange={(page) => navigate(page)}
        health={health} 
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />

      {/* Main Panel Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top Navbar */}
        <header className="h-[68px] border-b border-border-subtle bg-surface-card/95 px-5 md:px-8 flex items-center justify-between flex-shrink-0 select-none">
          <div className="flex items-center gap-3 min-w-0">
            <button className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-surface-hover" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu className="w-5 h-5" /></button>
            <span className="text-xs font-bold text-text-tertiary hidden sm:inline">Workspace</span>
            <ChevronRight className="w-3.5 h-3.5 text-text-tertiary hidden sm:inline" />
            <span className="text-sm font-bold text-text-primary truncate">{getPageHeaderTitle()}</span>
          </div>

          <div className="flex items-center gap-4">
            {currentPage === 'predictive' && (
              <button
                onClick={fetchSummary}
                disabled={summaryLoading}
                className="p-2 rounded-lg bg-surface-hover hover:bg-border-subtle text-text-secondary hover:text-text-primary transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer text-xs font-bold"
                title="Refresh stats"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
                <span>Refresh stats</span>
              </button>
            )}
            <img className="hidden xl:block w-[126px] h-auto" src="/indosat-business.png" alt="Indosat Business" width="2306" height="805" />
          </div>
        </header>

        {/* Tab Canvas (Scrollable) */}
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-[1500px] w-full mx-auto px-5 py-7 md:px-8 md:py-9 xl:px-12">
            <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-indosat-magenta"><Activity className="w-3.5 h-3.5" /> Operations intelligence</div>
                <h1 className="text-2xl md:text-[32px] leading-tight font-extrabold tracking-tight text-text-primary">{getPageHeaderTitle()}</h1>
                <p className="mt-2 text-sm text-text-secondary">{pageDescriptions[currentPage]}</p>
              </div>
              <div className="flex items-center gap-2 self-start rounded-full border border-border-medium bg-white px-3 py-1.5 text-xs font-bold text-text-secondary"><span className={`w-2 h-2 rounded-full ${health === 'ok' ? 'bg-status-ok' : health === 'checking' ? 'bg-status-warning' : 'bg-status-error'}`} /> {health === 'ok' ? 'Systems connected' : health === 'checking' ? 'Checking connection' : 'Connection issue'}</div>
            </div>
            {renderActiveTab()}
          </div>
        </main>
      </div>

      {/* Shared Info Educational Overlay Modal */}
      <InfoOverlay 
        moduleId={infoModuleId} 
        onClose={() => setInfoModuleId(null)} 
      />
    </div>
  );
}
