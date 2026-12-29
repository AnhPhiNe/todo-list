import { useCallback, useEffect, useRef, useState } from 'react';
import { InAppBrowserNotice } from '../components/InAppBrowserNotice';
import { CotNhac } from '../components/am-thanh/AmThanh';
import { MepNuoc } from '../components/canh-ho/CanhHo';
import { Duck } from '../components/duck/Duck';
import { hoBus, useHoFeed } from '../components/ho/feed';
import { Icon } from '../components/Icon';
import { canhGhiDe, canhHienTai, type Canh } from '../lib/canh';
import { dungNhac, ghiDaHoi, phatNhac, useNhac } from '../lib/nhac';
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
/** Khoảnh khắc vịt đẩy thuyền (tối là đèn) ra hồ, mili giây; chạm vào là bỏ qua. Rút còn 1,3 giây khi bật giảm chuyển động. */
export const THA_MS = 3500;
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

/** Vịt còn vẫy cánh chào bao lâu sau khi bơi vào */
const VAY_MS = 2700;

/**
 * Chào lần đầu, ba bước trên tranh tràn màn: tên gọi (kèm chọn có nhạc hay không), cách bắt đầu, thả việc đầu tiên.
 * Vịt con đậu trên mép thẻ dẫn đường (mockup chao-vit-25-12.html, duyệt 25/12).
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
  /** đã chọn "có nhạc" ở bước 1: các bước sau có dòng tắt, bật nhạc */
  const [coNhac, setCoNhac] = useState(false);
  const phat = useNhac((s) => s.phat);
  const cho = useNhac((s) => s.cho);
  const tenBai = useNhac((s) => s.bai[s.i].ten);
  const [vay, setVay] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setVay(false), VAY_MS);
    return () => clearTimeout(id);
  }, []);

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
    ghiDaHoi();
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
    const id = setTimeout(() => hoBus.poke?.(pos.x, pos.y, false), reducedMotion() ? 0 : 2300);
    return () => clearTimeout(id);
  }, [tha, pos, settled]);

  const go = (n: Step) => setStep(n);
  const batDau = (nhac: boolean) => {
    ghiDaHoi();
    setCoNhac(nhac);
    // bật ngay trong cú chạm này thì trình duyệt mới cho phát tiếng; không mở được thì thôi, không chặn đường vào app
    if (nhac) phatNhac({ im: true, dan: true });
    else dungNhac(); // ghi lại lựa chọn, để vào Hôm nay không tự phát
    go(2);
  };
  const goiTen = name.trim();
  const loi = step === 1 ? (goiTen ? `Chào ${goiTen}!` : 'Chào bạn, mình là Nhịp!') : step === 2 ? (phat ? 'Có nhạc rồi, đi tiếp nhé!' : cho ? 'Mình mở nhạc nhé…' : 'Mình đi tiếp nhé!') : 'Mình đưa ra hồ cho nhé!';
  const dangVay = step === 1 && !phat && (vay || goiTen !== '');
  const vat = ['dawn', 'day', 'rain', 'snow'].includes(canh) ? 'thuyen' : 'den';

  /** việc đang thả, để chạm một cái là vào app luôn */
  const xongTha = (v: string) => {
    clearTimeout(timer.current);
    finish('blank', name.trim().slice(0, CHAO_NAME_MAX), v);
  };
  const release = (value: string) => {
    const v = value.trim().slice(0, CHAO_TASK_MAX);
    if (!v || tha !== null) return;
    setTha(v);
    timer.current = setTimeout(() => xongTha(v), reducedMotion() ? THA_MS_REDUCED : THA_MS);
  };

  return (
    <div className={'chao' + (tha !== null ? ' tha' : '') + (settled ? ' fin' : '')} data-canh={canh} data-vat={vat} role="dialog" aria-modal="false" aria-labelledby="chaoTi" onClick={tha !== null && !settled ? () => xongTha(tha) : undefined}>
      <div className="chaoGoi" data-buoc={step}>
      <div className="chaoVit" aria-hidden="true">
        <Duck canh="day" state={dangVay ? 'done' : 'idle'} className={phat ? 'nghe' : undefined} size={128} />
      </div>
      <p className="chaoNoi" key={loi} aria-live="polite">{loi}</p>
      <div className="chaoCard">
        <MepNuoc />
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
              <h1 id="chaoTi">Mình gọi bạn là gì?</h1>
              <InAppBrowserNotice />
              <form
                autoComplete="off"
                onSubmit={(e) => {
                  e.preventDefault();
                  batDau(true);
                }}
              >
                <label className="fld">
                  <input ref={nameRef} aria-label="Tên của bạn" maxLength={CHAO_NAME_MAX} placeholder="Để trống cũng được" value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="next" />
                </label>
                <div className="chaoHoi">
                  <b>Bạn muốn nghe nhạc nhẹ khi dùng Nhịp không?</b>
                  <small>Tắt hoặc bật lại bất cứ lúc nào ở nút loa.</small>
                </div>
                <div className="chaoAct hai">
                  <button type="submit" className="cta">
                    <Icon name="sound" />
                    Bắt đầu, có nhạc
                  </button>
                  <button type="button" className="cta2" onClick={() => batDau(false)}>
                    <Icon name="mute" />
                    Bắt đầu, không nhạc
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
                  <span className="pv" aria-hidden="true" style={{ backgroundImage: `url(/ho/${canh}-900.webp)` }} />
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
                  <span className="pv" aria-hidden="true" style={{ backgroundImage: `url(/ho/${canh}-900.webp)` }}>
                    <i />
                    <i />
                    <i />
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
        {step > 1 && coNhac && (
          <p className="chaoNghe">
            <CotNhac chay={phat} />
            <span>{phat ? `Đang phát ${tenBai}` : cho ? 'Đang mở nhạc…' : 'Nhạc đang tắt'}</span>
            {(phat || !cho) && (
              <button type="button" className="txt" onClick={() => (phat ? dungNhac() : phatNhac())}>
                {phat ? 'Tắt nhạc' : 'Bật nhạc'}
              </button>
            )}
          </p>
        )}
      </div>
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
            <div className="lanVit">
              <Duck canh="day" className={phat ? 'nghe' : undefined} size={108} />
            </div>
            <div className="lan" />
          </div>
        </div>
      )}
    </div>
  );
}
