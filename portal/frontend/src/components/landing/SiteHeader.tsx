"use client";

import { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';

export const navLinks = [
  { href: '#home', label: 'Home' },
  { href: '#product', label: 'Product' },
  { href: '#solutions', label: 'Solutions' },
  { href: '#services', label: 'Services' },
  { href: '#resources', label: 'Resources' },
  { href: '#contact', label: 'Contact' },
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`site-header${scrolled || open ? ' is-scrolled' : ''}`}>
      <div className="site-container site-header-inner">
        <a href="#home" className="site-logo" aria-label="Sahabat Ops home">
          <img src="/indosat-logogram.png" alt="" width="40" height="40" />
          <span><strong>Sahabat Ops</strong><small>by Indosat Business</small></span>
        </a>

        <nav className="site-nav" aria-label="Main">
          {navLinks.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
        </nav>

        <div className="site-actions">
          <a href="/login" className="site-btn site-btn-ghost">Sign in</a>
          <a href="#contact" className="site-btn site-btn-primary">Request a demo <ArrowRight size={16} aria-hidden="true" /></a>
          <button type="button" className="site-menu-toggle" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-nav" className="site-mobile-nav" aria-label="Mobile">
          {navLinks.map(link => <a key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}</a>)}
          <a href="/login" className="site-btn site-btn-primary">Sign in to portal <ArrowRight size={16} aria-hidden="true" /></a>
        </nav>
      )}
    </header>
  );
}
