import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { dangMo, moMan } from '../lib/moCanh';
import { khiHoSan } from '../lib/moMan';

/** Nhịp chung của mọi màn chờ: tính từ lúc mở trang, nên hình dựng lại không bị chạy lại từ đầu. */
const nhip = () => ({ '--t0': `-${Math.round(performance.now())}ms` }) as CSSProperties;

/** Hình mặt trời trên mặt hồ (cùng hình với khung trong index.html, kiểu dáng cũng nằm ở đó). */
export function CanhCho({ tuDau = false }: { tuDau?: boolean }) {
  const t0 = useRef(tuDau ? undefined : nhip());
  return (
<div style={t0.current} className="boot-canh" aria-hidden="true">
      <div className="boot-nuoc">
        <svg className="boot-sun" viewBox="0 0 160 96"><circle cx="74" cy="48" r="22" /></svg>
      </div>
      <svg className="boot-bong" viewBox="0 0 160 96"><path d="M56 72h36M62 80h24M68 88h12" /></svg>
      <svg className="boot-thuyen" viewBox="0 0 160 96">
        <path d="M118 44v14h-10z M120 47v11h7z" fill="#fff3e0" />
        <path d="M105 60h25q-3 7-8 7h-9q-5 0-8-7z" fill="#e0705a" />
      </svg>
      <svg className="boot-song" viewBox="0 0 160 96"><path d="M-40 62q10-5 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0" /></svg>
    </div>
  );
}

/** Màn chờ khi phải dựng lại cả app (đổi tài khoản). Lúc mới mở app thì màn mở app trong index.html (#mo) đang phủ sẵn, ở đây không vẽ gì. Tải xong thì ở lại phủ trang
 * cho tới khi hồ vẽ xong (phần nặng chạy ngay dưới màn này), rồi mới tan dần. */
export function BootSplash() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const luc = performance.now();
    return () => {
      if (!el || performance.now() - luc < 60 || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const b = el.cloneNode(true) as HTMLElement;
      b.className = 'boot boot-giu';
      b.removeAttribute('role');
      b.setAttribute('aria-hidden', 'true');
      b.querySelector('.boot-sr')?.remove();
      b.querySelector<HTMLElement>('.boot-canh')?.style.setProperty('--t0', `-${Math.round(performance.now())}ms`);
      document.body.append(b);
      khiHoSan(() => {
        b.className = 'boot boot-di';
        setTimeout(() => b.remove(), 480);
      });
    };
  }, []);
  if (dangMo()) return <span className="boot-sr" role="status">Đang mở Nhịp…</span>;
  return (
    <div className="boot" role="status" ref={ref}>
      <CanhCho />
      <div className="boot-word" aria-hidden="true">Nhịp</div>
      <span className="boot-sr">Đang mở Nhịp…</span>
    </div>
  );
}

/** Đặt cạnh các trang trong Suspense: chạy khi trang đã dựng xong, báo cho màn mở app được phép mở ra. */
export function MoMan() {
  useEffect(() => moMan(), []);
  return null;
}
