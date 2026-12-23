import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { analyticsBeforeSend } from './lib/analytics';
import { initInstallPrompt } from './lib/install';
import { preventIosInputZoom } from './lib/iosInputZoom';
import { registerServiceWorker } from './lib/pwa';
import { ganAnMung } from './ui/anMung';
import { ganHieuUng } from './ui/hieuUng';
import { ganMayYeu } from './lib/mayYeu';
import { applyResetParam } from './store/store';
import './styles/khung.css';
import './styles/canh.css';
import './styles/khung-moi.css';
import './ui/ui.css';
import './styles/chat-rieng.css';
import './styles/goi-thong-bao.css';
import './styles/form-canh.css';
import './styles/hieu-ung.css';

applyResetParam();
preventIosInputZoom();
registerServiceWorker();
initInstallPrompt();
ganHieuUng();
ganMayYeu();
ganAnMung();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
    {import.meta.env.PROD && <Analytics beforeSend={analyticsBeforeSend} />}
  </StrictMode>,
);
