import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GUIDE_OPEN_EVT,
  GUIDE_STEPS,
  closeGuide,
  guideDecided,
  guideProgress,
  isEmptyData,
  openGuide,
  startGuide,
  useGuideFlags,
  type GuideStep,
  type GuideStepId,
} from '../lib/onboarding';
import { useAuth } from '../store/auth';
import { useStore } from '../store/store';
import { BottomSheet } from '../mobile/BottomSheet';
import { GuideSpotlight } from './GuideSpotlight';
import './start-guide.css';

const MIN_KEY = 'nhip-start-min';
const readMin = () => {
  try {
    return localStorage.getItem(MIN_KEY) === '1';
  } catch {
    return false;
  }
};
const writeMin = (v: boolean) => {
  try {
    localStorage.setItem(MIN_KEY, v ? '1' : '0');
  } catch {
    /* bỏ qua */
  }
};

const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/** Tiến độ hướng dẫn, dùng chung cho khung máy tính, thẻ ở Hôm nay và dòng trong Menu. */
export function useGuideStatus() {
  const { on, asked } = useGuideFlags();
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const done = guideProgress({ tasks, habits }, asked);
  const count = GUIDE_STEPS.filter((s) => done[s.id]).length;
  return { on, done, count, total: GUIDE_STEPS.length, all: count === GUIDE_STEPS.length, next: GUIDE_STEPS.find((s) => !done[s.id]) };
}

/**
 * Điện thoại: thẻ "Bắt đầu với Nhịp" nằm trong trang Hôm nay (không nổi đè lên trang nào).
 * Chạm thẻ mở bảng các bước, "Chỉ cho tôi" đi thẳng tới bước tiếp theo; × ẩn, mở lại trong Menu.
 */
export function StartGuideCard() {
  const { on, count, total, all, next } = useGuideStatus();
  if (!on) return null;
  if (all) {
    return (
      <section className="sg-card" aria-label="Bắt đầu với Nhịp">
        <span className="sg-ring" aria-hidden="true" style={{ ['--p' as string]: '360deg' }} />
        <div className="sg-card-txt">
          <b>Xong cả {total} bước</b>
          <span>Bạn đã nắm cách dùng Nhịp rồi. Từ giờ cứ ghi việc, xếp giờ và làm thôi.</span>
        </div>
        <button type="button" className="sg-card-x" onClick={closeGuide} aria-label="Đóng hướng dẫn">
          ×
        </button>
      </section>
    );
  }
  return (
    <section className="sg-card" aria-label="Bắt đầu với Nhịp">
      <span className="sg-ring" aria-hidden="true" style={{ ['--p' as string]: `${(count / total) * 360}deg` }} />
      <button type="button" className="sg-card-txt" onClick={() => openGuide()} aria-label={`Bắt đầu với Nhịp, xong ${count} trên ${total} bước. Xem các bước`}>
        <b>
          Bắt đầu với Nhịp · <span className="m-num">{count}/{total}</span>
        </b>
        {next && <span>Bước tiếp: {next.title.charAt(0).toLowerCase() + next.title.slice(1)}</span>}
      </button>
      <button type="button" className="sg-card-x" onClick={closeGuide} aria-label="Ẩn hướng dẫn (mở lại trong Menu)">
        ×
      </button>
      {next && (
        <button type="button" className="sg-card-go" onClick={() => openGuide(next.id)} aria-label={`Chỉ cho tôi: ${next.title}`}>
          Chỉ cho tôi ›
        </button>
      )}
    </section>
  );
}

/**
 * Danh sách "Bắt đầu với Nhịp" cho người mới: máy tính là khung nổi ở góc dưới phải (thu gọn được);
 * điện thoại là bảng trượt, mở từ thẻ ở Hôm nay hoặc dòng trong Menu. "Chỉ cho tôi" mở đúng trang
 * và làm sáng đúng chỗ cần bấm.
 */
export function StartGuide({ variant }: { variant: 'desktop' | 'mobile' }) {
  const { on, done, count, all, next } = useGuideStatus();
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const signedIn = useAuth((s) => Boolean(s.user));
  const syncState = useAuth((s) => s.syncState);
  const navigate = useNavigate();
  const [min, setMin] = useState(readMin);
  const [sheet, setSheet] = useState(false);
  const [spot, setSpot] = useState<GuideStep | null>(null);
  const closeSpot = useCallback(() => setSpot(null), []);

  // Tài khoản mới đăng nhập không qua màn chào: đợi đồng bộ xong, dữ liệu vẫn trống thì tự bật hướng dẫn
  useEffect(() => {
    if (signedIn && syncState === 'synced' && !guideDecided() && isEmptyData({ tasks, habits, goals })) startGuide();
  }, [signedIn, syncState, tasks, habits, goals]);

  // Điện thoại: thẻ ở Hôm nay và dòng trong Menu gọi openGuide() để mở bảng hoặc đi thẳng tới một bước
  useEffect(() => {
    if (variant !== 'mobile') return;
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<GuideStepId | undefined>).detail;
      const step = id ? GUIDE_STEPS.find((s) => s.id === id) : undefined;
      if (step) {
        setSheet(false);
        navigate(step.path.mobile);
        setSpot(step);
      } else {
        setSheet(true);
      }
    };
    window.addEventListener(GUIDE_OPEN_EVT, onOpen);
    return () => window.removeEventListener(GUIDE_OPEN_EVT, onOpen);
  }, [variant, navigate]);

  if (!on) return null;

  const show = (s: GuideStep) => {
    navigate(s.path[variant]);
    setSheet(false);
    if (variant === 'desktop') {
      setMin(true);
      writeMin(true);
    }
    setSpot(s);
  };
  const toggleMin = () => {
    setMin((v) => {
      writeMin(!v);
      return !v;
    });
  };

  const list = (
    <>
      <div className="sg-bar" aria-hidden="true">
        <i style={{ width: `${(count / GUIDE_STEPS.length) * 100}%` }} />
      </div>
      {all ? (
        <div className="sg-all">
          <p>Bạn đã nắm cách dùng Nhịp rồi. Từ giờ cứ ghi việc, xếp giờ và làm thôi.</p>
          <button type="button" className="sg-go" onClick={closeGuide}>
            Đóng hướng dẫn
          </button>
        </div>
      ) : (
        <ol className="sg-steps">
          {GUIDE_STEPS.map((s) => (
            <li key={s.id} className={done[s.id] ? 'ok' : s === next ? 'cur' : ''}>
              <span className="sg-dot" aria-hidden="true">{done[s.id] ? <Check /> : null}</span>
              <span className="sg-t">
                {s.title}
                {done[s.id] && <span className="sr-only"> (đã xong)</span>}
              </span>
              {!done[s.id] && (
                <button type="button" className={'sg-show' + (s === next ? ' main' : '')} onClick={() => show(s)} aria-label={`Chỉ cho tôi: ${s.title}`}>
                  Chỉ cho tôi
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );

  const spotlight = spot && <GuideSpotlight key={spot.id} selector={spot.target[variant]} text={spot.tip[variant]} missingText={spot.tipMissing} onClose={closeSpot} />;

  if (variant === 'mobile') {
    return (
      <>
        <BottomSheet open={sheet} onClose={() => setSheet(false)} label="Bắt đầu với Nhịp">
          <div className="m-sheet-body sg-sheet">
            <div className="sg-head">
              <h3>Bắt đầu với Nhịp</h3>
              <span className="sg-n">
                {count}/{GUIDE_STEPS.length}
              </span>
            </div>
            {list}
            {!all && (
              <button type="button" className="sg-off" onClick={() => { setSheet(false); closeGuide(); }}>
                Ẩn hướng dẫn (mở lại trong Menu)
              </button>
            )}
          </div>
        </BottomSheet>
        {spotlight}
      </>
    );
  }

  return (
    <>
      <section className={'sg' + (min ? ' min' : '')} aria-label="Bắt đầu với Nhịp">
        <div className="sg-head">
          <button type="button" className="sg-title" onClick={toggleMin} aria-expanded={!min}>
            Bắt đầu với Nhịp
            <span className="sg-n">
              {count}/{GUIDE_STEPS.length}
            </span>
          </button>
          <button type="button" className="sg-x" onClick={closeGuide} aria-label="Ẩn hướng dẫn (mở lại trong Phím tắt và trợ giúp)" title="Ẩn hướng dẫn">
            ×
          </button>
        </div>
        {!min && list}
      </section>
      {spotlight}
    </>
  );
}
