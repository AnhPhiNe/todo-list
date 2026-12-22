import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GUIDE_OPEN_EVT,
  GUIDE_STEPS,
  closeGuide,
  guideDecided,
  guideProgress,
  guideVisible,
  isEmptyData,
  markGuideFinished,
  openGuide,
  startGuide,
  useGuideFlags,
  type GuideStep,
  type GuideStepId,
} from '../lib/onboarding';
import { useGuestImportOpen } from '../lib/guestImportOpen';
import { useAssistant } from '../store/assistant';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { Button, Sheet } from '../ui';
import { GuideSpotlight } from './GuideSpotlight';
import { Icon } from './Icon';
import './bat-dau.css';

/** Tiến độ hướng dẫn, suy từ dữ liệu: dải ở Hôm nay, dòng trong Menu và bộ chỉ đường dùng chung. */
export function useGuideStatus() {
  const { on, finishedAt } = useGuideFlags();
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const done = guideProgress({ tasks, habits });
  const count = GUIDE_STEPS.filter((s) => done[s.id]).length;
  const all = count === GUIDE_STEPS.length;
  return { on, done, count, total: GUIDE_STEPS.length, all, next: GUIDE_STEPS.find((s) => !done[s.id]), finishedAt, visible: guideVisible(on, all, finishedAt) };
}

/**
 * Dòng "Bắt đầu 2/4 · Bước tiếp ›" nhỏ, không khung, ngay dưới dòng "N/M việc đã xong · Xem lịch" ở Hôm nay.
 * Chạm dòng mở bảng 4 bước (thẻ nhỏ ở máy tính, bảng đáy ở điện thoại), có "Làm bước tiếp: …" và "Ẩn hướng dẫn".
 * "Chỉ cho tôi" đi tới trang và làm sáng đúng chỗ bấm (BatDauHost lo phần chỉ đường).
 * "Thử hỏi Trợ lý" mở Trợ lý (khung bên phải ở máy tính, bảng trượt ở điện thoại) qua kho assistant.
 * × ẩn dòng kèm Hoàn tác, mở lại ở bảng phím tắt (máy tính) hoặc Menu (điện thoại).
 * Xong 4/4: ghi lúc xong, sau 24 giờ tự ẩn.
 */
export function BatDauStrip() {
  const { on, count, total, all, next, done, visible } = useGuideStatus();
  const change = useStore((s) => s.change);
  const importOpen = useGuestImportOpen();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (on && all) markGuideFinished();
  }, [on, all]);

  // mỗi lần một lời nhắc: hộp nhập dữ liệu trên máy đang mở thì dòng nhường chỗ
  if (!visible || importOpen) return null;

  const hide = () => {
    setOpen(false);
    closeGuide();
    // dòng không nằm trong dữ liệu: dùng một bước hoàn tác trống chỉ để có nút Hoàn tác, và Hoàn tác thì bật lại
    change('Đã ẩn. Mở lại trong Cài đặt.', (d) => d, startGuide);
  };
  const go = (id: GuideStepId) => {
    setOpen(false);
    openGuide(id);
  };

  return (
    <section className={'bdLine' + (all ? ' fin' : '')} aria-label="Bắt đầu" data-testid="bat-dau">
      {all ? (
        <span className="bdDone">Xong rồi, giờ cứ ghi việc và làm thôi.</span>
      ) : (
        <button type="button" className="bdOpen" aria-haspopup="dialog" aria-label={`Bắt đầu ${count} trên ${total} bước${next ? `. Bước tiếp: ${next.title}` : ''}. Mở bảng`} onClick={() => setOpen(true)}>
          <span>Bắt đầu {count}/{total}</span>
          {next && (
            <>
              <i aria-hidden="true">·</i>
              <b>{next.title}</b>
            </>
          )}
          <Icon name="chevR" />
        </button>
      )}
      <button type="button" className="bdX" onClick={hide} aria-label="Ẩn hướng dẫn" title="Ẩn hướng dẫn">
        <Icon name="x" />
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Bắt đầu"
        className="bd-sheet"
        footer={
          <>
            {next && <Button onClick={() => go(next.id)}>Làm bước tiếp: {next.title}</Button>}
            <Button variant="text" className="bdHideB" onClick={hide}>Ẩn hướng dẫn</Button>
          </>
        }
      >
        <p className="bdSub"><b>{count} trên {total}</b> bước đã xong. Làm theo thứ tự nào cũng được.</p>
        <ol className="bdSteps">
          {GUIDE_STEPS.map((st) => (
            <li key={st.id} className={done[st.id] ? 'done' : ''}>
              <span className="mk" role="img" aria-label={done[st.id] ? 'Đã xong' : 'Chưa xong'}><Icon name="check" /></span>
              <span className="t"><b>{st.title}</b><small>{STEP_HINT[st.id]}</small></span>
              {!done[st.id] && <button type="button" onClick={() => go(st.id)}>{st.id === 'schedule' ? 'Mở Lịch' : 'Chỉ cho tôi'}<Icon name="chevR" /></button>}
            </li>
          ))}
        </ol>
        <button type="button" className="bdAsk" onClick={() => { setOpen(false); useAssistant.getState().setPanel(true); }}>
          <Icon name="spark" />
          Thử hỏi Trợ lý
        </button>
      </Sheet>
    </section>
  );
}

const STEP_HINT: Record<GuideStepId, string> = {
  add: 'Ghi một việc vào Hộp việc',
  habit: 'Thêm một thói quen nhỏ mỗi ngày',
  schedule: 'Đặt một việc vào khung giờ trên Lịch',
  done: 'Tích hoàn thành một việc',
};

/**
 * Bộ chỉ đường của hướng dẫn, gắn một lần ở khung ứng dụng (không mất khi đổi trang):
 * nghe openGuide(), đi tới đúng trang và làm sáng chỗ cần bấm; bật hướng dẫn cho tài khoản mới còn trống.
 */
export function BatDauHost({ variant }: { variant: 'desktop' | 'mobile' }) {
  const navigate = useNavigate();
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const signedIn = useAuth((s) => Boolean(s.user));
  const syncState = useAuth((s) => s.syncState);
  const [spot, setSpot] = useState<GuideStep | null>(null);
  const closeSpot = useCallback(() => setSpot(null), []);

  useEffect(() => {
    if (signedIn && syncState === 'synced' && !guideDecided() && isEmptyData({ tasks, habits, goals })) startGuide();
  }, [signedIn, syncState, tasks, habits, goals]);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<GuideStepId | undefined>).detail;
      const step = id ? GUIDE_STEPS.find((s) => s.id === id) : undefined;
      if (step) {
        navigate(step.path[variant]);
        setSpot(step);
      } else {
        navigate('/hom-nay');
      }
    };
    window.addEventListener(GUIDE_OPEN_EVT, onOpen);
    return () => window.removeEventListener(GUIDE_OPEN_EVT, onOpen);
  }, [variant, navigate]);

  return spot ? <GuideSpotlight key={spot.id} selector={spot.target[variant]} text={spot.tip[variant]} missingText={spot.tipMissing} onClose={closeSpot} /> : null;
}
