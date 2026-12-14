import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from './AuthModal';
import { CommandPalette } from './CommandPalette';
import { FeedbackModal } from './FeedbackModal';
import { MemoryDialog } from './MemoryDialog';
import { Rail } from './Rail';
import { SceneArt } from './SceneArt';
import { SceneFx } from './SceneFx';
import { SettingsModal } from './SettingsModal';
import { ShortcutsModal } from './ShortcutsModal';
import { createChordHandler, isTodayKey } from '../lib/shortcuts';
import { useCanh } from '../lib/useCanh';
import { useStore } from '../store/store';
import { useAuth } from '../store/auth';
import { Toast } from './Toast';
import { AgentNudge } from './agent/AgentNudge';
import { AgentPanel } from './agent/AgentPanel';
import { useFocusWatcher } from './useFocusWatcher';
import { ChaoPage, isWelcomed } from '../pages/ChaoPage';
import { BatDauHost } from './BatDauStrip';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

/** Khung chung: cảnh nền, thanh bên, tấm kính nội dung, thông báo, Hỏi Nhịp và Cài đặt. */
export function Layout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isToday = pathname.startsWith('/hom-nay');
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  useFocusWatcher();
  const canh = useCanh();
  const chord = useRef(createChordHandler());
  const navRef = useRef({ navigate, pathname });
  navRef.current = { navigate, pathname };
  // thông báo cập nhật (goi-thong-bao.css) tránh dải đáy của Hôm nay
  useEffect(() => {
    const root = document.documentElement;
    if (isToday) root.dataset.today = '1';
    else delete root.dataset.today;
    return () => {
      delete root.dataset.today;
    };
  }, [isToday]);
  const [welcomed, setWelcomed] = useState(() => Boolean(useAuth.getState().user) || isWelcomed());
  // màn Chào lần đầu (hoặc đường dẫn /chao): không thanh bên, không phím tắt của app
  const chao = !welcomed || pathname === '/chao';
  const stateRef = useRef({ palette, settings, help, welcomed: welcomed && !chao });
  stateRef.current = { palette, settings, help, welcomed: welcomed && !chao };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = stateRef.current;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!cur.welcomed) return;
        e.preventDefault();
        setPalette((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !isTyping(e.target)) {
        e.preventDefault();
        useStore.getState().undo();
      } else if (e.key === '?' && !isTyping(e.target)) {
        if (!cur.welcomed) return;
        e.preventDefault();
        setHelp(true);
      } else if (e.key === 'Escape' && !e.isComposing) {
        // Chỉ chặn lan truyền khi hộp thoại của chính Layout đang mở; hộp thoại riêng của trang con (vd GoalForm) tự xử lý Esc
        if (cur.palette || cur.settings || cur.help) e.preventDefault();
        setPalette(false);
        setSettings(false);
        setHelp(false);
      } else if (cur.welcomed) {
        // phím một chữ cái: N thêm việc, G rồi chữ cái chuyển trang (bỏ qua khi đang gõ, khi có hộp thoại mở)
        const r = chord.current(e, {
          path: navRef.current.pathname,
          dialogOpen: cur.palette || cur.settings || cur.help || Boolean(document.querySelector('[aria-modal="true"]')),
        });
        if (r?.type === 'go') {
          e.preventDefault();
          navRef.current.navigate(r.path);
        } else if (r?.type === 'add') {
          e.preventDefault();
          window.dispatchEvent(new Event('nhip:add'));
        } else if (!r && navRef.current.pathname.startsWith('/hom-nay') && isTodayKey(e, cur.palette || cur.settings || cur.help)) {
          // Hôm nay: F tập trung, D hoàn thành, V ngắm cảnh, 1 đến 4 tưới thói quen; TodayView lo phần làm
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('nhip:hn-key', { detail: e.key.toLowerCase() }));
        }
      }
    };
    const onHelp = () => stateRef.current.welcomed && setHelp(true);
    const onAsk = () => stateRef.current.welcomed && setPalette(true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('nhip:help', onHelp);
    window.addEventListener('nhip:ask', onAsk);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('nhip:help', onHelp);
      window.removeEventListener('nhip:ask', onAsk);
    };
  }, []);

  return (
    <>
      <SceneArt canh={canh} variant={chao ? 'chao' : isToday ? 'today' : undefined} />
      <SceneFx canh={canh} variant={isToday && !chao ? 'today' : 'page'} />
      {chao ? (
        pathname === '/chao' && welcomed ? (
          <ChaoPage onDone={() => navigate('/hom-nay')} />
        ) : (
          <ChaoPage onDone={() => setWelcomed(true)} />
        )
      ) : (
        <>
          <Rail onAsk={() => setPalette(true)} onSettings={() => setSettings(true)} />
          <main className="page">
            <div key={pathname} className="page-anim">
              <Outlet />
            </div>
          </main>
        </>
      )}
      <Toast hidden={settings} quiet={pathname === '/lich'} />
      {!chao && <AgentPanel />}
      {!chao && <AgentNudge />}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <ShortcutsModal open={help} onClose={() => setHelp(false)} />
      <AuthModal />
      <FeedbackModal />
      <MemoryDialog />
      {!chao && <BatDauHost variant="desktop" />}
    </>
  );
}
