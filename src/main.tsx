import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './shared/styles/tokens.css';
import './shared/styles/global.css';
import { App } from './App';

registerSW({
  immediate: true,
  onOfflineReady() {
    // App assets are precached and ready for offline usage.
  },
});

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
