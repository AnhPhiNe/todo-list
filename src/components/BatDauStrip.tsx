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

/** Bông hoa: nở (đặc, màu nhấn) khi bước đã xong, nụ (nét rỗng) khi chưa. */
function Mark({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={on ? 'on' : ''}>
      {on ? (
        <>
          <g fill="currentColor">
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse key={a} cx="12" cy="6.4" rx="3.5" ry="5.2" transform={`rotate(${a} 12 12)`} />
            ))}
          </g>
          <circle cx="12" cy="12" r="2.4" fill="var(--accInk)" />
        </>
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 4C16.5 9 16.5 14 12 18.5C7.5 14 7.5 9 12 4Z" />
          <path d="M12 18.5V22" />
        </g>
      )}
    </svg>
  );
}

/**
 * Dải "Bắt đầu" mảnh dưới đầu trang Hôm nay: 4 bước là 4 bông hoa, tiến độ suy từ dữ liệu.
 * "Bước tiếp: … ›" đi tới trang và làm sáng đúng chỗ bấm (BatDauHost lo phần chỉ đường).
 * "Thử hỏi Trợ lý" mở Trợ lý (khung bên phải ở máy tính, bảng trượt ở điện thoại) qua kho assistant, như nút cú.
 * × ẩn dải kèm Hoàn tác, mở lại ở bảng phím tắt (máy tính) hoặc Menu (điện thoại).
 * Xong 4/4: ghi lúc xong, sau 24 giờ tự ẩn.
 */
export function BatDauStrip() {
  const { on, count, total, all, next, done, visible } = useGuideStatus();
  const change = useStore((s) => s.change);
  const importOpen = useGuestImportOpen();

  useEffect(() => {
    if (on && all) markGuideFinished();
  }, [on, all]);

  // mỗi lần một lời nhắc: hộp nhập dữ liệu trên máy đang mở thì dải nhường chỗ
  if (!visible || importOpen) return null;

  const hide = () => {
    closeGuide();
    // dải không nằm trong dữ liệu: dùng một bước hoàn tác trống chỉ để có nút Hoàn tác, và Hoàn tác thì bật dải lại
    change('Đã ẩn. Mở lại trong Cài đặt.', (d) => d, startGuide);
  };

  const flowers = (
    <span className="bdFl" role="img" aria-label={`${count} trên ${total} bước đã xong`}>
      {GUIDE_STEPS.map((s) => (
        <Mark key={s.id} on={done[s.id]} />
      ))}
    </span>
  );

  return (
    <section className={'bdStrip' + (all ? ' fin' : '')} aria-label="Bắt đầu" data-testid="bat-dau">
      {all ? (
        <div className="bdHead">
          {flowers}
          <span className="bdDone">Xong rồi, giờ cứ ghi việc và làm thôi.</span>
        </div>
      ) : (
        <>
          <div className="bdHead">
            <span className="bdT">
              Bắt đầu <em>·</em> {count}/{total}
            </span>
            {flowers}
          </div>
          {next && (
            <button type="button" className="bdNext" onClick={() => openGuide(next.id)} aria-label={`Bước tiếp: ${next.title}`}>
              <span className="bdPre">Bước tiếp: </span>
              {next.title}
              <Icon name="chevR" />
            </button>
          )}
          <button type="button" className="bdAsk" onClick={() => useAssistant.getState().setPanel(true)}>
            <Icon name="spark" />
            Thử hỏi Trợ lý
          </button>
        </>
      )}
      <button type="button" className="bdX" onClick={hide} aria-label="Ẩn hướng dẫn" title="Ẩn hướng dẫn">
        <Icon name="x" />
      </button>
    </section>
  );
}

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
