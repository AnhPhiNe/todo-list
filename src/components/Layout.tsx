import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { CommandPalette } from './CommandPalette';
import { Rail } from './Rail';
import { Scene } from './Scene';
import { SettingsModal } from './SettingsModal';
import { ShortcutsModal } from './ShortcutsModal';
import { useStore } from '../store/store';
import { Toast } from './Toast';
import { AgentNudge } from './agent/AgentNudge';
import { AgentPanel } from './agent/AgentPanel';
import { useFocusWatcher } from './useFocusWatcher';
import { isWelcomed, Welcome } from './Welcome';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

/** Khung chung: cảnh nền, thanh bên, tấm kính nội dung, thông báo, Hỏi Nhịp và Cài đặt. */
export function Layout() {
  const full = useLocation().pathname.startsWith('/hom-nay');
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  useFocusWatcher();
  const [welcomed, setWelcomed] = useState(isWelcomed);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target)) {
        e.preventDefault();
        useStore.getState().undo();
      } else if (e.key === '?' && !isTyping(e.target)) {
        e.preventDefault();
        setHelp(true);
      } else if (e.key === 'Escape') {
        // Esc đóng hộp thoại trên cùng thôi: báo cho khung Trợ lý đừng đóng theo (React có thể đã gỡ hộp thoại trước khi khung nghe)
        if (document.querySelector('[aria-modal="true"]')) e.preventDefault();
        setPalette(false);
        setSettings(false);
        setHelp(false);
      }
    };
    const onHelp = () => setHelp(true);
    const onAsk = () => setPalette(true);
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
      <Scene />
      <Rail onAsk={() => setPalette(true)} onSettings={() => setSettings(true)} />
      {full ? (
        <Outlet />
      ) : (
        <main className="page">
          <Outlet />
        </main>
      )}
      <Toast />
      <AgentPanel />
      <AgentNudge />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <ShortcutsModal open={help} onClose={() => setHelp(false)} />
      {!welcomed && <Welcome onDone={() => setWelcomed(true)} />}
    </>
  );
}
