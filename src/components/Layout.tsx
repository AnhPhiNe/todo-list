import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from './AuthModal';
import { CommandPalette } from './CommandPalette';
import { FeedbackModal } from './FeedbackModal';
import { MemoryDialog } from './MemoryDialog';
import { Rail } from './Rail';
import { Scene } from './Scene';
import { SceneArt } from './SceneArt';
import { SettingsModal } from './SettingsModal';
import { ShortcutsModal } from './ShortcutsModal';
import { createChordHandler } from '../lib/shortcuts';
import { useCanh } from '../lib/useCanh';
import { useStore } from '../store/store';
import { useAuth } from '../store/auth';
import { Toast } from './Toast';
import { AgentNudge } from './agent/AgentNudge';
import { AgentPanel } from './agent/AgentPanel';
import { useFocusWatcher } from './useFocusWatcher';
import { isWelcomed, Welcome } from './Welcome';
import { StartGuide } from './StartGuide';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

/** Khung chung: cảnh nền, thanh bên, tấm kính nội dung, thông báo, Hỏi Nhịp và Cài đặt. */
export function Layout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const full = pathname.startsWith('/hom-nay');
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  useFocusWatcher();
  // trang Hôm nay giữ engine cảnh cũ (tự đặt data-night); các trang khác dùng tranh theo cảnh
  const canh = useCanh({ giuNight: !full });
  const chord = useRef(createChordHandler());
  const navRef = useRef({ navigate, pathname });
  navRef.current = { navigate, pathname };
  // trang Hôm nay giữ nguyên màu thanh bên và nền ban đêm riêng của nó
  useEffect(() => {
    const root = document.documentElement;
    if (full) root.dataset.today = '1';
    else delete root.dataset.today;
    return () => {
      delete root.dataset.today;
    };
  }, [full]);
  const [welcomed, setWelcomed] = useState(() => Boolean(useAuth.getState().user) || isWelcomed());
  const stateRef = useRef({ palette, settings, help, welcomed });
  stateRef.current = { palette, settings, help, welcomed };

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
      {/* Scene luôn chạy để đặt các biến sắc trời cũ (--s0…) nhưng không vẽ canvas ở đây (Hôm nay có engine riêng, trang khác dùng SceneArt) */}
      <Scene hidden setNight={full} />
      {!full && <SceneArt canh={canh} />}
      <Rail onAsk={() => setPalette(true)} onSettings={() => setSettings(true)} />
      {full ? (
        <Outlet />
      ) : (
        <main className="page">
          <div key={pathname} className="page-anim">
            <Outlet />
          </div>
        </main>
      )}
      <Toast hidden={settings} />
      <AgentPanel />
      <AgentNudge />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <ShortcutsModal open={help} onClose={() => setHelp(false)} />
      <AuthModal />
      <FeedbackModal />
      <MemoryDialog />
      {welcomed && <StartGuide variant="desktop" />}
      {!welcomed && <Welcome onDone={() => setWelcomed(true)} />}
    </>
  );
}
