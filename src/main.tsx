import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { initInstallPrompt } from './lib/install';
import { registerServiceWorker } from './lib/pwa';
import { applyResetParam } from './store/store';
import './styles/khung.css';
import './styles/goi-thong-bao.css';

applyResetParam();
registerServiceWorker();
initInstallPrompt();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
