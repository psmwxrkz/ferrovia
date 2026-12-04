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

import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Analytics />
  </StrictMode>,
);
