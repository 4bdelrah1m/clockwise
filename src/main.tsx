import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import './styles/globals.css';

// Avoid a flash of the wrong theme before React mounts.
try {
  const raw = localStorage.getItem('clockwise-ui');
  if (raw) {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'state' in parsed &&
      typeof (parsed as { state?: { theme?: unknown } }).state?.theme === 'string'
    ) {
      const theme = (parsed as { state: { theme: string } }).state.theme;
      const resolved =
        theme === 'system'
          ? window.matchMedia('(prefers-color-scheme: light)').matches
            ? 'light'
            : 'dark'
          : theme;
      document.documentElement.dataset.theme = resolved === 'light' ? 'light' : 'dark';
    }
  }
} catch {
  // Ignore malformed storage — the provider will apply defaults.
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
