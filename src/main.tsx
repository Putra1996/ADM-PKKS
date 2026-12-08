import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/app.css';
import { App } from './App';
import { StoreProvider } from './state/store';
import { ToastProvider } from './components/ui/Toast';
import { registerServiceWorker } from './lib/sw';

const container = document.getElementById('root');
if (container) {
  const boot = document.getElementById('boot');
  if (boot) boot.remove();
  createRoot(container).render(
    <StrictMode>
      <StoreProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </StoreProvider>
    </StrictMode>,
  );
}

// Offline-first: cache the shell so the archive opens instantly on repeat visits.
registerServiceWorker();
