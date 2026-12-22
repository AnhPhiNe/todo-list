import { useCallback, useEffect, useRef, useState } from 'react';
import { InAppBrowserNotice } from '../components/InAppBrowserNotice';
import { hoBus, useHoFeed } from '../components/ho/feed';
import { canhGhiDe, canhHienTai, type Canh } from '../lib/canh';
import { closeGuide, startGuide } from '../lib/onboarding';
import { parseQuickAdd } from '../lib/quickadd';
import { nowMinutes, today } from '../lib/time';
import { useAuth } from '../store/auth';
import { emptyData } from '../store/seed';
import { useStore } from '../store/store';
import './chao.css';

export const WELCOMED_KEY = 'nhip-welcomed';

export function isWelcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED_KEY) === '1';
  } catch {
    return true; // không lưu được thì đừng làm phiền mỗi lần mở
  }
}
export function markWelcomed(): void {
  try {
    localStorage.setItem(WELCOMED_KEY, '1');
  } catch {
    /* bỏ qua */
  }
}

/** Tên gọi tối đa 24 ký tự (theo màn Chào). */
export const CHAO_NAME_MAX = 24;
/** Việc đầu tiên tối đa 120 ký tự. */
export const CHAO_TASK_MAX = 120;
/** Thời gian của khoảnh khắc thả (mili giây): 2,9 giây, rút còn 1,3 giây khi bật giảm chuyển động. */
export const THA_MS = 2900;
export const THA_MS_REDUCED = 1300;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Trang trắng: xóa việc, thói quen, mục tiêu, tập trung, nhật ký, lịch sử hoàn tác; nhãn về mặc định.
 * KHÔNG đụng tới `memories` (điều Trợ lý đã nhớ là của người dùng, không phải dữ liệu mẫu).
 */
export function applyBlank(name: string): void {
  const base = emptyData();
  useStore.setState((s) => ({
    data: {
      ...s.data,
      labels: base.labels,
      tasks: [],
      habits: [],
      goals: [],
      focus: [],
      journal: [],
      taskSeries: [],
      settings: { ...s.data.settings, ...(name ? { displayName: name } : {}) },
    },
    history: [],
    toast: null,
  }));
}

/** Thả việc đầu tiên: việc vào Hộp việc, chưa xếp giờ (trừ khi câu gõ có giờ). Trả về id, hoặc null nếu rỗng. */
export function releaseFirstTask(text: string): string | null {
  const st = useStore.getState();
  const parsed = parseQuickAdd(text, { today: today(), labels: st.data.labels, now: nowMinutes() });
  return st.addQuickTask(parsed);
}

type Step = 1 | 2 | 3;

/**
 * Chào lần đầu, ba bước trên tranh tràn màn: tên gọi, cách bắt đầu, thả việc đầu tiên.
 * Không thanh bên, không thanh dưới, không bẫy bàn phím (Esc = Bỏ qua). Dùng chung máy tính và điện thoại.
 */
export function ChaoPage({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<'trang' | 'mau' | null>(null);
  const [text, setText] = useState('');
  // chỉ bản dev: ?buoc=tha dựng khung đèn đã thả xong (như mockup) để chụp và so; không tự chuyển trang
  const settled = import.meta.env.DEV && new URLSearchParams(location.search).get('buoc') === 'tha';
  const [tha, setTha] = useState<string | null>(settled ? 'Viết email cho cô' : null);
  const [pos, setPos] = useState<{ x: number; y: number; u: number } | null>(null);
  const openAuth = useAuth((s) => s.openAuthModal);
  const user = useAuth((s) => s.user);
  const settings = useStore((s) => s.data.settings);
  const canh: Canh = canhGhiDe() ?? canhHienTai(settings, nowMinutes());
  const nameRef = useRef<HTMLInputElement>(null);
  const taskRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finished = useRef(false);

  const finish = useCallback(
    (kind: 'blank' | 'sample', nm: string, taskText?: string) => {
      if (finished.current) return;
      finished.current = true;
      if (kind === 'blank') {
        applyBlank(nm);
        if (taskText) releaseFirstTask(taskText);
        startGuide();
      } else {
        if (nm) useStore.setState((s) => ({ data: { ...s.data, settings: { ...s.data.settings, displayName: nm } } }));
        useStore.setState({ history: [], toast: null });
        closeGuide();
      }
      markWelcomed();
      onDone();
    },
    [onDone],
  );

  // đăng nhập xong (tài khoản có sẵn): bỏ qua màn chào
  useEffect(() => {
    if (user && !finished.current) {
      finished.current = true;
      markWelcomed();
      onDone();
    }
  }, [user, onDone]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const skip = useCallback(() => {
    if (tha !== null) return;
    finish('blank', name.trim().slice(0, CHAO_NAME_MAX));
  }, [finish, name, tha]);

  // Esc = Bỏ qua (trừ khi đang có hộp đăng nhập)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      skip();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [skip]);

  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return;
    if (step === 1) nameRef.current?.focus({ preventScroll: true });
    if (step === 3) taskRef.current?.focus({ preventScroll: true });
  }, [step]);

  // hồ còn trống: chiếc thuyền (tối là đèn) đầu tiên chính là việc người dùng thả xuống
  const setFeed = useHoFeed((x) => x.setFeed);
  useEffect(() => {
    setFeed({ tasks: [], sel: null, session: false });
    return () => setFeed(null);
  }, [setFeed]);

  // chỗ thả trên mặt hồ
  useEffect(() => {
    const place = () => {
      const rong = window.innerWidth > 900;
      setPos({ x: window.innerWidth * (rong ? 0.62 : 0.5), y: window.innerHeight * (rong ? 0.7 : 0.66), u: rong ? 1.25 : 1 });
    };
    window.addEventListener('resize', place);
    place();
    return () => window.removeEventListener('resize', place);
  }, []);
  useEffect(() => {
    if (tha === null || !pos || settled) return;
    const id = setTimeout(() => hoBus.poke?.(pos.x, pos.y, false), reducedMotion() ? 0 : 900);
    return () => clearTimeout(id);
  }, [tha, pos, settled]);

  const go = (n: Step) => setStep(n);
  const vat = ['dawn', 'day', 'rain'].includes(canh) ? 'thuyen' : 'den';

  const release = (value: string) => {
    const v = value.trim().slice(0, CHAO_TASK_MAX);
    if (!v || tha !== null) return;
    setTha(v);
    timer.current = setTimeout(() => finish('blank', name.trim().slice(0, CHAO_NAME_MAX), v), reducedMotion() ? THA_MS_REDUCED : THA_MS);
  };

  return (
    <div className={'chao' + (tha !== null ? ' tha' : '') + (settled ? ' fin' : '')} data-canh={canh} data-vat={vat} role="dialog" aria-modal="false" aria-labelledby="chaoTi">
      <div className="chaoCard" hidden={false}>
        <div className="chaoTop">
          {step > 1 ? (
            <button type="button" className="txt" onClick={() => go((step - 1) as Step)}>
              Quay lại
            </button>
          ) : (
            <span />
          )}
          <div className="dots" role="img" aria-label={`Bước ${step} trên 3`}>
            {[1, 2, 3].map((i) => (
              <i key={i} className={i <= step ? 'on' : ''} />
            ))}
          </div>
          <button type="button" className="txt dim" onClick={skip}>
            Bỏ qua
          </button>
        </div>

        <div className="chaoBody">
          {step === 1 && (
            <>
              <h1 id="chaoTi">Chào bạn</h1>
              <p className="lead">Mình là Nhịp.</p>
              <InAppBrowserNotice />
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  go(2);
                }}
              >
                <label className="fld">
                  <span>Mình gọi bạn là gì?</span>
                  <input ref={nameRef} maxLength={CHAO_NAME_MAX} placeholder="Để trống cũng được" value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" />
                </label>
                <div className="chaoAct">
                  <button type="submit" className="cta">
                    Tiếp
                  </button>
                </div>
              </form>
            </>
          )}
          {step === 2 && (
            <>
              <h1 id="chaoTi">Bắt đầu thế nào?</h1>
              <div className="tiles">
                <button
                  type="button"
                  className="tile"
                  aria-pressed={picked === 'trang'}
                  onClick={() => {
                    setPicked('trang');
                    setTimeout(() => go(3), 160);
                  }}
                >
                  <span className="pv blank" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>
                    <b>Trang trắng</b>
                    <small>Tự thêm việc của bạn</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="tile"
                  aria-pressed={picked === 'mau'}
                  onClick={() => {
                    setPicked('mau');
                    setTimeout(() => finish('sample', name.trim().slice(0, CHAO_NAME_MAX)), 160);
                  }}
                >
                  <span className="pv rows" aria-hidden="true">
                    <div>
                      <b />
                      <i style={{ width: '68%' }} />
                    </div>
                    <div>
                      <b />
                      <i style={{ width: '52%' }} />
                    </div>
                    <div className="fin">
                      <b />
                      <i style={{ width: '60%' }} />
                    </div>
                  </span>
                  <span>
                    <b>Xem thử dữ liệu mẫu</b>
                    <small>Có sẵn việc và nhật ký mẫu</small>
                  </span>
                </button>
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <h1 id="chaoTi">Thả việc đầu tiên</h1>
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  release(text);
                }}
              >
                <label className="fld">
                  <span>Hôm nay bạn muốn làm gì?</span>
                  <input ref={taskRef} maxLength={CHAO_TASK_MAX} placeholder="Ví dụ: Viết email cho cô" value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
                </label>
                <div className="chaoAct">
                  <button type="submit" className="cta" aria-disabled={!text.trim()}>
                    Thả
                  </button>
                  <button type="button" className="txt" onClick={() => finish('blank', name.trim().slice(0, CHAO_NAME_MAX))}>
                    Để sau
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        {step === 1 && (
          <p className="chaoLogin">
            Đã có tài khoản?{' '}
            <button type="button" className="txt" onClick={openAuth}>
              Đăng nhập
            </button>
          </p>
        )}
      </div>

      {tha !== null && pos && (
        <div className="gieoStage" aria-hidden="true" style={{ ['--x' as string]: `${pos.x.toFixed(1)}px`, ['--y' as string]: `${pos.y.toFixed(1)}px`, ['--u' as string]: pos.u.toFixed(3) }}>
          <div className="lanSpot">
            <div className="lanTxt">{tha}</div>
            <div className="lanRef">
              <i className="rg" />
              <i className="rp" />
              <i className="rl" />
              <i className="rl" />
              <i className="rl" />
            </div>
            <div className="lanDrift">
              <div className="lan"></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
