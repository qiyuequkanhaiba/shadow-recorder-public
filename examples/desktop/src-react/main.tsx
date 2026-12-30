import React from 'react';
import { createRoot } from 'react-dom/client';

import { RecorderRootErrorBoundary } from './components/RecorderRootErrorBoundary';
import { createFallbackRecorderBridge } from './dev/fallback-bridge';
import { RecorderPage } from './pages/RecorderPage';
import './styles.css';
import './ui/tokens.css';
import { initTheme } from './lib/theme';

window.addEventListener('dragover', (event) => {
  event.preventDefault();
});
window.addEventListener('drop', (event) => {
  event.preventDefault();
});

initTheme();

function ensureRecorderBridge(): void {
  const bridge = window.reqcaseShadowRecorder as Window['reqcaseShadowRecorder'] | undefined;
  if (bridge) {
    return;
  }
  console.error(
    '[shadow-recorder] window.reqcaseShadowRecorder is missing; using fallback bridge to avoid renderer crash.',
  );
  window.reqcaseShadowRecorder = createFallbackRecorderBridge();
}

ensureRecorderBridge();

window.addEventListener('error', (event) => {
  const message = event.error instanceof Error
    ? event.error.stack ?? event.error.message
    : String(event.message ?? 'unknown renderer error');
  console.error('[shadow-recorder][renderer] window error', message);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error
    ? event.reason.stack ?? event.reason.message
    : String(event.reason ?? 'unknown promise rejection');
  console.error('[shadow-recorder][renderer] unhandled rejection', reason);
});

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

createRoot(root).render(
  <React.StrictMode>
    <RecorderRootErrorBoundary>
      <RecorderPage />
    </RecorderRootErrorBoundary>
  </React.StrictMode>,
);
