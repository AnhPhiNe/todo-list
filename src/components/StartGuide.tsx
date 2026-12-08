import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { GUIDE_STEPS, closeGuide, guideDecided, guideProgress, isEmptyData, startGuide, useGuideFlags, type GuideStep } from '../lib/onboarding';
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

/** Điện thoại: trang nào có khung nổi ở đáy (vd khung Tập trung ở Hôm nay) thì thanh Bắt đầu nằm ngay trên nó. */
function useLiftAbove(selector: string, active: boolean, pathname: string): number | null {
  const [bottom, setBottom] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let el: Element | null = null;
    let ro: ResizeObserver | null = null;
    const measure = () => {
      if (!el || !el.isConnected) return setBottom(null);
      const r = el.getBoundingClientRect();
      setBottom(r.height ? Math.round(window.innerHeight - r.top + 10) : null);
    };
    const find = () => {
      el = document.querySelector(selector);
      if (!el) return false;
      ro = new ResizeObserver(measure);
      ro.observe(el);
      measure();
      return true;
    };
    let tries = 0;
    const timer = window.setInterval(() => {
      if (find() || ++tries > 20) window.clearInterval(timer);
    }, 150);
    if (find()) window.clearInterval(timer);
    else setBottom(null);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(timer);
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [selector, active, pathname]);
  return bottom;
}

const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * Danh sách "Bắt đầu với Nhịp" cho người mới: máy tính là khung nổi ở góc dưới phải (thu gọn được),
 * điện thoại là thanh nhỏ phía trên thanh điều hướng, chạm để mở bảng. "Chỉ cho tôi" mở đúng trang
 * và làm sáng đúng chỗ cần bấm.
 */
export function StartGuide({ variant }: { variant: 'desktop' | 'mobile' }) {
  const { on, asked } = useGuideFlags();
  const tasks = useStore((s) => s.data.tasks);
  const habits = useStore((s) => s.data.habits);
  const goals = useStore((s) => s.data.goals);
  const signedIn = useAuth((s) => Boolean(s.user));
  const syncState = useAuth((s) => s.syncState);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const lift = useLiftAbove('.m-focus-dock', variant === 'mobile' && on, pathname);
  const [min, setMin] = useState(readMin);
  const [sheet, setSheet] = useState(false);
  const [spot, setSpot] = useState<GuideStep | null>(null);
  const closeSpot = useCallback(() => setSpot(null), []);

  // Tài khoản mới đăng nhập không qua màn chào: đợi đồng bộ xong, dữ liệu vẫn trống thì tự bật hướng dẫn
  useEffect(() => {
    if (signedIn && syncState === 'synced' && !guideDecided() && isEmptyData({ tasks, habits, goals })) startGuide();
  }, [signedIn, syncState, tasks, habits, goals]);

  if (!on) return null;
  const done = guideProgress({ tasks, habits }, asked);
  const count = GUIDE_STEPS.filter((s) => done[s.id]).length;
  const all = count === GUIDE_STEPS.length;
  const next = GUIDE_STEPS.find((s) => !done[s.id]);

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
        <button type="button" className="sg-pill" style={lift ? { bottom: lift } : undefined} onClick={() => setSheet(true)} aria-label={`Bắt đầu với Nhịp, xong ${count} trên ${GUIDE_STEPS.length} bước`}>
          <span className="sg-ring" aria-hidden="true" style={{ ['--p' as string]: `${(count / GUIDE_STEPS.length) * 360}deg` }} />
          Bắt đầu · {count}/{GUIDE_STEPS.length}
        </button>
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
