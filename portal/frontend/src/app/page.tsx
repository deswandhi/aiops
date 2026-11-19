import type { Metadata } from 'next';
import {
  Activity, ArrowRight, BellRing, BookOpen, Boxes, BrainCircuit, Building2, CheckCircle2, Cpu, Database,
  GraduationCap, Headphones, Landmark, LifeBuoy, LineChart, Network, Radio, ScrollText, Search, Server,
  ShieldCheck, ShoppingCart, Sparkles, Target, TrendingUp, Waypoints, Workflow, Wrench,
} from 'lucide-react';
import SiteHeader from '../components/landing/SiteHeader';

export const metadata: Metadata = {
  title: 'Sahabat Ops | AIOps & Observability by Indosat Business',
  description: 'Sahabat Ops unifies traces, logs, metrics and infrastructure signals, then applies AI to predict capacity, detect anomalies and find root cause faster.',
};

const pillars = [
  {
    icon: Activity, name: 'Observe', tagline: 'Every signal in one place',
    text: 'Follow a request across services, search logs and explore metrics without switching tools.',
    items: ['Service catalogue (APM)', 'Trace explorer with waterfall', 'Log and metrics explorers', 'Host infrastructure and synthetic checks'],
  },
  {
    icon: BrainCircuit, name: 'AI Insights', tagline: 'Know before it breaks',
    text: 'Machine learning models watch your telemetry and explain what changed and why.',
    items: ['Capacity forecasting', 'Multivariate anomaly detection', 'Causal dependency graph', 'Ask questions in plain language'],
  },
  {
    icon: BellRing, name: 'Respond', tagline: 'From alert to resolution',
    text: 'Group related alerts into one incident, track it on a timeline and notify the right team.',
    items: ['Monitors evaluated every minute', 'Alert convergence into incidents', 'Root cause analysis per incident', 'SLOs with error budgets'],
  },
  {
    icon: ShieldCheck, name: 'Govern', tagline: 'Secure by default',
    text: 'Keep sensitive data out of your telemetry and control who can see and change what.',
    items: ['Sensitive data scanning and masking', 'Admin and viewer roles', 'Full audit trail', 'Data volume and retention view'],
  },
];

const modules = [
  { icon: Boxes, label: 'APM' }, { icon: Waypoints, label: 'Traces' }, { icon: ScrollText, label: 'Logs' },
  { icon: LineChart, label: 'Metrics' }, { icon: Server, label: 'Infrastructure' }, { icon: Network, label: 'Synthetics' },
  { icon: TrendingUp, label: 'Predictive' }, { icon: Search, label: 'Detective' }, { icon: Sparkles, label: 'AIOps Chat' },
  { icon: Target, label: 'SLOs' }, { icon: Radio, label: 'Events' }, { icon: Database, label: 'Data Usage' },
];

const steps = [
  { icon: Cpu, title: 'Collect', text: 'Services send traces, logs and metrics through OpenTelemetry. No vendor lock-in.' },
  { icon: Workflow, title: 'Correlate', text: 'Signals are linked by service, trace and time so every view tells the same story.' },
  { icon: TrendingUp, title: 'Predict', text: 'Forecasts and anomaly models flag risk before your customers notice.' },
  { icon: CheckCircle2, title: 'Resolve', text: 'Incidents arrive with context, likely root cause and a clear timeline.' },
];

const solutions = [
  { icon: Radio, title: 'Telco & network operations', text: 'Watch service health across regions and spot capacity pressure before peak hours.' },
  { icon: ShoppingCart, title: 'Digital commerce', text: 'Trace every checkout from order to payment and catch slowdowns as they start.' },
  { icon: Landmark, title: 'Financial services', text: 'Meet strict SLOs with error budgets, audit trails and masking of sensitive fields.' },
  { icon: Building2, title: 'Enterprise IT', text: 'Give operations, development and management one shared view of every service.' },
];

const services = [
  { icon: Wrench, title: 'Onboarding & instrumentation', text: 'Our engineers connect your applications and infrastructure, and set up OpenTelemetry for you.' },
  { icon: Target, title: 'SLO & dashboard design', text: 'We work with your team to define the objectives, monitors and views that matter to your business.' },
  { icon: Headphones, title: 'Managed operations', text: 'Let Indosat Business monitor your services and escalate incidents with full context.' },
  { icon: GraduationCap, title: 'Training & enablement', text: 'Hands-on sessions so your team can investigate, tune alerts and use AI insights with confidence.' },
];

const resources = [
  { icon: BookOpen, title: 'Platform documentation', text: 'Architecture, topology, design and operating guidance.', href: '/docs/', cta: 'Read the docs' },
  { icon: LifeBuoy, title: 'Customer portal', text: 'Sign in to your workspace to see live telemetry and incidents.', href: '/login', cta: 'Go to portal' },
  { icon: Headphones, title: 'Talk to an expert', text: 'Plan a walkthrough of Sahabat Ops with your own use cases.', href: '#contact', cta: 'Contact us' },
];

const bars = [38, 52, 44, 61, 48, 70, 56, 66, 82, 64, 58, 74];

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) {
  return (
    <div className="site-section-heading">
      <p className="site-eyebrow"><span />{eyebrow}</p>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="site">
      <SiteHeader />

      <main>
        {/* Hero */}
        <section id="home" className="site-hero">
          <div className="site-container site-hero-grid">
            <div className="site-hero-copy">
              <p className="site-badge"><Sparkles size={14} aria-hidden="true" /> AIOps & Observability Platform</p>
              <h1>See every signal.<br /><mark>Fix issues first.</mark></h1>
              <p className="site-lead">
                Sahabat Ops brings traces, logs, metrics and infrastructure together in one workspace,
                then uses AI to forecast capacity, detect anomalies and point to the root cause.
              </p>
              <div className="site-hero-actions">
                <a href="/login" className="site-btn site-btn-dark site-btn-lg">Sign in to portal <ArrowRight size={18} aria-hidden="true" /></a>
                <a href="#product" className="site-btn site-btn-outline site-btn-lg">Explore the platform</a>
              </div>
              <ul className="site-hero-points">
                <li><CheckCircle2 size={16} aria-hidden="true" /> Built on OpenTelemetry</li>
                <li><CheckCircle2 size={16} aria-hidden="true" /> AI-assisted root cause</li>
                <li><CheckCircle2 size={16} aria-hidden="true" /> Role-based access</li>
              </ul>
            </div>

            {/* Illustrative product preview */}
            <div className="site-preview" aria-label="Illustration of the Sahabat Ops command center" role="img">
              <div className="site-preview-bar"><i /><i /><i /><span>Command Center</span></div>
              <div className="site-preview-body">
                <div className="site-preview-stats">
                  <div><small>Services healthy</small><strong>Online</strong><em className="ok">● All clear</em></div>
                  <div><small>Anomalies</small><strong>Detected</strong><em className="warn">● Under review</em></div>
                  <div><small>SLO budget</small><strong>On track</strong><em className="ok">● Within target</em></div>
                </div>
                <div className="site-preview-chart">
                  <div className="site-preview-chart-head"><span>Request rate · forecast</span><span className="site-preview-pill">AI</span></div>
                  <div className="site-preview-bars">
                    {bars.map((h, i) => <span key={i} style={{ height: `${h}%` }} className={i >= 9 ? 'is-forecast' : ''} />)}
                  </div>
                </div>
                <div className="site-preview-insight">
                  <Sparkles size={16} aria-hidden="true" />
                  <p><strong>Likely root cause</strong> Latency in payment-service follows a spike in database wait time.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Technology strip */}
        <section className="site-strip" aria-label="Open standards">
          <div className="site-container">
            <p>Built on open standards you already trust</p>
            <ul><li>OpenTelemetry</li><li>ClickHouse</li><li>Prometheus</li><li>Grafana</li><li>Tempo</li><li>Loki</li></ul>
          </div>
        </section>

        {/* Product */}
        <section id="product" className="site-section">
          <div className="site-container">
            <SectionHeading eyebrow="PRODUCT" title="One platform for the full operations lifecycle"
              text="Four connected capabilities that take your team from raw telemetry to a resolved incident." />
            <div className="site-pillars">
              {pillars.map(({ icon: Icon, name, tagline, text, items }) => (
                <article key={name} className="site-card site-pillar">
                  <div className="site-icon"><Icon size={22} aria-hidden="true" /></div>
                  <p className="site-pillar-tag">{tagline}</p>
                  <h3>{name}</h3>
                  <p>{text}</p>
                  <ul>{items.map(item => <li key={item}><CheckCircle2 size={15} aria-hidden="true" />{item}</li>)}</ul>
                </article>
              ))}
            </div>

            <div className="site-modules">
              <p>Modules included in every workspace</p>
              <ul>{modules.map(({ icon: Icon, label }) => <li key={label}><Icon size={16} aria-hidden="true" />{label}</li>)}</ul>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="site-section site-section-dark">
          <div className="site-container">
            <SectionHeading eyebrow="HOW IT WORKS" title="From signal to solution in four steps"
              text="Sahabat Ops follows the way your engineers already think about a problem." />
            <ol className="site-steps">
              {steps.map(({ icon: Icon, title, text }, i) => (
                <li key={title}>
                  <span className="site-step-num">0{i + 1}</span>
                  <Icon size={26} aria-hidden="true" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Solutions */}
        <section id="solutions" className="site-section">
          <div className="site-container">
            <SectionHeading eyebrow="SOLUTIONS" title="Made for teams that cannot afford downtime"
              text="Whatever your industry, Sahabat Ops helps you protect the services your customers rely on." />
            <div className="site-grid-4">
              {solutions.map(({ icon: Icon, title, text }) => (
                <article key={title} className="site-card">
                  <div className="site-icon site-icon-soft"><Icon size={22} aria-hidden="true" /></div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" className="site-section site-section-tint">
          <div className="site-container site-services">
            <div>
              <SectionHeading eyebrow="SERVICES" title="Expert help from Indosat Business"
                text="Get value from day one. Our team can set up, tune and run the platform alongside you." />
              <a href="#contact" className="site-btn site-btn-dark site-btn-lg">Talk to our team <ArrowRight size={18} aria-hidden="true" /></a>
            </div>
            <div className="site-services-list">
              {services.map(({ icon: Icon, title, text }) => (
                <article key={title} className="site-service">
                  <div className="site-icon"><Icon size={20} aria-hidden="true" /></div>
                  <div><h3>{title}</h3><p>{text}</p></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Resources */}
        <section id="resources" className="site-section">
          <div className="site-container">
            <SectionHeading eyebrow="RESOURCES" title="Everything you need to get started"
              text="Documentation, your workspace, and people who can help." />
            <div className="site-grid-3">
              {resources.map(({ icon: Icon, title, text, href, cta }) => (
                <a key={title} href={href} className="site-card site-resource">
                  <div className="site-icon site-icon-soft"><Icon size={22} aria-hidden="true" /></div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                  <span>{cta} <ArrowRight size={16} aria-hidden="true" /></span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Contact / CTA */}
        <section id="contact" className="site-section">
          <div className="site-container">
            <div className="site-cta">
              <div>
                <p className="site-eyebrow"><span />GET STARTED</p>
                <h2>Ready to see Sahabat Ops in action?</h2>
                <p>Contact your Indosat Business account manager to arrange a demo, or sign in if your team already has a workspace.</p>
              </div>
              <div className="site-cta-actions">
                <a href="/login" className="site-btn site-btn-dark site-btn-lg">Sign in to portal <ArrowRight size={18} aria-hidden="true" /></a>
                <a href="/docs/" className="site-btn site-btn-outline site-btn-lg">Read the documentation</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-container site-footer-grid">
          <div>
            <img src="/indosat-business.png" alt="Indosat Business" width="2306" height="805" className="site-footer-logo" />
            <p>Sahabat Ops is the AIOps and observability platform from Indosat Business.</p>
          </div>
          <div>
            <h4>Product</h4>
            <a href="#product">Platform</a><a href="#how-it-works">How it works</a><a href="#solutions">Solutions</a>
          </div>
          <div>
            <h4>Company</h4>
            <a href="#services">Services</a><a href="#contact">Contact</a>
          </div>
          <div>
            <h4>Resources</h4>
            <a href="/docs/">Documentation</a><a href="/login">Customer portal</a>
          </div>
        </div>
        <div className="site-container site-footer-bottom">
          <span>© {new Date().getFullYear()} Indosat Business. All rights reserved.</span>
          <span>Authorized personnel only for portal access.</span>
        </div>
      </footer>
    </div>
  );
}
