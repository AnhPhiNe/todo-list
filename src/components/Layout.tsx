import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { CommandPalette } from './CommandPalette';
import { Rail } from './Rail';
import { Scene } from './Scene';
import { SettingsModal } from './SettingsModal';
import { Toast } from './Toast';

/** Khung chung: cảnh nền, thanh bên, tấm kính nội dung, thông báo, Hỏi Nhịp và Cài đặt. */
export function Layout() {
  const [palette, setPalette] = useState(false);
  const [settings, setSettings] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (e.key === 'Escape') {
        setPalette(false);
        setSettings(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <Scene />
      <Rail onAsk={() => setPalette(true)} onSettings={() => setSettings(true)} />
      <main className="page">
        <Outlet />
      </main>
      <Toast />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </>
  );
}
