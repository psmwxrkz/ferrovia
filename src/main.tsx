// Global polyfill for Uint8Array.prototype.toHex (needed for PDF.js on browsers without ES2024 toHex)
if (typeof Uint8Array !== 'undefined' && !(Uint8Array.prototype as any).toHex) {
  Object.defineProperty(Uint8Array.prototype, 'toHex', {
    value: function toHex() {
      let hex = '';
      for (let i = 0; i < this.length; i++) {
        hex += this[i].toString(16).padStart(2, '0');
      }
      return hex;
    },
    writable: true,
    configurable: true,
  });
}

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App.tsx';
import './index.css';

function SafeVercelAnalytics() {
  const [canMount, setCanMount] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    const host = window.location.hostname;
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.run.app')
    ) {
      return;
    }

    let cancelled = false;
    fetch('/_vercel/insights/script.js', { method: 'HEAD' })
      .then((res) => {
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!cancelled && res.ok && contentType.includes('javascript')) {
          setCanMount(true);
        }
      })
      .catch(() => {
        // Not hosted on Vercel with Web Analytics enabled; skip silently.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return canMount ? <Analytics /> : null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <SafeVercelAnalytics />
  </StrictMode>,
);
