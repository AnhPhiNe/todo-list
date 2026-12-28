import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { analyticsBeforeSend } from './lib/analytics';
import { initInstallPrompt } from './lib/install';
import { laApp } from './lib/laApp';
import { vaoThang } from './lib/moCanh';
import { ganChiaSe } from './lib/luuTep';
import { preventIosInputZoom } from './lib/iosInputZoom';
import { registerServiceWorker } from './lib/pwa';
import { ganAnMung } from './ui/anMung';
import { ganHieuUng } from './ui/hieuUng';
import { ganMayYeu } from './lib/mayYeu';
import { ganChuTo } from './lib/chuTo';
import { applyResetParam } from './store/store';
import './styles/khung.css';
import './styles/canh.css';
import './styles/khung-moi.css';
import './ui/ui.css';
import './styles/chat-rieng.css';
import './styles/goi-thong-bao.css';
import './styles/form-canh.css';
import './styles/chuan-danh-sach.css';
import './styles/hieu-ung.css';
import './styles/nhan-co-ten.css';
import './styles/bot-lap.css';
import './styles/chu-to.css';

applyResetParam();
preventIosInputZoom();
registerServiceWorker();
ganChiaSe();
initInstallPrompt();
ganHieuUng();
ganMayYeu();
ganAnMung();
ganChuTo();

const chay = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      {import.meta.env.PROD && !laApp() && <Analytics beforeSend={analyticsBeforeSend} />}
    </StrictMode>,
  );

// trong app Android: lấy việc đã bấm ở thông báo và widget trước khi trang chạy; quá lâu thì cứ mở
if (laApp()) {
  const viec = Promise.all([import('./lib/nhacApp'), import('./lib/viecNgoai')]).then(async ([a, b]) => {
    const { ds } = await a.Nhip.layViecNgoai();
    if (ds.length) vaoThang(); // bấm widget hay thông báo là cần làm ngay một việc
    b.nhan(ds);
  });
  void Promise.race([viec.catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]).then(chay);
} else chay();
