import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AuthModal } from './AuthModal';
import { FeedbackModal } from './FeedbackModal';
import { MemoryDialog } from './MemoryDialog';
import { Rail } from './Rail';
import { BangCai, MoiCai } from './MoiCai';
import { SceneArt } from './SceneArt';
import { LakeScene, hoTrang } from './ho/LakeScene';
import { LakeRipple } from './LakeRipple';
import { SceneFx } from './SceneFx';
import { SettingsModal } from './SettingsModal';
import { ShortcutsModal } from './ShortcutsModal';
import { createChordHandler, isTodayKey } from '../lib/shortcuts';
import { useCanh } from '../lib/useCanh';
import { useStore } from '../store/store';
import { useAuth } from '../store/auth';
import { useManPhong } from '../store/phong';
import { useFeedbackBoot } from '../lib/useFeedbackBoot';
import { choHo, useDuongChon } from '../lib/chuyenTrang';
import { Toast } from './Toast';
import { TrangTroi } from './TrangTroi';
import { BaoTroLy } from './agent/BaoTroLy';
import { GachSong } from './GachSong';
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
  const duongChon = useDuongChon();
  const navigate = useNavigate();
  const isToday = pathname.startsWith('/hom-nay');
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(false);
  useFocusWatcher();
  useFeedbackBoot();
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
  // người mới mở link mời thì vào thẳng phòng, chưa qua màn Chào
  const oPhong = pathname.startsWith('/phong');
  const phongKin = useManPhong((s) => s.kin);
  const chao = (!welcomed && !oPhong) || pathname === '/chao';
  // hồ là nền chung của mọi trang, trừ màn Chào và trang Trợ lý
  const coHo = !pathname.startsWith('/tro-ly');
  const stateRef = useRef({ settings, help, welcomed: welcomed && !chao });
  stateRef.current = { settings, help, welcomed: welcomed && !chao };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = stateRef.current;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !isTyping(e.target)) {
        e.preventDefault();
        useStore.getState().undo();
      } else if (e.key === '?' && !isTyping(e.target)) {
        if (!cur.welcomed) return;
        e.preventDefault();
        setHelp(true);
      } else if (e.key === 'Escape' && !e.isComposing) {
        // Chỉ chặn lan truyền khi hộp thoại của chính Layout đang mở; hộp thoại riêng của trang con (vd GoalForm) tự xử lý Esc
        if (cur.settings || cur.help) e.preventDefault();
        setSettings(false);
        setHelp(false);
      } else if (cur.welcomed) {
        // phím một chữ cái: N thêm việc, G rồi chữ cái chuyển trang (bỏ qua khi đang gõ, khi có hộp thoại mở)
        const r = chord.current(e, {
          path: navRef.current.pathname,
          dialogOpen: cur.settings || cur.help || Boolean(document.querySelector('[aria-modal="true"]')),
        });
        if (r?.type === 'go') {
          e.preventDefault();
          navRef.current.navigate(r.path);
        } else if (r?.type === 'add') {
          e.preventDefault();
          window.dispatchEvent(new Event('nhip:add'));
        } else if (!r && navRef.current.pathname.startsWith('/hom-nay') && isTodayKey(e, cur.settings || cur.help)) {
          // Hôm nay: F tập trung, D hoàn thành, V ngắm cảnh, 1 đến 4 tưới thói quen; TodayView lo phần làm
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('nhip:hn-key', { detail: e.key.toLowerCase() }));
        }
      }
    };
    const onHelp = () => stateRef.current.welcomed && setHelp(true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('nhip:help', onHelp);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('nhip:help', onHelp);
    };
  }, []);

  return (
    <>
      <LakeScene canh={canh} trang={chao ? 'nay' : hoTrang(pathname)} an={!coHo || (oPhong && phongKin)} dat={choHo(duongChon)} />
      {!coHo && <SceneArt canh={canh} />}
      {!chao && !oPhong && <LakeRipple />}
      {!coHo && <SceneFx canh={canh} variant="page" />}
      {chao ? (
        pathname === '/chao' && welcomed ? (
          <ChaoPage onDone={() => navigate('/hom-nay')} />
        ) : (
          <ChaoPage onDone={() => setWelcomed(true)} />
        )
      ) : (
        <>
          <Rail onSettings={() => setSettings(true)} />
          <GachSong chon=".rail .nv.on" song=".nv-wave" doc />
          <BangCai />
          <MoiCai noi={isToday ? 'nay' : null} />
          <main className="page">
            <TrangTroi path={pathname} className="page-anim">
              <Outlet />
            </TrangTroi>
          </main>
        </>
      )}
      <Toast hidden={settings} quiet={pathname === '/lich'} />
      {!chao && !oPhong && <AgentPanel />}
      {!chao && <BaoTroLy />}
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
      <ShortcutsModal open={help} onClose={() => setHelp(false)} />
      <AuthModal />
      <FeedbackModal />
      <MemoryDialog />
      {!chao && !oPhong && <BatDauHost variant="desktop" />}
    </>
  );
}
